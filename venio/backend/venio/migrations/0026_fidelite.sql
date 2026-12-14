-- Programme de fidélité : le professionnel crée une carte pour son client (lien personnel, ajout possible à
-- Google Wallet / Apple Wallet), qui cumule une cagnotte en euros ou des tampons à chaque rendez-vous honoré.
-- Un client qui ne revient pas reçoit un SMS de relance avec sa cagnotte (s'il l'a accepté, une fois par absence).

CREATE TABLE IF NOT EXISTS loyalty_program (
  tenant_id        uuid PRIMARY KEY REFERENCES tenant(id) ON DELETE CASCADE,
  enabled          boolean NOT NULL DEFAULT false,
  mode             text NOT NULL DEFAULT 'cagnotte' CHECK (mode IN ('cagnotte', 'tampons')),
  percent          smallint NOT NULL DEFAULT 5 CHECK (percent BETWEEN 1 AND 50),
  stamps_goal      smallint NOT NULL DEFAULT 10 CHECK (stamps_goal BETWEEN 2 AND 50),
  reward_label     text NOT NULL DEFAULT 'Une prestation offerte' CHECK (char_length(reward_label) <= 80),
  winback_enabled  boolean NOT NULL DEFAULT true,
  winback_days     smallint NOT NULL DEFAULT 45 CHECK (winback_days BETWEEN 14 AND 365),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS loyalty_card (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  contact_id       uuid NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  token            text NOT NULL UNIQUE CHECK (char_length(token) BETWEEN 16 AND 64),
  number           text NOT NULL CHECK (number ~ '^[0-9]{8}$'),
  balance_cents    integer NOT NULL DEFAULT 0 CHECK (balance_cents >= 0),
  stamps           smallint NOT NULL DEFAULT 0 CHECK (stamps >= 0),
  visits           integer NOT NULL DEFAULT 0,
  last_visit_at    timestamptz,
  sms_consent      boolean NOT NULL DEFAULT false,
  last_winback_at  timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, contact_id),
  UNIQUE (tenant_id, number)
);
CREATE INDEX IF NOT EXISTS loyalty_card_winback ON loyalty_card (tenant_id, last_visit_at) WHERE sms_consent;

CREATE TABLE IF NOT EXISTS loyalty_entry (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  card_id          uuid NOT NULL REFERENCES loyalty_card(id) ON DELETE CASCADE,
  kind             text NOT NULL CHECK (kind IN ('earn', 'redeem', 'adjust')),
  amount_cents     integer NOT NULL DEFAULT 0,
  stamps           smallint NOT NULL DEFAULT 0,
  booking_id       uuid REFERENCES booking(id) ON DELETE SET NULL,
  note             text CHECK (char_length(note) <= 200),
  created_at       timestamptz NOT NULL DEFAULT now()
);
-- Un rendez-vous ne crédite qu'une fois.
CREATE UNIQUE INDEX IF NOT EXISTS loyalty_entry_booking ON loyalty_entry (booking_id) WHERE kind = 'earn' AND booking_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS loyalty_entry_card ON loyalty_entry (card_id, created_at DESC);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['loyalty_program', 'loyalty_card', 'loyalty_entry'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I TO venio_app USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO venio_app', t);
  END LOOP;
END $$;

-- Page publique de la carte (lien personnel, sans connexion) : lecture par jeton, sans connaître l'entreprise.
CREATE OR REPLACE FUNCTION loyalty_card_by_token(p_token text) RETURNS TABLE (card_id uuid, tenant_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT id, tenant_id FROM loyalty_card WHERE token = p_token
$$;
REVOKE ALL ON FUNCTION loyalty_card_by_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION loyalty_card_by_token(text) TO venio_app;

-- Relance : liste des entreprises dont le programme de relance est actif (le worker traite ensuite chaque espace).
CREATE OR REPLACE FUNCTION loyalty_winback_tenants() RETURNS TABLE (tenant_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT p.tenant_id FROM loyalty_program p JOIN tenant t ON t.id = p.tenant_id
   WHERE p.enabled AND p.winback_enabled AND NOT t.is_demo
$$;
REVOKE ALL ON FUNCTION loyalty_winback_tenants() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION loyalty_winback_tenants() TO venio_app;

DO $$
DECLARE r text; t text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      FOREACH t IN ARRAY ARRAY['loyalty_program', 'loyalty_card', 'loyalty_entry'] LOOP
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END LOOP;
    END IF;
  END LOOP;
END $$;
