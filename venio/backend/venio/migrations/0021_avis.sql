-- Avis clients : demandés par e-mail après le rendez-vous, une note par rendez-vous (avis vérifiés).
CREATE TABLE IF NOT EXISTS review (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  booking_id    uuid NOT NULL UNIQUE REFERENCES booking(id) ON DELETE CASCADE,
  token_hash    bytea NOT NULL UNIQUE,
  author_name   text CHECK (char_length(author_name) <= 60),
  service_name  text CHECK (char_length(service_name) <= 120),
  visit_at      timestamptz NOT NULL,
  rating        smallint CHECK (rating BETWEEN 1 AND 5),
  comment       text CHECK (char_length(comment) <= 1000),
  reply         text CHECK (char_length(reply) <= 1000),
  replied_at    timestamptz,
  status        text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'published', 'hidden')),
  reported_at   timestamptz,
  report_reason text CHECK (char_length(report_reason) <= 500),
  created_at    timestamptz NOT NULL DEFAULT now(),
  submitted_at  timestamptz
);
CREATE INDEX IF NOT EXISTS review_published_idx ON review (tenant_id, submitted_at DESC) WHERE status = 'published';
ALTER TABLE review ENABLE ROW LEVEL SECURITY;
ALTER TABLE review FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON review;
CREATE POLICY tenant_isolation ON review USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant());
GRANT SELECT, INSERT, UPDATE, DELETE ON review TO venio_app;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON review FROM %I', r);
    END IF;
  END LOOP;
END $$;
