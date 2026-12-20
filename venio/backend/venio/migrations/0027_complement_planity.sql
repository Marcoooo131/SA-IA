-- Veanio en complément d'un autre logiciel de réservation (Planity) : le pro garde sa prise de rendez-vous,
-- Veanio s'occupe des SMS, de la fidélité et des avis. Les emails de réservation transférés par le pro
-- (adresse personnelle de réception) alimentent l'agenda et le fichier clients de Veanio.

CREATE TABLE IF NOT EXISTS inbound_address (
  tenant_id   uuid PRIMARY KEY REFERENCES tenant(id) ON DELETE CASCADE,
  token       text NOT NULL UNIQUE CHECK (token ~ '^[a-z0-9]{10,40}$'),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS external_booking (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  source        text NOT NULL DEFAULT 'planity' CHECK (source IN ('planity')),
  external_ref  text NOT NULL CHECK (char_length(external_ref) <= 128),
  starts_at     timestamptz NOT NULL,
  first_name    text NOT NULL CHECK (char_length(first_name) <= 80),
  last_name     text CHECK (char_length(last_name) <= 80),
  phone         text CHECK (char_length(phone) <= 30),
  email         citext CHECK (char_length(email) <= 200),
  service_name  text CHECK (char_length(service_name) <= 160),
  status        text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  contact_id    uuid REFERENCES contact(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, external_ref)
);
CREATE INDEX IF NOT EXISTS external_booking_start ON external_booking (tenant_id, starts_at);

-- Journal des emails reçus (sans le contenu) : le pro voit ce qui a été importé, ignoré ou illisible.
CREATE TABLE IF NOT EXISTS inbound_email (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  received_at          timestamptz NOT NULL DEFAULT now(),
  sender               text CHECK (char_length(sender) <= 200),
  subject              text CHECK (char_length(subject) <= 300),
  outcome              text NOT NULL CHECK (outcome IN ('imported', 'cancelled', 'gmail_confirmation', 'ignored', 'unreadable')),
  detail               text CHECK (char_length(detail) <= 600),
  external_booking_id  uuid REFERENCES external_booking(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS inbound_email_recent ON inbound_email (tenant_id, received_at DESC);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['inbound_address', 'external_booking', 'inbound_email'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I TO venio_app USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO venio_app', t);
  END LOOP;
END $$;

-- Réception d'un email : retrouver l'entreprise à partir de l'adresse, sans connaître l'entreprise.
CREATE OR REPLACE FUNCTION inbound_tenant_by_token(p_token text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT tenant_id FROM inbound_address WHERE token = p_token
$$;
REVOKE ALL ON FUNCTION inbound_tenant_by_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION inbound_tenant_by_token(text) TO venio_app;

DO $$
DECLARE r text; t text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      FOREACH t IN ARRAY ARRAY['inbound_address', 'external_booking', 'inbound_email'] LOOP
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END LOOP;
    END IF;
  END LOOP;
END $$;
