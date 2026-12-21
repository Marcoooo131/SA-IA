-- Notifications de l'application Android native (Firebase Cloud Messaging) : un jeton par téléphone connecté.
CREATE TABLE IF NOT EXISTS device_token (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  token       text NOT NULL UNIQUE CHECK (char_length(token) <= 4096),
  platform    text NOT NULL DEFAULT 'android' CHECK (platform IN ('android', 'ios')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE device_token ENABLE ROW LEVEL SECURITY;
ALTER TABLE device_token FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON device_token;
CREATE POLICY tenant_isolation ON device_token USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant());
GRANT SELECT, INSERT, UPDATE, DELETE ON device_token TO venio_app;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON device_token FROM anon; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON device_token FROM authenticated; END IF;
END $$;
