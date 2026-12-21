-- Parrainage entre entreprises et gestes commerciaux sur l'abonnement (mois offerts, remises).

-- Code de parrainage de chaque entreprise (créé à la première consultation).
ALTER TABLE tenant ADD COLUMN IF NOT EXISTS referral_code text UNIQUE CHECK (referral_code ~ '^[A-Z0-9]{5,12}$');

CREATE TABLE IF NOT EXISTS referral (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_tenant_id  uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  referred_tenant_id  uuid NOT NULL UNIQUE REFERENCES tenant(id) ON DELETE CASCADE,
  referrer_name       text CHECK (char_length(referrer_name) <= 200),
  referred_name       text CHECK (char_length(referred_name) <= 200),
  status              text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'rewarded', 'cancelled')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  rewarded_at         timestamptz,
  CHECK (referrer_tenant_id <> referred_tenant_id)
);
CREATE INDEX IF NOT EXISTS referral_referrer ON referral (referrer_tenant_id);

-- Mois offerts et remises (parrainage ou geste du back-office), appliqués à l'abonnement.
CREATE TABLE IF NOT EXISTS billing_gift (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  kind             text NOT NULL CHECK (kind IN ('free_months', 'discount')),
  months           integer CHECK (months BETWEEN 1 AND 24),
  percent          integer CHECK (percent BETWEEN 1 AND 100),
  duration         text CHECK (duration IN ('once', 'repeating', 'forever')),
  source           text NOT NULL CHECK (source IN ('referral', 'staff')),
  reason           text CHECK (char_length(reason) <= 300),
  status           text NOT NULL DEFAULT 'applied' CHECK (status IN ('applied', 'pending')),
  detail           text CHECK (char_length(detail) <= 300),
  staff_user_id    uuid REFERENCES app_user(id) ON DELETE SET NULL,
  referral_id      uuid REFERENCES referral(id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS billing_gift_tenant ON billing_gift (tenant_id, created_at DESC);

ALTER TABLE referral ENABLE ROW LEVEL SECURITY;
ALTER TABLE referral FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS referral_parties ON referral;
CREATE POLICY referral_parties ON referral
  USING (referrer_tenant_id = current_tenant() OR referred_tenant_id = current_tenant())
  WITH CHECK (referrer_tenant_id = current_tenant() OR referred_tenant_id = current_tenant());
GRANT SELECT, INSERT, UPDATE ON referral TO venio_app;

ALTER TABLE billing_gift ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_gift FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON billing_gift;
CREATE POLICY tenant_isolation ON billing_gift USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant());
GRANT SELECT, INSERT, UPDATE ON billing_gift TO venio_app;

-- Inscription avec un code : retrouver l'entreprise marraine sans connaître l'entreprise.
CREATE OR REPLACE FUNCTION referral_tenant_by_code(p_code text) RETURNS TABLE (id uuid, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT t.id, t.name FROM tenant t WHERE t.referral_code = p_code AND t.status = 'active' AND NOT t.is_demo
$$;
REVOKE ALL ON FUNCTION referral_tenant_by_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION referral_tenant_by_code(text) TO venio_app;

DO $$
DECLARE r text; t text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      FOREACH t IN ARRAY ARRAY['referral', 'billing_gift'] LOOP
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END LOOP;
    END IF;
  END LOOP;
END $$;
