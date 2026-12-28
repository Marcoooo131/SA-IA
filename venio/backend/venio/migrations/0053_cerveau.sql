-- Veanio Autonome, le socle : missions suivies étape par étape, automatisations, connecteurs personnalisés, ordinateurs reliés, coût des modèles d'IA.
-- Ajouts seulement, aucune donnée supprimée ; le script peut être relancé sans risque. À passer après 0051.

-- ---------------------------------------------------------------- 1. Modèles d'IA : lequel a répondu, combien, en combien de temps
ALTER TABLE assistant_log ADD COLUMN IF NOT EXISTS model text CHECK (char_length(model) <= 80);
ALTER TABLE assistant_log ADD COLUMN IF NOT EXISTS cost_usd numeric(12,6);      -- vide : tarif inconnu ; 0 : modèle local
ALTER TABLE assistant_log ADD COLUMN IF NOT EXISTS took_ms integer;
ALTER TABLE assistant_log ADD COLUMN IF NOT EXISTS route text CHECK (char_length(route) <= 200);   -- pourquoi ce modèle

-- ---------------------------------------------------------------- 2. Missions
CREATE TABLE IF NOT EXISTS veanio_mission (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,       -- la personne qui l'a confiée, seule à pouvoir la valider
  kind        text NOT NULL CHECK (kind IN ('enchainement', 'appels', 'fichier')),
  goal        text NOT NULL CHECK (char_length(goal) BETWEEN 1 AND 500),
  status      text NOT NULL CHECK (status IN ('attente', 'analyse', 'planification', 'validation', 'execution', 'verification', 'termine', 'echec', 'annule')),
  steps       jsonb NOT NULL DEFAULT '[]'::jsonb,
  data        jsonb NOT NULL DEFAULT '{}'::jsonb,
  client_ids  uuid[] NOT NULL DEFAULT '{}',
  result      text CHECK (char_length(result) <= 800),
  wake_at     timestamptz,                                                    -- quand la tâche de fond doit la reprendre
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  ended_at    timestamptz
);
CREATE INDEX IF NOT EXISTS veanio_mission_list ON veanio_mission (tenant_id, user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS veanio_mission_wake ON veanio_mission (wake_at) WHERE wake_at IS NOT NULL;

-- ---------------------------------------------------------------- 3. Connecteurs personnalisés (adresse d'un autre service, prévenue par Veanio)
CREATE TABLE IF NOT EXISTS veanio_hook (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  url          text NOT NULL CHECK (url LIKE 'https://%' AND char_length(url) <= 1000),
  secret_enc   text NOT NULL,                       -- sert à signer chaque envoi, montré une seule fois
  created_by   uuid REFERENCES app_user(id) ON DELETE SET NULL,
  last_at      timestamptz,
  last_ok      boolean,
  last_note    text CHECK (char_length(last_note) <= 200),
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- 4. Automatisations
CREATE TABLE IF NOT EXISTS veanio_automation (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,       -- ses droits sont ceux de l'automatisation
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 300),
  said         text NOT NULL DEFAULT '' CHECK (char_length(said) <= 500),     -- la demande, dans les mots de la personne
  trigger      jsonb NOT NULL,
  action       jsonb NOT NULL,
  hook_id      uuid REFERENCES veanio_hook(id) ON DELETE CASCADE,
  alone        boolean NOT NULL DEFAULT false,      -- vrai : le message part sans redemander
  active       boolean NOT NULL DEFAULT true,
  since        timestamptz NOT NULL DEFAULT now(),  -- rien de ce qui s'est passé avant l'activation ne compte
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS veanio_automation_list ON veanio_automation (tenant_id, active);
CREATE TABLE IF NOT EXISTS veanio_run (             -- un déclenchement : une même chose ne déclenche qu'une fois
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  automation_id  uuid NOT NULL REFERENCES veanio_automation(id) ON DELETE CASCADE,
  subject        text NOT NULL CHECK (char_length(subject) <= 120),
  title          text NOT NULL DEFAULT '' CHECK (char_length(title) <= 300),
  payload        jsonb NOT NULL DEFAULT '{}'::jsonb,
  client_ids     uuid[] NOT NULL DEFAULT '{}',
  status         text NOT NULL DEFAULT 'prevu' CHECK (status IN ('prevu', 'demande', 'cours', 'fait', 'echec', 'ignore')),
  result         text CHECK (char_length(result) <= 500),
  tries          smallint NOT NULL DEFAULT 0,
  due_at         timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  done_at        timestamptz,
  UNIQUE (automation_id, subject)
);
CREATE INDEX IF NOT EXISTS veanio_run_due ON veanio_run (due_at) WHERE status = 'prevu';
CREATE INDEX IF NOT EXISTS veanio_run_list ON veanio_run (tenant_id, automation_id, created_at DESC);

-- ---------------------------------------------------------------- 5. Veanio Local : ordinateurs reliés, et ce qui leur est demandé
CREATE TABLE IF NOT EXISTS veanio_computer (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,      -- lui seul peut s'en servir
  label         text NOT NULL DEFAULT 'Ordinateur' CHECK (char_length(label) BETWEEN 1 AND 60),
  code_hash     bytea UNIQUE,                        -- code à usage unique, valable dix minutes
  code_until    timestamptz,
  token_hash    bytea UNIQUE,                        -- vide tant que l'ordinateur n'a pas présenté le code
  system        text NOT NULL DEFAULT '' CHECK (char_length(system) <= 60),
  version       text NOT NULL DEFAULT '' CHECK (char_length(version) <= 20),
  folders       text[] NOT NULL DEFAULT '{}' CHECK (cardinality(folders) <= 20),   -- noms seulement : la liste qui fait foi reste sur l'ordinateur
  models        text[] NOT NULL DEFAULT '{}' CHECK (cardinality(models) <= 40),    -- modèles d'IA réellement installés
  last_seen_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS veanio_computer_user ON veanio_computer (tenant_id, user_id);
CREATE TABLE IF NOT EXISTS veanio_job (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  computer_id  uuid NOT NULL REFERENCES veanio_computer(id) ON DELETE CASCADE,
  mission_id   uuid REFERENCES veanio_mission(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('chercher', 'ouvrir', 'ecrire', 'modele')),
  args         jsonb NOT NULL DEFAULT '{}'::jsonb,
  status       text NOT NULL DEFAULT 'attente' CHECK (status IN ('attente', 'envoye', 'fait', 'echec', 'expire')),
  result       jsonb,
  expires_at   timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  done_at      timestamptz
);
CREATE INDEX IF NOT EXISTS veanio_job_next ON veanio_job (computer_id, created_at) WHERE status = 'attente';

DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['veanio_mission', 'veanio_hook', 'veanio_automation', 'veanio_run', 'veanio_computer', 'veanio_job'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I TO venio_app USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO venio_app', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN EXECUTE format('REVOKE ALL ON %I FROM %I', t, r); END IF;
    END LOOP;
  END LOOP;
END $$;

-- Un message préparé par une automatisation attend l'accord au même endroit que le reste.
ALTER TABLE veanio_initiative DROP CONSTRAINT IF EXISTS veanio_initiative_kind_check;
ALTER TABLE veanio_initiative ADD CONSTRAINT veanio_initiative_kind_check
  CHECK (kind IN ('creneau', 'reponse', 'relance', 'bilan', 'tache', 'journee', 'sans_rappel', 'brief', 'avis', 'conge', 'tampon', 'automatisation'));

-- ---------------------------------------------------------------- 6. Fonctions sans entreprise courante : elles ne rendent que des identifiants
CREATE OR REPLACE FUNCTION veanio_computer_find(p_hash bytea) RETURNS TABLE (id uuid, tenant_id uuid, user_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT c.id, c.tenant_id, c.user_id FROM veanio_computer c JOIN membership m ON m.tenant_id = c.tenant_id AND m.user_id = c.user_id
    JOIN tenant t ON t.id = c.tenant_id WHERE c.token_hash = p_hash AND m.role <> 'employee' AND t.status = 'active'
$$;
-- Le code ne sert qu'une fois : il est effacé dans la même opération que la remise du jeton.
CREATE OR REPLACE FUNCTION veanio_computer_pair(p_code bytea, p_token bytea, p_label text, p_system text, p_version text) RETURNS TABLE (id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE veanio_computer c SET token_hash = p_token, code_hash = NULL, code_until = NULL, label = left(p_label, 60), system = left(p_system, 60), version = left(p_version, 20), last_seen_at = now()
   WHERE c.code_hash = p_code AND c.code_until > now() AND c.token_hash IS NULL RETURNING c.id
$$;
CREATE OR REPLACE FUNCTION veanio_work_due() RETURNS TABLE (tenant_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT t.id FROM tenant t WHERE t.status = 'active' AND NOT t.is_demo AND (EXISTS (SELECT 1 FROM veanio_automation a WHERE a.tenant_id = t.id AND a.active)
      OR EXISTS (SELECT 1 FROM veanio_mission m WHERE m.tenant_id = t.id AND m.wake_at <= now()))
$$;

-- Droit à l'effacement : une fiche client supprimée emporte aussi les missions et les déclenchements à son sujet.
CREATE OR REPLACE FUNCTION veanio_forget_client() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  DELETE FROM veanio_initiative WHERE tenant_id = OLD.tenant_id AND OLD.id = ANY(client_ids);
  DELETE FROM veanio_mission WHERE tenant_id = OLD.tenant_id AND OLD.id = ANY(client_ids);
  DELETE FROM veanio_run WHERE tenant_id = OLD.tenant_id AND OLD.id = ANY(client_ids);
  RETURN NULL;
END $$;

-- Conservation : missions et déclenchements 90 jours ; ce qu'un ordinateur a répondu, 24 heures ; un code jamais utilisé, une journée.
CREATE OR REPLACE FUNCTION purge_cerveau() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  DELETE FROM veanio_job WHERE created_at < now() - interval '24 hours';
  DELETE FROM veanio_mission WHERE created_at < now() - interval '90 days' OR (kind = 'fichier' AND created_at < now() - interval '24 hours');
  DELETE FROM veanio_run WHERE created_at < now() - interval '90 days' AND status IN ('fait', 'echec', 'ignore');
  DELETE FROM veanio_computer WHERE token_hash IS NULL AND created_at < now() - interval '1 day';
$$;

REVOKE ALL ON FUNCTION veanio_computer_find(bytea), veanio_computer_pair(bytea, bytea, text, text, text), veanio_work_due(), purge_cerveau() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION veanio_computer_find(bytea), veanio_computer_pair(bytea, bytea, text, text, text), veanio_work_due(), purge_cerveau() TO venio_app;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION veanio_computer_find(bytea), veanio_computer_pair(bytea, bytea, text, text, text), veanio_work_due(), purge_cerveau() FROM %I', r);
    END IF;
  END LOOP;
END $$;
