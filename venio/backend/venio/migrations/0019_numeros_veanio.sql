-- Stock de numéros Veanio (numéros Twilio achetés par l'équipe) et attribution aux entreprises.
-- Un numéro est libre tant que line_id est vide. Table de plateforme : pas de cloisonnement par entreprise.
CREATE TABLE IF NOT EXISTS twilio_number (
  e164        text PRIMARY KEY CHECK (e164 ~ '^\+[1-9][0-9]{7,14}$'),
  label       text CHECK (char_length(label) <= 80),
  added_by    uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  tenant_id   uuid REFERENCES tenant(id) ON DELETE SET NULL,
  line_id     uuid REFERENCES telephony_line(id) ON DELETE SET NULL,
  assigned_at timestamptz
);
CREATE INDEX IF NOT EXISTS twilio_number_free ON twilio_number (created_at) WHERE line_id IS NULL;
ALTER TABLE twilio_number ENABLE ROW LEVEL SECURITY;
ALTER TABLE twilio_number FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_app ON twilio_number;
CREATE POLICY platform_app ON twilio_number TO venio_app USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON twilio_number TO venio_app;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON twilio_number FROM %I', r);
    END IF;
  END LOOP;
END $$;
