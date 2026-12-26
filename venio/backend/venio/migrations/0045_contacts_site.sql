-- Contacts du site veanio.fr : les personnes qui ont laissé elles-mêmes leurs coordonnées (démonstration, demande de
-- rendez-vous, inscription), sur une seule fiche par personne, réservée à l'équipe Veanio.
-- Ajouts seulement, aucune donnée supprimée ; le script peut être relancé sans risque.

CREATE TABLE IF NOT EXISTS site_contact (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  origins      text[] NOT NULL CHECK (origins <@ ARRAY['demo', 'rendez_vous', 'inscription'] AND cardinality(origins) > 0),
  tenant_id    uuid REFERENCES tenant(id) ON DELETE CASCADE,   -- inscription : le compte supprimé emporte la fiche
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  company      text CHECK (char_length(company) <= 160),
  trade        text CHECK (char_length(trade) <= 120),
  city         text CHECK (char_length(city) <= 120),
  phone        text CHECK (char_length(phone) <= 30),
  email        text CHECK (char_length(email) <= 254),
  message      text CHECK (char_length(message) <= 4000),
  source       text CHECK (char_length(source) <= 40),
  demo_done    boolean NOT NULL DEFAULT false,                 -- la personne est allée au bout de la démonstration
  consent      text NOT NULL CHECK (char_length(consent) <= 400),   -- phrase acceptée en laissant ses coordonnées
  status       text NOT NULL DEFAULT 'nouveau' CHECK (status IN ('nouveau', 'a_rappeler', 'contacte', 'interesse', 'client', 'sans_suite')),
  note         text CHECK (char_length(note) <= 4000),
  callback_on  date,
  handled_by   uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),             -- première fois
  last_seen_at timestamptz NOT NULL DEFAULT now(),             -- dernière fois que la personne s'est manifestée
  updated_at   timestamptz NOT NULL DEFAULT now(),             -- dernier échange ou dernière modification (durée de conservation)
  CHECK (phone IS NOT NULL OR email IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS site_contact_recent ON site_contact (last_seen_at DESC);
CREATE INDEX IF NOT EXISTS site_contact_email ON site_contact (lower(email));
CREATE INDEX IF NOT EXISTS site_contact_phone ON site_contact (phone_key(phone));
CREATE INDEX IF NOT EXISTS site_contact_tenant ON site_contact (tenant_id);

ALTER TABLE site_contact ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_contact FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_only ON site_contact;
CREATE POLICY staff_only ON site_contact TO venio_app USING (crm_staff_role() IS NOT NULL) WITH CHECK (crm_staff_role() IS NOT NULL);
GRANT SELECT, INSERT, UPDATE, DELETE ON site_contact TO venio_app;

-- Écriture depuis le site : ajoute la personne, ou complète sa fiche sans jamais remplacer ce qui y est déjà.
CREATE OR REPLACE FUNCTION site_contact_add(p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE found uuid; mail text := nullif(lower(trim(p->>'email')), ''); tel text := nullif(trim(p->>'phone'), '');
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('site_contact'));
  SELECT c.id INTO found FROM site_contact c
    WHERE (mail IS NOT NULL AND lower(c.email) = mail) OR (tel IS NOT NULL AND phone_key(c.phone) = phone_key(tel))
    ORDER BY (lower(c.email) IS NOT DISTINCT FROM mail) DESC, c.created_at LIMIT 1;
  IF found IS NULL THEN
    INSERT INTO site_contact (origins, tenant_id, name, company, trade, city, phone, email, message, source, consent)
    VALUES (ARRAY[p->>'origin'], (p->>'tenant_id')::uuid, p->>'name', nullif(p->>'company', ''), nullif(p->>'trade', ''), nullif(p->>'city', ''),
            tel, mail, nullif(p->>'message', ''), nullif(p->>'source', ''), p->>'consent') RETURNING id INTO found;
    RETURN found;
  END IF;
  UPDATE site_contact c SET
    origins = CASE WHEN p->>'origin' = ANY (c.origins) THEN c.origins ELSE c.origins || (p->>'origin') END,
    tenant_id = coalesce(c.tenant_id, (p->>'tenant_id')::uuid),
    company = coalesce(c.company, nullif(p->>'company', '')), trade = coalesce(c.trade, nullif(p->>'trade', '')), city = coalesce(c.city, nullif(p->>'city', '')),
    phone = coalesce(c.phone, tel), email = coalesce(c.email, mail),
    message = CASE WHEN nullif(p->>'message', '') IS NULL THEN c.message ELSE left(concat_ws(E'\n\n', p->>'message', c.message), 4000) END,
    source = coalesce(c.source, nullif(p->>'source', '')), consent = p->>'consent',
    status = CASE WHEN c.status = 'sans_suite' THEN 'nouveau' ELSE c.status END,   -- elle revient d'elle-même
    last_seen_at = now(), updated_at = now()
  WHERE c.id = found;
  RETURN found;
END $$;

CREATE OR REPLACE FUNCTION site_contact_demo_done(p_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE site_contact SET demo_done = true, last_seen_at = now() WHERE id = p_id AND 'demo' = ANY (origins) $$;

-- Comptes qui ne sont pas des clients : salon de démonstration des vendeurs et espaces de l'équipe Veanio.
CREATE OR REPLACE FUNCTION crm_internal_accounts() RETURNS TABLE (id uuid, sales_demo boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM crm_require_staff();
  RETURN QUERY SELECT t.id, t.sales_demo FROM tenant t WHERE NOT t.is_demo AND (t.sales_demo OR EXISTS (
    SELECT 1 FROM membership m JOIN staff_member s ON s.user_id = m.user_id AND s.active WHERE m.tenant_id = t.id AND m.role = 'owner'));
END $$;

REVOKE ALL ON FUNCTION site_contact_add(jsonb), site_contact_demo_done(uuid), crm_internal_accounts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION site_contact_add(jsonb), site_contact_demo_done(uuid), crm_internal_accounts() TO venio_app;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON site_contact FROM %I', r);
      EXECUTE format('REVOKE ALL ON FUNCTION site_contact_add(jsonb), site_contact_demo_done(uuid), crm_internal_accounts() FROM %I', r);
    END IF;
  END LOOP;
END $$;
