-- Horaires exceptionnels, photos et documents sur la fiche client, historique de l'assistant, accueil au choix.
-- Ajouts seulement, aucune donnée supprimée ; le script peut être relancé sans risque. À passer après 0039.

-- ---------------------------------------------------------------- 1. Horaires exceptionnels
-- Pour un jour donné, ces plages remplacent les horaires habituels (même un jour férié).
CREATE TABLE IF NOT EXISTS special_hours (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  resource_id  uuid REFERENCES resource(id) ON DELETE CASCADE,   -- NULL : toute l'équipe
  day          date NOT NULL,
  start_time   time NOT NULL,
  end_time     time NOT NULL,
  note         text CHECK (char_length(note) <= 120),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (end_time > start_time)
);
CREATE INDEX IF NOT EXISTS special_hours_day ON special_hours (tenant_id, day);
ALTER TABLE special_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE special_hours FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON special_hours;
CREATE POLICY tenant_isolation ON special_hours TO venio_app USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant());
GRANT SELECT, INSERT, UPDATE, DELETE ON special_hours TO venio_app;

-- ---------------------------------------------------------------- 2. Photos et documents ajoutés par le professionnel
-- Reliés à une demande du client : ils suivent les fusions et séparations de fiches, et l'effacement.
ALTER TABLE file_object ADD COLUMN IF NOT EXISTS contact_id uuid REFERENCES contact(id) ON DELETE CASCADE;
ALTER TABLE file_object ADD COLUMN IF NOT EXISTS added_by uuid REFERENCES app_user(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS file_object_contact ON file_object (contact_id) WHERE contact_id IS NOT NULL;

-- ---------------------------------------------------------------- 3. Assistant : réponses relisibles pendant 30 jours, par la même personne
ALTER TABLE assistant_log ADD COLUMN IF NOT EXISTS answer jsonb;
ALTER TABLE assistant_log ADD COLUMN IF NOT EXISTS ai boolean NOT NULL DEFAULT true;   -- faux : réponse sans intelligence artificielle, jamais comptée
CREATE INDEX IF NOT EXISTS assistant_log_user ON assistant_log (tenant_id, user_id, created_at DESC);
CREATE OR REPLACE FUNCTION purge_2030() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE assistant_log SET question = NULL, answer = NULL WHERE (question IS NOT NULL OR answer IS NOT NULL) AND created_at < now() - interval '30 days';
  DELETE FROM assistant_log WHERE created_at < now() - interval '12 months';
  DELETE FROM assistant_action WHERE created_at < now() - interval '30 days';
  DELETE FROM special_hours WHERE day < current_date - 60;
$$;

-- ---------------------------------------------------------------- 4. Accueil au choix de chacun
ALTER TABLE membership ADD COLUMN IF NOT EXISTS home jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON special_hours FROM %I', r);
      EXECUTE format('REVOKE ALL ON FUNCTION purge_2030() FROM %I', r);
    END IF;
  END LOOP;
END $$;
