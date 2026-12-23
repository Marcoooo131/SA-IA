-- Promotions sur les prestations, espace « Contact » (demandes des entreprises à Veanio)
-- et suppression définitive d'un compte client depuis le back-office.
-- Ajouts seulement : l'application continue de fonctionner tant que ce script n'est pas passé.

-- ---------------------------------------------------------------- Promotions
CREATE TABLE IF NOT EXISTS promotion (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  kind          text NOT NULL CHECK (kind IN ('percent', 'amount', 'price')),   -- %, montant en moins, prix spécial (centimes)
  value         integer NOT NULL CHECK (value BETWEEN 0 AND 100000000),
  all_services  boolean NOT NULL DEFAULT false,
  service_ids   uuid[] NOT NULL DEFAULT '{}',
  starts_on     date,
  ends_on       date,
  banner        boolean NOT NULL DEFAULT true,    -- annoncée en haut de la page publique
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (kind <> 'percent' OR value BETWEEN 1 AND 100),
  CHECK (ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on)
);
CREATE INDEX IF NOT EXISTS promotion_tenant ON promotion (tenant_id, created_at DESC);

-- Prix promis au client, figé au moment où il réserve : la fin de la promotion ne le change pas.
ALTER TABLE booking ADD COLUMN IF NOT EXISTS promo_name text CHECK (char_length(promo_name) <= 60);
ALTER TABLE booking ADD COLUMN IF NOT EXISTS promo_label text CHECK (char_length(promo_label) <= 40);
ALTER TABLE booking ADD COLUMN IF NOT EXISTS promo_price_cents integer CHECK (promo_price_cents >= 0);
ALTER TABLE booking ADD COLUMN IF NOT EXISTS promo_base_cents integer CHECK (promo_base_cents >= 0);

-- ---------------------------------------------------------------- Contact avec Veanio
CREATE TABLE IF NOT EXISTS support_ticket (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  user_id           uuid REFERENCES app_user(id) ON DELETE SET NULL,
  topic             text NOT NULL CHECK (topic IN ('question', 'bug', 'billing', 'idea', 'other')),
  subject           text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 120),
  status            text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'closed')),
  unread_by_client  boolean NOT NULL DEFAULT false,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_ticket_tenant ON support_ticket (tenant_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS support_ticket_open ON support_ticket (updated_at DESC) WHERE status = 'open';

CREATE TABLE IF NOT EXISTS support_message (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id   uuid NOT NULL REFERENCES support_ticket(id) ON DELETE CASCADE,
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  author      text NOT NULL CHECK (author IN ('client', 'veanio')),
  user_id     uuid REFERENCES app_user(id) ON DELETE SET NULL,
  body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_message_ticket ON support_message (ticket_id, created_at);

DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['promotion', 'support_ticket', 'support_message'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I TO venio_app USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO venio_app', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- Boîte de réception du back-office : toutes les demandes, équipe Veanio uniquement.
CREATE OR REPLACE FUNCTION crm_support_tickets()
RETURNS TABLE (id uuid, tenant_id uuid, tenant_name text, topic text, subject text, status text, created_at timestamptz,
               updated_at timestamptz, author_name text, author_email text, messages integer, last_body text, last_author text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM crm_require_staff();
  RETURN QUERY
  SELECT s.id, s.tenant_id, t.name, s.topic, s.subject, s.status, s.created_at, s.updated_at, u.full_name, u.email::text,
         (SELECT count(*)::int FROM support_message m WHERE m.ticket_id = s.id), l.body, l.author
  FROM support_ticket s JOIN tenant t ON t.id = s.tenant_id LEFT JOIN app_user u ON u.id = s.user_id
  LEFT JOIN LATERAL (SELECT m.body, m.author FROM support_message m WHERE m.ticket_id = s.id ORDER BY m.created_at DESC LIMIT 1) l ON true
  ORDER BY (s.status = 'open') DESC, s.updated_at DESC LIMIT 500;
END $$;

-- ---------------------------------------------------------------- Suppression définitive d'un compte client
-- Le rôle applicatif n'a pas le droit de supprimer une entreprise : seule cette fonction le fait, pour un
-- administrateur de l'équipe Veanio et l'entreprise désignée dans le contexte de la transaction.
DROP POLICY IF EXISTS tenant_staff_delete ON tenant;
CREATE POLICY tenant_staff_delete ON tenant FOR DELETE USING (id = current_tenant() AND crm_staff_role() IN ('admin', 'owner'));

CREATE OR REPLACE FUNCTION crm_delete_tenant(p_tenant uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE users uuid[]; done integer; removed integer;
BEGIN
  IF crm_staff_role() IS NULL OR crm_staff_role() NOT IN ('admin', 'owner') OR current_tenant() IS DISTINCT FROM p_tenant THEN
    RAISE EXCEPTION 'accès refusé' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(array_agg(m.user_id), '{}') INTO users FROM membership m WHERE m.tenant_id = p_tenant;
  UPDATE twilio_number SET tenant_id = NULL, line_id = NULL, assigned_at = NULL WHERE tenant_id = p_tenant;   -- retour au stock
  DELETE FROM job WHERE tenant_id = p_tenant;
  DELETE FROM user_session WHERE tenant_id = p_tenant;
  DELETE FROM tenant WHERE id = p_tenant;
  GET DIAGNOSTICS done = ROW_COUNT;
  IF done = 0 THEN RETURN -1; END IF;
  -- Comptes de connexion qui ne servent plus à rien (ni autre entreprise, ni équipe Veanio, ni vendeur).
  DELETE FROM app_user u WHERE u.id = ANY(users)
    AND NOT EXISTS (SELECT 1 FROM membership m WHERE m.user_id = u.id)
    AND NOT EXISTS (SELECT 1 FROM staff_member s WHERE s.user_id = u.id)
    AND NOT EXISTS (SELECT 1 FROM reseller r WHERE r.user_id = u.id);
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END $$;

REVOKE ALL ON FUNCTION crm_support_tickets(), crm_delete_tenant(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION crm_support_tickets(), crm_delete_tenant(uuid) TO venio_app;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION crm_support_tickets(), crm_delete_tenant(uuid) FROM %I', r);
    END IF;
  END LOOP;
END $$;
