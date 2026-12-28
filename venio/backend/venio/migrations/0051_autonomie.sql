-- Veanio Autonome : ce qu'il remarque et propose, les tâches, la mémoire. Le niveau d'autonomie est dans tenant.settings -> 'autonomie'.
-- Ajouts seulement, aucune donnée supprimée ; le script peut être relancé sans risque.

CREATE TABLE IF NOT EXISTS veanio_initiative (       -- une chose remarquée, l'action préparée, et ce qui en a été fait : c'est aussi le journal
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('creneau', 'reponse', 'relance', 'bilan', 'tache', 'journee', 'sans_rappel', 'brief', 'avis', 'conge', 'tampon')),
  user_id     uuid REFERENCES app_user(id) ON DELETE CASCADE,       -- vide : pour toute l'équipe ; sinon cette personne seulement
  subject     text NOT NULL CHECK (char_length(subject) <= 120),   -- ce dont il s'agit : une même chose n'est signalée qu'une fois
  title       text NOT NULL CHECK (char_length(title) <= 300),
  why         text NOT NULL DEFAULT '' CHECK (char_length(why) <= 500),
  payload     jsonb NOT NULL DEFAULT '{}'::jsonb,
  client_ids  uuid[] NOT NULL DEFAULT '{}',
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'running', 'done', 'undone', 'dismissed', 'failed', 'expired')),
  auto        boolean NOT NULL DEFAULT false,        -- vrai : fait seul, dans la limite autorisée par `decided_by`
  result      text CHECK (char_length(result) <= 500),
  undo        jsonb,                                 -- de quoi revenir en arrière, quand c'est possible
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  decided_at  timestamptz,
  decided_by  uuid REFERENCES app_user(id) ON DELETE SET NULL,
  UNIQUE (tenant_id, kind, subject)
);
CREATE INDEX IF NOT EXISTS veanio_initiative_list ON veanio_initiative (tenant_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS veanio_task (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,   -- la personne qui doit la faire
  title       text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  due_on      date,
  due_at      time,
  urgent      boolean NOT NULL DEFAULT false,
  done_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS veanio_task_open ON veanio_task (tenant_id, user_id, due_on) WHERE done_at IS NULL;

CREATE TABLE IF NOT EXISTS veanio_memory (           -- ce que la personne a demandé de retenir, dans ses mots ; visible d'elle seule
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  text        text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 500),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS veanio_memory_user ON veanio_memory (tenant_id, user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS veanio_watch (            -- dernier passage du veilleur dans chaque entreprise
  tenant_id   uuid PRIMARY KEY REFERENCES tenant(id) ON DELETE CASCADE,
  checked_at  timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['veanio_initiative', 'veanio_task', 'veanio_memory', 'veanio_watch'] LOOP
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

-- Droit à l'effacement : une fiche client supprimée emporte ce que Veanio avait préparé à son sujet.
CREATE OR REPLACE FUNCTION veanio_forget_client() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  DELETE FROM veanio_initiative WHERE tenant_id = OLD.tenant_id AND OLD.id = ANY(client_ids);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS veanio_client_gone ON client;
CREATE TRIGGER veanio_client_gone AFTER DELETE ON client FOR EACH ROW EXECUTE FUNCTION veanio_forget_client();

-- Entreprises à regarder : actives, hors démonstration, où quelqu'un est connecté. Chaque appel les réserve pour dix minutes.
CREATE OR REPLACE FUNCTION veanio_watch_due(p_limit integer) RETURNS TABLE (tenant_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO veanio_watch AS w (tenant_id, checked_at)
  SELECT t.id, now() FROM tenant t LEFT JOIN veanio_watch v ON v.tenant_id = t.id
   WHERE t.status = 'active' AND NOT t.is_demo AND (v.checked_at IS NULL OR v.checked_at < now() - interval '10 minutes')
     AND EXISTS (SELECT 1 FROM user_session s WHERE s.tenant_id = t.id AND s.expires_at > now())
   ORDER BY v.checked_at NULLS FIRST LIMIT p_limit
  ON CONFLICT (tenant_id) DO UPDATE SET checked_at = now() WHERE w.checked_at < now() - interval '10 minutes'
  RETURNING w.tenant_id
$$;

-- Conservation : journal 90 jours, tâches faites 12 mois. La mémoire reste jusqu'à ce que la personne l'efface.
CREATE OR REPLACE FUNCTION purge_autonomie() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  DELETE FROM veanio_initiative WHERE created_at < now() - interval '90 days';
  DELETE FROM veanio_task WHERE done_at < now() - interval '12 months';
$$;

REVOKE ALL ON FUNCTION veanio_forget_client(), veanio_watch_due(integer), purge_autonomie() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION veanio_watch_due(integer), purge_autonomie() TO venio_app;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION veanio_forget_client(), veanio_watch_due(integer), purge_autonomie() FROM %I', r);
    END IF;
  END LOOP;
END $$;
