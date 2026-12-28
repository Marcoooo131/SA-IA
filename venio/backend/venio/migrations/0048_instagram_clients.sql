-- Instagram dans l'espace de chaque entreprise : son compte relié, ses publications, ses résultats, et des idées de vidéos.
-- Même fonctionnement que 0037 et 0046 (comptes de Veanio), mais chaque ligne appartient à une entreprise et n'est visible que d'elle.
-- Ajouts seulement, aucune donnée supprimée ; le script peut être relancé sans risque.

CREATE TABLE IF NOT EXISTS insta_account (
  tenant_id     uuid PRIMARY KEY REFERENCES tenant(id) ON DELETE CASCADE,
  external_id   text CHECK (char_length(external_id) <= 100),        -- compte professionnel
  app_user_id   text CHECK (char_length(app_user_id) <= 100),        -- même compte, tel que Meta le nomme dans ses demandes de retrait
  username      text CHECK (char_length(username) <= 100),
  access_enc    text NOT NULL CHECK (char_length(access_enc) <= 4000),   -- jeton chiffré par l'application
  expires_at    timestamptz NOT NULL,
  refreshed_at  timestamptz NOT NULL DEFAULT now(),
  can_publish   boolean NOT NULL DEFAULT false,
  connected_by  uuid REFERENCES app_user(id) ON DELETE SET NULL,
  connected_at  timestamptz NOT NULL DEFAULT now(),
  synced_at     timestamptz,
  claimed_at    timestamptz,                                         -- un relevé à la fois
  error         text CHECK (char_length(error) <= 300)
);
CREATE INDEX IF NOT EXISTS insta_account_sync ON insta_account (claimed_at NULLS FIRST);

CREATE TABLE IF NOT EXISTS insta_publication (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  caption       text NOT NULL DEFAULT '' CHECK (char_length(caption) <= 2200),
  brief         text CHECK (char_length(brief) <= 3000),             -- ce qu'il faut filmer, quand la publication vient d'une idée
  cover_ms      integer NOT NULL DEFAULT 0 CHECK (cover_ms BETWEEN 0 AND 900000),
  ai_label      boolean NOT NULL DEFAULT false,
  scheduled_at  timestamptz,
  validated_by  uuid REFERENCES app_user(id) ON DELETE SET NULL,
  validated_at  timestamptz,                                         -- vide : brouillon
  reminded_at   timestamptz,                                         -- brouillon prévu aujourd'hui, photo manquante : prévenu une seule fois
  mode          text NOT NULL DEFAULT 'manuel' CHECK (mode IN ('auto', 'manuel')),
  status        text NOT NULL DEFAULT 'brouillon' CHECK (status IN ('brouillon', 'programme', 'envoi', 'a_faire', 'publie', 'echec')),
  container_id  text CHECK (char_length(container_id) <= 100),       -- préparée chez Instagram, publiable une seule fois
  container_at  timestamptz,
  external_id   text CHECK (char_length(external_id) <= 100),
  url           text CHECK (char_length(url) <= 500),
  error         text CHECK (char_length(error) <= 300),
  attempts      smallint NOT NULL DEFAULT 0,
  next_at       timestamptz,
  claimed_at    timestamptz,
  published_at  timestamptz,
  files_gone_at timestamptz,
  created_by    uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  CHECK (validated_at IS NULL OR scheduled_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS insta_publication_due ON insta_publication (scheduled_at) WHERE status IN ('brouillon', 'programme', 'envoi');

CREATE TABLE IF NOT EXISTS insta_file (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  publication_id  uuid NOT NULL,
  position        smallint NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 99),
  storage_key     text NOT NULL UNIQUE CHECK (char_length(storage_key) <= 200),
  mime            text NOT NULL CHECK (mime IN ('video/mp4', 'video/quicktime', 'image/jpeg')),
  bytes           integer NOT NULL CHECK (bytes BETWEEN 1 AND 52428800),
  uploaded_at     timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, publication_id) REFERENCES insta_publication (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS insta_file_publication ON insta_file (tenant_id, publication_id, position);

CREATE TABLE IF NOT EXISTS insta_day (
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  day         date NOT NULL,
  followers   integer CHECK (followers >= 0),
  views       bigint CHECK (views >= 0),
  reach       bigint CHECK (reach >= 0),
  likes       integer CHECK (likes >= 0),
  comments    integer CHECK (comments >= 0),
  shares      integer CHECK (shares >= 0),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, day)
);

CREATE TABLE IF NOT EXISTS insta_post (
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  external_id  text NOT NULL CHECK (char_length(external_id) <= 100),
  posted_at    timestamptz NOT NULL,
  kind         text CHECK (char_length(kind) <= 20),
  caption      text CHECK (char_length(caption) <= 500),
  url          text CHECK (char_length(url) <= 500),
  views        bigint CHECK (views >= 0),
  reach        bigint CHECK (reach >= 0),
  likes        integer CHECK (likes >= 0),
  comments     integer CHECK (comments >= 0),
  shares       integer CHECK (shares >= 0),
  saves        integer CHECK (saves >= 0),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, external_id)
);
CREATE INDEX IF NOT EXISTS insta_post_date ON insta_post (tenant_id, posted_at DESC);

DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['insta_account', 'insta_publication', 'insta_file', 'insta_day', 'insta_post'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I TO venio_app USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO venio_app', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- ----------------------------------------------------------------- tâches de fond, toutes entreprises confondues
-- Elles ne rendent que des identifiants : chaque publication est ensuite relue dans le contexte de son entreprise.

-- Ce qui est arrivé à l'heure. Réservé cinq minutes : deux serveurs ne traitent jamais la même ligne.
-- « retard » : plus de trois heures après l'heure prévue, on demande au lieu de publier en pleine nuit.
CREATE OR REPLACE FUNCTION insta_due() RETURNS TABLE (tenant_id uuid, id uuid, what text)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH late AS (
    UPDATE insta_publication p SET status = 'echec', updated_at = now(),
      error = 'L''heure prévue est passée de plus de trois heures. Choisissez un autre moment, ou réessayez pour publier maintenant.'
    WHERE p.status = 'programme' AND p.mode = 'auto' AND p.validated_at IS NOT NULL AND p.scheduled_at < now() - interval '3 hours'
    RETURNING p.tenant_id, p.id),
  pick AS (
    SELECT p.id FROM insta_publication p JOIN tenant t ON t.id = p.tenant_id
    WHERE p.validated_at IS NOT NULL AND t.status = 'active' AND NOT t.is_demo
      AND ((p.status = 'programme' AND p.scheduled_at <= now() AND NOT (p.mode = 'auto' AND p.scheduled_at < now() - interval '3 hours'))
        OR (p.status = 'envoi' AND coalesce(p.next_at, now()) <= now() AND (p.claimed_at IS NULL OR p.claimed_at < now() - interval '5 minutes')))
    ORDER BY p.scheduled_at LIMIT 20 FOR UPDATE OF p SKIP LOCKED),
  due AS (
    UPDATE insta_publication p SET status = CASE WHEN p.mode = 'auto' THEN 'envoi' ELSE 'a_faire' END, claimed_at = now()
    FROM pick WHERE p.id = pick.id RETURNING p.tenant_id, p.id, p.mode),
  empty AS (   -- brouillon prévu dans les douze heures, sans photo ni vidéo
    UPDATE insta_publication p SET reminded_at = now()
    WHERE p.id IN (SELECT x.id FROM insta_publication x JOIN tenant t ON t.id = x.tenant_id
      WHERE x.status = 'brouillon' AND x.reminded_at IS NULL AND x.scheduled_at BETWEEN now() AND now() + interval '12 hours' AND t.status = 'active' AND NOT t.is_demo
        AND extract(hour FROM now() AT TIME ZONE t.timezone) BETWEEN 8 AND 20
      LIMIT 20 FOR UPDATE OF x SKIP LOCKED)
    RETURNING p.tenant_id, p.id)
  SELECT late.tenant_id, late.id, 'retard' FROM late
  UNION ALL SELECT due.tenant_id, due.id, due.mode FROM due
  UNION ALL SELECT empty.tenant_id, empty.id, 'rappel' FROM empty
$$;

-- Comptes à relever, chacun au plus toutes les six heures.
CREATE OR REPLACE FUNCTION insta_sync_due() RETURNS TABLE (tenant_id uuid)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE insta_account a SET claimed_at = now()
  WHERE a.tenant_id IN (SELECT x.tenant_id FROM insta_account x JOIN tenant t ON t.id = x.tenant_id
    WHERE (x.claimed_at IS NULL OR x.claimed_at < now() - interval '6 hours') AND t.status = 'active' AND NOT t.is_demo
      AND (x.error IS NULL OR x.claimed_at IS NULL OR x.claimed_at < now() - interval '1 day')
    ORDER BY x.claimed_at NULLS FIRST LIMIT 5 FOR UPDATE OF x SKIP LOCKED)
  RETURNING a.tenant_id
$$;

-- Fichiers à effacer du stockage : publication en ligne depuis deux jours, ou brouillon oublié depuis deux mois.
CREATE OR REPLACE FUNCTION insta_files_due() RETURNS TABLE (tenant_id uuid, id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT p.tenant_id, p.id FROM insta_publication p
  WHERE EXISTS (SELECT 1 FROM insta_file f WHERE f.publication_id = p.id)
    AND ((p.status = 'publie' AND p.published_at < now() - interval '2 days') OR (p.status = 'brouillon' AND p.updated_at < now() - interval '60 days'))
  LIMIT 20
$$;

-- Place occupée dans l'espace des vidéos, back-office compris.
CREATE OR REPLACE FUNCTION social_stored() RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT (SELECT coalesce(sum(bytes), 0) FROM insta_file)::bigint
       + (SELECT coalesce(sum(f.bytes), 0) FROM social_file f JOIN social_publication p ON p.id = f.publication_id WHERE p.files_gone_at IS NULL)::bigint
$$;

-- Vidéos montrées aux entreprises : la sélection de Veanio et celles que l'équipe a gardées, jamais une trouvaille non relue.
CREATE OR REPLACE FUNCTION insta_ideas() RETURNS TABLE (id uuid, network text, url text, title text, author text, trade text, theme text, views bigint, likes bigint, source text, seen_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT t.id, t.network, t.url, t.title, t.author, t.trade, t.theme, t.views, t.likes, t.source, t.seen_at FROM social_trend t
  WHERE t.status = 'gardee' OR (t.source = 'selection' AND t.status = 'nouvelle')
  ORDER BY (t.status = 'gardee') DESC, greatest(coalesce(t.likes, 0), coalesce(t.views, 0) / 10) DESC, t.created_at LIMIT 40
$$;

-- Demandes de Meta : la personne a retiré l'application, ou demande l'effacement de ses données. L'accès et les chiffres relevés
-- disparaissent. Le compte est désigné par Meta dans un message signé, vérifié par l'application avant l'appel.
CREATE OR REPLACE FUNCTION insta_forget(p_user text) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE ids uuid[]; n integer;
BEGIN
  IF coalesce(p_user, '') = '' THEN RETURN 0; END IF;
  SELECT coalesce(array_agg(a.tenant_id), '{}') INTO ids FROM insta_account a WHERE a.app_user_id = p_user OR a.external_id = p_user;
  DELETE FROM insta_account a WHERE a.tenant_id = ANY(ids);
  DELETE FROM insta_day d WHERE d.tenant_id = ANY(ids);
  DELETE FROM insta_post p WHERE p.tenant_id = ANY(ids);
  -- Ce qui devait partir tout seul se partage maintenant à la main.
  UPDATE insta_publication p SET mode = 'manuel' WHERE p.tenant_id = ANY(ids) AND p.status = 'programme';
  DELETE FROM social_account s WHERE s.network = 'instagram' AND s.external_id = p_user;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n + cardinality(ids);
END $$;

-- Back-office : qui a relié son compte. Ni jeton, ni texte, ni fichier.
CREATE OR REPLACE FUNCTION crm_insta_clients() RETURNS TABLE (id uuid, name text, username text, connected_at timestamptz, error text, published integer, planned integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM crm_require_staff();
  RETURN QUERY
  SELECT t.id, t.name, a.username, a.connected_at, a.error,
         (SELECT count(*)::int FROM insta_publication p WHERE p.tenant_id = t.id AND p.status = 'publie'),
         (SELECT count(*)::int FROM insta_publication p WHERE p.tenant_id = t.id AND p.status IN ('programme', 'envoi', 'a_faire'))
  FROM tenant t LEFT JOIN insta_account a ON a.tenant_id = t.id
  WHERE NOT t.is_demo AND (a.tenant_id IS NOT NULL OR EXISTS (SELECT 1 FROM insta_publication p WHERE p.tenant_id = t.id))
  ORDER BY a.connected_at DESC NULLS LAST, t.name LIMIT 200;
END $$;

DO $$
DECLARE f text; r text;
BEGIN
  FOREACH f IN ARRAY ARRAY['insta_due()', 'insta_sync_due()', 'insta_files_due()', 'social_stored()', 'insta_ideas()', 'insta_forget(text)', 'crm_insta_clients()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO venio_app', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;
END $$;
