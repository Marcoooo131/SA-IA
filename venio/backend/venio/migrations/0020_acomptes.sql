-- Acomptes à la réservation : compte Stripe Connect de l'entreprise, réglages, et acompte de chaque rendez-vous.
CREATE TABLE IF NOT EXISTS tenant_payment (
  tenant_id         uuid PRIMARY KEY REFERENCES tenant(id) ON DELETE CASCADE,
  stripe_account_id text UNIQUE,
  charges_enabled   boolean NOT NULL DEFAULT false,
  deposit_enabled   boolean NOT NULL DEFAULT false,
  deposit_mode      text NOT NULL DEFAULT 'percent' CHECK (deposit_mode IN ('percent', 'fixed')),
  deposit_value     integer NOT NULL DEFAULT 30 CHECK (deposit_value > 0),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE tenant_payment ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_payment FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON tenant_payment;
CREATE POLICY tenant_isolation ON tenant_payment USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant());
GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_payment TO venio_app;

CREATE TABLE IF NOT EXISTS booking_deposit (
  booking_id          uuid PRIMARY KEY REFERENCES booking(id) ON DELETE CASCADE,
  tenant_id           uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  amount_cents        integer NOT NULL CHECK (amount_cents >= 100),
  fee_cents           integer NOT NULL DEFAULT 0 CHECK (fee_cents >= 0),
  status              text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'refunded', 'kept', 'expired')),
  checkout_session_id text UNIQUE,
  checkout_url        text,
  payment_intent_id   text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  paid_at             timestamptz,
  refunded_at         timestamptz
);
CREATE INDEX IF NOT EXISTS booking_deposit_tenant_idx ON booking_deposit (tenant_id, created_at DESC);
ALTER TABLE booking_deposit ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_deposit FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON booking_deposit;
CREATE POLICY tenant_isolation ON booking_deposit USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant());
GRANT SELECT, INSERT, UPDATE, DELETE ON booking_deposit TO venio_app;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON tenant_payment FROM %I', r);
      EXECUTE format('REVOKE ALL ON booking_deposit FROM %I', r);
    END IF;
  END LOOP;
END $$;
