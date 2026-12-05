-- Demandes envoyées depuis la page publique hors réservation : SAV, question, autre demande.
CREATE TABLE IF NOT EXISTS contact_request (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('sav', 'question', 'autre')),
  name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  email       citext CHECK (email IS NULL OR length(email) <= 254),
  phone       text CHECK (phone IS NULL OR length(phone) <= 30),
  message     text NOT NULL CHECK (length(message) BETWEEN 1 AND 2000),
  status      text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'handled')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  handled_at  timestamptz,
  CHECK (email IS NOT NULL OR phone IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS contact_request_tenant_idx ON contact_request (tenant_id, created_at DESC);

ALTER TABLE contact_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_request FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON contact_request USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant());
GRANT SELECT, INSERT, UPDATE, DELETE ON contact_request TO venio_app;

-- Conservation : 3 ans après la demande (même durée que les dossiers clients inactifs).
CREATE OR REPLACE FUNCTION purge_contact_requests() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE n integer;
BEGIN
  DELETE FROM contact_request WHERE created_at < now() - interval '3 years';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION purge_contact_requests() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION purge_contact_requests() TO venio_app;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON contact_request FROM %I', r);
      EXECUTE format('REVOKE ALL ON FUNCTION purge_contact_requests() FROM %I', r);
    END IF;
  END LOOP;
END $$;
