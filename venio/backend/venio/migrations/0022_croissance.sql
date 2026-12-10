-- Liste d'attente, fiches clients (notes), abonnements aux notifications du téléphone, bilans mensuels.

CREATE TABLE IF NOT EXISTS waitlist_entry (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  service_id       uuid REFERENCES service(id) ON DELETE SET NULL,
  first_name       text NOT NULL CHECK (char_length(first_name) BETWEEN 1 AND 80),
  email            citext NOT NULL,
  phone            text CHECK (char_length(phone) <= 30),
  note             text CHECK (char_length(note) <= 500),
  token_hash       bytea NOT NULL UNIQUE,
  status           text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'removed', 'booked')),
  notified_count   integer NOT NULL DEFAULT 0,
  last_notified_at timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  last_slot_at     timestamptz,
  expires_at       timestamptz NOT NULL DEFAULT now() + interval '60 days'
);
CREATE INDEX IF NOT EXISTS waitlist_active_idx ON waitlist_entry (tenant_id, created_at) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS client_note (
  tenant_id  uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  client_key text NOT NULL CHECK (char_length(client_key) <= 200),
  note       text NOT NULL DEFAULT '' CHECK (char_length(note) <= 4000),
  favorite   boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, client_key)
);

CREATE TABLE IF NOT EXISTS push_subscription (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  endpoint   text NOT NULL UNIQUE CHECK (char_length(endpoint) <= 1000),
  p256dh     text NOT NULL,
  auth       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['waitlist_entry', 'client_note', 'push_subscription'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO venio_app', t);
  END LOOP;
END $$;

DO $$
DECLARE r text; t text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      FOREACH t IN ARRAY ARRAY['waitlist_entry', 'client_note', 'push_subscription'] LOOP
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END LOOP;
    END IF;
  END LOOP;
END $$;

-- Bilan mensuel : une tâche par entreprise, le 1er du mois à 8 h (Paris) ; chaque envoi programme le suivant.
INSERT INTO job (tenant_id, kind, ref_id, run_at)
SELECT t.id, 'monthly_report', t.id, (date_trunc('month', now() AT TIME ZONE 'Europe/Paris') + interval '1 month 8 hours') AT TIME ZONE 'Europe/Paris'
FROM tenant t
WHERE NOT t.is_demo
  AND NOT EXISTS (SELECT 1 FROM job j WHERE j.kind = 'monthly_report' AND j.tenant_id = t.id AND j.status = 'pending');
