-- Réponse automatique aux appels manqués depuis l'application Android Veanio (module natif, sans MacroDroid).
-- La ligne reste dans telephony_line (mode 'phone', provider 'app') ; ici, le téléphone relié et ce qui est vraiment
-- arrivé au SMS : confié au téléphone, envoyé, remis, préparé dans l'app Messages, en échec.
-- Ajouts seulement, aucune donnée supprimée ; le script peut être relancé sans risque.

CREATE TABLE IF NOT EXISTS phone_device (
  line_id         uuid PRIMARY KEY REFERENCES telephony_line(id) ON DELETE CASCADE,   -- un seul téléphone par ligne
  tenant_id       uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  user_id         uuid REFERENCES app_user(id) ON DELETE SET NULL,
  install_id      text NOT NULL CHECK (char_length(install_id) BETWEEN 8 AND 64),     -- identifiant aléatoire de l'installation
  label           text NOT NULL CHECK (char_length(label) <= 80),
  app_version     text CHECK (char_length(app_version) <= 20),
  android_sdk     integer,
  send_mode       text NOT NULL DEFAULT 'off' CHECK (send_mode IN ('auto', 'manual', 'off')),
  health          jsonb NOT NULL DEFAULT '{}',        -- dernier diagnostic : autorisations accordées, sans donnée d'appel
  consent_version text NOT NULL,                      -- texte accepté par le professionnel avant d'autoriser l'accès aux appels
  consent_at      timestamptz NOT NULL DEFAULT now(),
  connected_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS phone_device_tenant ON phone_device (tenant_id);

ALTER TABLE phone_device ENABLE ROW LEVEL SECURITY;
ALTER TABLE phone_device FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON phone_device;
CREATE POLICY tenant_isolation ON phone_device USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant());
GRANT SELECT, INSERT, UPDATE, DELETE ON phone_device TO venio_app;

-- Appel laissé sonner ou refusé, et durée de sonnerie quand le téléphone la connaît.
ALTER TABLE call ADD COLUMN IF NOT EXISTS kind text CHECK (kind IN ('missed', 'rejected'));
ALTER TABLE call ADD COLUMN IF NOT EXISTS ring_seconds real CHECK (ring_seconds >= 0);

-- État réel du SMS, rapporté par le téléphone (NULL : SMS envoyé par Veanio ou MacroDroid, comme avant).
ALTER TABLE missed_call_recovery ADD COLUMN IF NOT EXISTS phone_status text
  CHECK (phone_status IN ('to_send', 'sent', 'delivered', 'prepared', 'failed', 'unknown'));
ALTER TABLE missed_call_recovery ADD COLUMN IF NOT EXISTS phone_status_at timestamptz;
ALTER TABLE missed_call_recovery ADD COLUMN IF NOT EXISTS phone_error text CHECK (char_length(phone_error) <= 200);
ALTER TABLE missed_call_recovery ADD COLUMN IF NOT EXISTS deferred_until timestamptz;   -- appel hors horaires : réponse à la réouverture

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON phone_device FROM %I', r);
    END IF;
  END LOOP;
END $$;
