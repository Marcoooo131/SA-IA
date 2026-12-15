-- Vendeurs indépendants : code vendeur saisi à l'inscription, attribution des comptes, commissions.
-- Commission (règle Veanio) : 80 € HT par client sans engagement (40 € au 1er mois payé, 40 € au 2e),
-- 120 € HT par client engagé un an (abonnement annuel : 60 € + 60 €, le second acquis un mois plus tard).

CREATE TABLE IF NOT EXISTS reseller (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL UNIQUE REFERENCES app_user(id) ON DELETE CASCADE,
  code        text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{4,16}$'),
  phone       text CHECK (char_length(phone) <= 30),
  sector      text CHECK (char_length(sector) <= 80),
  active      boolean NOT NULL DEFAULT true,
  created_by  uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Un compte client n'appartient qu'à un vendeur ; l'attribution est définitive (modifiable par l'équipe).
CREATE TABLE IF NOT EXISTS reseller_client (
  tenant_id      uuid PRIMARY KEY REFERENCES tenant(id) ON DELETE CASCADE,
  reseller_id    uuid NOT NULL REFERENCES reseller(id) ON DELETE RESTRICT,
  source         text NOT NULL DEFAULT 'code' CHECK (source IN ('code', 'crm')),
  attributed_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reseller_client_reseller ON reseller_client (reseller_id, attributed_at DESC);

-- Une ligne par versement dû au vendeur. Le nom du client est copié : l'historique reste lisible
-- même si le compte est supprimé (droit à l'effacement).
CREATE TABLE IF NOT EXISTS reseller_commission (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reseller_id   uuid NOT NULL REFERENCES reseller(id) ON DELETE RESTRICT,
  tenant_id     uuid REFERENCES tenant(id) ON DELETE SET NULL,
  tenant_name   text NOT NULL,
  installment   smallint NOT NULL CHECK (installment IN (1, 2)),
  plan_kind     text NOT NULL CHECK (plan_kind IN ('sans_engagement', 'engagement_12m')),
  amount_cents  integer NOT NULL CHECK (amount_cents > 0),
  invoice_ref   text NOT NULL,
  earned_on     date NOT NULL,
  status        text NOT NULL DEFAULT 'a_payer' CHECK (status IN ('a_payer', 'versee', 'annulee')),
  paid_at       timestamptz,
  paid_by       uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, installment)
);
CREATE INDEX IF NOT EXISTS reseller_commission_reseller ON reseller_commission (reseller_id, earned_on DESC);

-- Tables plateforme : l'API vérifie le rôle (équipe Veanio ou vendeur propriétaire) avant toute lecture.
ALTER TABLE reseller ENABLE ROW LEVEL SECURITY;
ALTER TABLE reseller_client ENABLE ROW LEVEL SECURITY;
ALTER TABLE reseller_commission ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_app ON reseller;
DROP POLICY IF EXISTS platform_app ON reseller_client;
DROP POLICY IF EXISTS platform_app ON reseller_commission;
CREATE POLICY platform_app ON reseller TO venio_app USING (true) WITH CHECK (true);
-- Rattachements et commissions : tâches système sans contexte (webhook Stripe, contrôle à l'inscription), équipe,
-- vendeur propriétaire, ou l'entreprise concernée. Une entreprise ne voit jamais les données d'une autre.
CREATE OR REPLACE FUNCTION reseller_row_visible(p_tenant uuid, p_reseller uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (current_app_user() IS NULL AND current_tenant() IS NULL)
      OR (p_tenant IS NOT NULL AND p_tenant = current_tenant())
      OR crm_staff_role() IS NOT NULL
      OR EXISTS (SELECT 1 FROM reseller r WHERE r.id = p_reseller AND r.user_id = current_app_user()) $$;
REVOKE ALL ON FUNCTION reseller_row_visible(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reseller_row_visible(uuid, uuid) TO venio_app;
ALTER TABLE reseller_client FORCE ROW LEVEL SECURITY;
ALTER TABLE reseller_commission FORCE ROW LEVEL SECURITY;
CREATE POLICY platform_app ON reseller_client TO venio_app
  USING (reseller_row_visible(tenant_id, reseller_id)) WITH CHECK (reseller_row_visible(tenant_id, reseller_id));
CREATE POLICY platform_app ON reseller_commission TO venio_app
  USING (reseller_row_visible(tenant_id, reseller_id)) WITH CHECK (reseller_row_visible(tenant_id, reseller_id));
GRANT SELECT, INSERT, UPDATE ON reseller, reseller_client, reseller_commission TO venio_app;
GRANT DELETE ON reseller_client TO venio_app;

-- Comptes d'un vendeur (lecture transverse) : réservé à l'équipe Veanio ou au vendeur lui-même.
CREATE OR REPLACE FUNCTION reseller_clients(p_reseller uuid)
RETURNS TABLE (
  tenant_id uuid, name text, vertical text, city text, created_at timestamptz, attributed_at timestamptz,
  source text, sub_status text, billing_interval text, trial_ends_at timestamptz, canceled_at timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF crm_staff_role() IS NULL AND NOT EXISTS (
       SELECT 1 FROM reseller r WHERE r.id = p_reseller AND r.active AND r.user_id = current_app_user()) THEN
    RAISE EXCEPTION 'accès refusé' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT t.id, t.name, t.vertical, t.city, t.created_at, rc.attributed_at, rc.source,
         s.status, s.billing_interval, s.trial_ends_at, s.canceled_at
    FROM reseller_client rc
    JOIN tenant t ON t.id = rc.tenant_id
    LEFT JOIN subscription s ON s.tenant_id = t.id
   WHERE rc.reseller_id = p_reseller
   ORDER BY rc.attributed_at DESC;
END $$;
REVOKE ALL ON FUNCTION reseller_clients(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reseller_clients(uuid) TO venio_app;

-- Un vendeur actif voit et met à jour les prospects qui lui sont attribués (en plus de l'accès équipe).
DROP POLICY IF EXISTS seller_assigned ON prospect;
CREATE POLICY seller_assigned ON prospect TO venio_app
  USING (assigned_to = current_app_user() AND EXISTS (SELECT 1 FROM reseller r WHERE r.user_id = current_app_user() AND r.active))
  WITH CHECK (assigned_to = current_app_user() AND EXISTS (SELECT 1 FROM reseller r WHERE r.user_id = current_app_user() AND r.active));
