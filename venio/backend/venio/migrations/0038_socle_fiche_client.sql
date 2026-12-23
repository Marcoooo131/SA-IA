-- Lot 1 « Socle fiable et fiche client unique » : une vraie fiche par client, doublons proposés, fusion annulable,
-- journal des pannes et mesure d'audience sans cookie.
-- Ajouts seulement, aucune donnée supprimée ; le script peut être relancé sans risque.

-- ---------------------------------------------------------------- 1. Comparer deux personnes
-- Même règle que telephony/phone.py : 06 12 34 56 78, +33612345678 et 0033612345678 donnent le même numéro.
CREATE OR REPLACE FUNCTION phone_key(p text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN d ~ '^0[0-9]{9}$' THEN '+33' || substr(d, 2)
    WHEN d ~ '^[1-9][0-9]{8}$' THEN '+33' || d
    WHEN d ~ '^\+330' THEN '+33' || substr(d, 5)
    WHEN length(d) >= 7 THEN d END
  FROM (SELECT regexp_replace(regexp_replace(p, '[^0-9+]', '', 'g'), '^00', '+') AS d) x $$;

-- Prénoms et noms comparés sans accent, majuscule, espace ni tiret.
CREATE OR REPLACE FUNCTION name_key(p text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT nullif(regexp_replace(translate(lower(translate(p, 'ÀÁÂÃÄÅÇÈÉÊËÌÍÎÏÑÒÓÔÕÖÙÚÛÜÝ', 'àáâãäåçèéêëìíîïñòóôõöùúûüý')),
    'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '[\s''’.-]', '', 'g'), '') $$;

-- ---------------------------------------------------------------- 2. La fiche client
CREATE TABLE IF NOT EXISTS client (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  first_name  text NOT NULL,
  last_name   text,
  email       citext,
  phone       text,
  note        text NOT NULL DEFAULT '' CHECK (char_length(note) <= 9000),
  favorite    boolean NOT NULL DEFAULT false,
  tags        text[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 20),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS client_tenant ON client (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS client_email_key ON client (tenant_id, lower(email::text));
CREATE INDEX IF NOT EXISTS client_phone_key ON client (tenant_id, phone_key(phone));

-- Un « contact » reste la copie de ce que la personne a saisi à chaque demande ; il est désormais relié à sa fiche.
ALTER TABLE contact ADD COLUMN IF NOT EXISTS client_id uuid REFERENCES client(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS contact_client ON contact (client_id);
CREATE INDEX IF NOT EXISTS contact_phone_key ON contact (tenant_id, phone_key(phone));
CREATE INDEX IF NOT EXISTS contact_email_key ON contact (tenant_id, lower(email::text));
CREATE INDEX IF NOT EXISTS case_file_contact ON case_file (contact_id);

-- Fusion de deux fiches : la fiche retirée est gardée telle quelle pour pouvoir revenir en arrière.
CREATE TABLE IF NOT EXISTS client_merge (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  kept_id      uuid NOT NULL REFERENCES client(id) ON DELETE CASCADE,
  removed      jsonb NOT NULL,
  kept_before  jsonb NOT NULL,
  kept_after   jsonb NOT NULL,
  contact_ids  uuid[] NOT NULL,
  merged_by    uuid REFERENCES app_user(id) ON DELETE SET NULL,
  merged_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS client_merge_kept ON client_merge (kept_id);

-- « Ce sont deux personnes différentes » : la paire n'est plus proposée.
CREATE TABLE IF NOT EXISTS client_distinct (
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  a           uuid NOT NULL REFERENCES client(id) ON DELETE CASCADE,
  b           uuid NOT NULL REFERENCES client(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, a, b),
  CHECK (a < b)
);

DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['client', 'client_merge', 'client_distinct'] LOOP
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

-- ---------------------------------------------------------------- 3. Rapprochement prudent
-- Fiche certaine pour cette personne, ou NULL. Certain = même prénom ET (même e-mail, ou même téléphone sans nom
-- de famille contradictoire). Un seul point commun ne suffit pas : ce sera un doublon possible, à valider par le pro.
CREATE OR REPLACE FUNCTION client_match(p_tenant uuid, p_first text, p_last text, p_email text, p_phone text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  -- Droits du propriétaire pour que les index servent malgré la RLS ; l'entreprise est donc vérifiée ici.
  SELECT x.id FROM (
    SELECT c.client_id AS id, c.first_name, coalesce(c.last_name, k.last_name) AS last_name, true AS by_email, c.created_at
      FROM contact c JOIN client k ON k.id = c.client_id WHERE c.tenant_id = p_tenant AND c.deleted_at IS NULL AND lower(c.email::text) = lower(p_email)
    UNION ALL SELECT k.id, k.first_name, k.last_name, true, k.created_at FROM client k WHERE k.tenant_id = p_tenant AND lower(k.email::text) = lower(p_email)
    UNION ALL SELECT c.client_id, c.first_name, coalesce(c.last_name, k.last_name), false, c.created_at
      FROM contact c JOIN client k ON k.id = c.client_id WHERE c.tenant_id = p_tenant AND c.deleted_at IS NULL AND phone_key(c.phone) = phone_key(p_phone)
    UNION ALL SELECT k.id, k.first_name, k.last_name, false, k.created_at FROM client k WHERE k.tenant_id = p_tenant AND phone_key(k.phone) = phone_key(p_phone)
  ) x
  WHERE (current_tenant() IS NULL OR current_tenant() = p_tenant)   -- NULL : reprise des données et restauration
    AND name_key(x.first_name) = name_key(p_first)
    AND (x.by_email OR name_key(x.last_name) IS NULL OR name_key(p_last) IS NULL OR name_key(x.last_name) = name_key(p_last))
  ORDER BY x.by_email DESC, x.created_at, x.id LIMIT 1 $$;

-- Paires de fiches qui se ressemblent sans que ce soit certain (1 : même e-mail, 2 : même téléphone, 3 : même nom et
-- prénom sans coordonnées contradictoires), hors paires déjà écartées. Toujours limité à l'entreprise courante.
CREATE OR REPLACE FUNCTION client_pairs(p_client uuid DEFAULT NULL, p_limit integer DEFAULT 100) RETURNS TABLE (a uuid, b uuid, rank integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH raw AS MATERIALIZED (
    SELECT DISTINCT c.client_id AS id, lower(c.email::text) AS email, c.phone FROM contact c
      WHERE c.tenant_id = current_tenant() AND c.client_id IS NOT NULL AND c.deleted_at IS NULL
    UNION SELECT k.id, lower(k.email::text), k.phone FROM client k WHERE k.tenant_id = current_tenant()
  ), phones AS (SELECT DISTINCT r.id, phone_key(r.phone) AS v FROM (SELECT DISTINCT id, phone FROM raw WHERE phone IS NOT NULL) r
  ), trait AS (
    SELECT DISTINCT 1 AS kind, r.id, r.email AS v FROM raw r WHERE r.email IS NOT NULL
    UNION ALL SELECT 2, p.id, p.v FROM phones p WHERE p.v IS NOT NULL
    UNION ALL SELECT 3, k.id, name_key(k.first_name) || ' ' || name_key(k.last_name) FROM client k
      WHERE k.tenant_id = current_tenant() AND k.last_name IS NOT NULL
  ), shared AS (   -- seules les valeurs partagées par plusieurs fiches comptent ; au-delà de 20 c'est un numéro d'accueil ou un test
    SELECT t.kind, array_agg(t.id ORDER BY t.id) AS ids FROM trait t WHERE t.v IS NOT NULL GROUP BY t.kind, t.v HAVING count(*) BETWEEN 2 AND 20)
  SELECT x.id, y.id, min(s.kind)::int FROM shared s
    CROSS JOIN LATERAL unnest(s.ids) x(id) CROSS JOIN LATERAL unnest(s.ids) y(id)
    JOIN client kx ON kx.id = x.id JOIN client ky ON ky.id = y.id
  WHERE x.id < y.id AND (p_client IS NULL OR p_client IN (x.id, y.id))
    AND (s.kind < 3 OR NOT ((kx.email IS NOT NULL AND ky.email IS NOT NULL) OR (kx.phone IS NOT NULL AND ky.phone IS NOT NULL)))
    AND NOT EXISTS (SELECT 1 FROM client_distinct d WHERE d.a = x.id AND d.b = y.id)
  GROUP BY x.id, y.id ORDER BY 3, 1 LIMIT p_limit $$;

-- Chaque contact créé, d'où qu'il vienne (page, agenda, fidélité, Planity), rejoint sa fiche ou en ouvre une.
CREATE OR REPLACE FUNCTION contact_client_link() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE found uuid;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.client_id IS NULL THEN
    found := client_match(NEW.tenant_id, NEW.first_name, NEW.last_name, NEW.email::text, NEW.phone);
    IF found IS NULL THEN
      INSERT INTO client (tenant_id, first_name, last_name, email, phone, created_at)
      VALUES (NEW.tenant_id, NEW.first_name, NEW.last_name, NEW.email, NEW.phone, coalesce(NEW.created_at, now())) RETURNING id INTO found;
    END IF;
    NEW.client_id := found;
  END IF;
  -- La fiche se complète toute seule, mais ne remplace jamais une information déjà présente.
  IF NEW.client_id IS NOT NULL THEN
    UPDATE client SET last_name = coalesce(last_name, NEW.last_name), email = coalesce(email, NEW.email), phone = coalesce(phone, NEW.phone)
    WHERE id = NEW.client_id AND ((last_name IS NULL AND NEW.last_name IS NOT NULL) OR (email IS NULL AND NEW.email IS NOT NULL)
                                  OR (phone IS NULL AND NEW.phone IS NOT NULL));
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS contact_client_link ON contact;
CREATE TRIGGER contact_client_link BEFORE INSERT OR UPDATE OF email, phone, last_name ON contact
  FOR EACH ROW EXECUTE FUNCTION contact_client_link();

-- Dernière demande effacée (droit à l'effacement, durée de conservation) : la fiche disparaît avec elle.
CREATE OR REPLACE FUNCTION contact_client_cleanup() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.client_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM contact WHERE client_id = OLD.client_id) THEN
    DELETE FROM client WHERE id = OLD.client_id;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS contact_client_cleanup ON contact;
CREATE TRIGGER contact_client_cleanup AFTER DELETE ON contact FOR EACH ROW EXECUTE FUNCTION contact_client_cleanup();

-- ---------------------------------------------------------------- 4. Fusionner, revenir en arrière
CREATE OR REPLACE FUNCTION client_absorb(p_keep uuid, p_drop uuid, p_by uuid) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE k client; d client; after client; ids uuid[]; m uuid;
BEGIN
  IF p_keep = p_drop THEN RETURN NULL; END IF;
  PERFORM 1 FROM client WHERE id IN (p_keep, p_drop) ORDER BY id FOR UPDATE;
  SELECT * INTO k FROM client WHERE id = p_keep;
  SELECT * INTO d FROM client WHERE id = p_drop;
  IF k.id IS NULL OR d.id IS NULL OR k.tenant_id <> d.tenant_id THEN RETURN NULL; END IF;
  SELECT coalesce(array_agg(id), '{}') INTO ids FROM contact WHERE client_id = p_drop;
  UPDATE client SET
    last_name = coalesce(k.last_name, d.last_name), email = coalesce(k.email, d.email), phone = coalesce(k.phone, d.phone),
    note = left(concat_ws(E'\n', nullif(k.note, ''), nullif(d.note, '')), 9000),
    favorite = k.favorite OR d.favorite,
    tags = (SELECT coalesce(array_agg(x ORDER BY o), '{}') FROM (
              SELECT x, min(o) AS o FROM unnest(k.tags || d.tags) WITH ORDINALITY u(x, o) GROUP BY x ORDER BY min(o) LIMIT 20) s),
    created_at = least(k.created_at, d.created_at), updated_at = now()
  WHERE id = p_keep RETURNING * INTO after;
  UPDATE contact SET client_id = p_keep WHERE client_id = p_drop;
  UPDATE client_merge SET kept_id = p_keep WHERE kept_id = p_drop;
  INSERT INTO client_merge (tenant_id, kept_id, removed, kept_before, kept_after, contact_ids, merged_by)
  VALUES (k.tenant_id, p_keep, to_jsonb(d), to_jsonb(k), to_jsonb(after), ids, p_by) RETURNING id INTO m;
  DELETE FROM client WHERE id = p_drop;
  RETURN m;
END $$;

CREATE OR REPLACE FUNCTION client_undo_merge(p_merge uuid) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE m client_merge; b client; a client; d client;
BEGIN
  SELECT * INTO m FROM client_merge WHERE id = p_merge FOR UPDATE;
  IF m.id IS NULL OR NOT EXISTS (SELECT 1 FROM contact WHERE id = ANY (m.contact_ids)) THEN RETURN NULL; END IF;
  d := jsonb_populate_record(NULL::client, m.removed);
  b := jsonb_populate_record(NULL::client, m.kept_before);
  a := jsonb_populate_record(NULL::client, m.kept_after);
  INSERT INTO client SELECT d.*;
  UPDATE contact SET client_id = d.id WHERE id = ANY (m.contact_ids);
  -- Ce que la fusion avait apporté repart ; ce que le pro a modifié depuis reste.
  UPDATE client c SET
    last_name = CASE WHEN c.last_name IS NOT DISTINCT FROM a.last_name THEN b.last_name ELSE c.last_name END,
    email     = CASE WHEN c.email IS NOT DISTINCT FROM a.email THEN b.email ELSE c.email END,
    phone     = CASE WHEN c.phone IS NOT DISTINCT FROM a.phone THEN b.phone ELSE c.phone END,
    note      = CASE WHEN c.note = a.note THEN b.note ELSE c.note END,
    favorite  = CASE WHEN c.favorite = a.favorite THEN b.favorite ELSE c.favorite END,
    tags      = CASE WHEN c.tags = a.tags THEN b.tags ELSE c.tags END,
    created_at = b.created_at, updated_at = now()
  WHERE c.id = m.kept_id AND m.kept_id = b.id;
  UPDATE client_merge SET kept_id = d.id WHERE kept_id = m.kept_id AND id <> m.id AND merged_at < m.merged_at AND contact_ids <@ m.contact_ids;
  INSERT INTO client_distinct (tenant_id, a, b) VALUES (m.tenant_id, least(m.kept_id, d.id), greatest(m.kept_id, d.id)) ON CONFLICT DO NOTHING;
  DELETE FROM client_merge WHERE id = m.id;
  -- Fiche restée sans aucune demande (tout avait été rattaché par la fusion) : inutile de la garder.
  RETURN d.id;
END $$;

-- ---------------------------------------------------------------- 5. Reprise de l'existant
-- D'abord le regroupement déjà affiché au pro (même e-mail, sinon même téléphone), avec ses notes ; ensuite les cas
-- certains que l'ancien écran séparait. Ces rapprochements-là restent annulables, comme les autres.
DO $$
DECLARE g record; k record; new_id uuid; target uuid; has_notes boolean := to_regclass('public.client_note') IS NOT NULL;
BEGIN
  CREATE TEMP TABLE _group ON COMMIT DROP AS
    SELECT c.id AS contact_id, c.tenant_id, c.created_at, c.first_name, c.last_name, c.email, c.phone,
           CASE WHEN c.email IS NOT NULL THEN 'e:' || lower(c.email::text)
                WHEN c.phone IS NOT NULL THEN 'p:' || regexp_replace(c.phone, '[^0-9+]', '', 'g') ELSE 'c:' || c.id::text END AS key
    FROM contact c WHERE c.client_id IS NULL;
  FOR g IN SELECT tenant_id, key, array_agg(contact_id) AS ids, min(created_at) AS since,
                  (array_agg(first_name ORDER BY created_at DESC))[1] AS first_name,
                  (array_agg(last_name ORDER BY created_at DESC) FILTER (WHERE last_name IS NOT NULL))[1] AS last_name,
                  (array_agg(email::text ORDER BY created_at DESC) FILTER (WHERE email IS NOT NULL))[1] AS email,
                  (array_agg(phone ORDER BY created_at DESC) FILTER (WHERE phone IS NOT NULL))[1] AS phone
           FROM _group GROUP BY tenant_id, key LOOP
    INSERT INTO client (tenant_id, first_name, last_name, email, phone, created_at)
    VALUES (g.tenant_id, g.first_name, g.last_name, g.email, g.phone, g.since) RETURNING id INTO new_id;
    UPDATE contact SET client_id = new_id WHERE id = ANY (g.ids);
    IF has_notes THEN
      UPDATE client c SET note = n.note, favorite = n.favorite FROM client_note n
      WHERE c.id = new_id AND n.tenant_id = g.tenant_id AND n.client_key = g.key;
    END IF;
  END LOOP;
  FOR k IN SELECT DISTINCT a.id, b.id AS other, b.created_at FROM client a JOIN contact ca ON ca.client_id = a.id
             JOIN client b ON b.tenant_id = a.tenant_id AND (b.created_at, b.id) < (a.created_at, a.id) JOIN contact cb ON cb.client_id = b.id
           WHERE a.id IN (SELECT x.client_id FROM contact x JOIN _group g2 ON g2.contact_id = x.id)
             AND name_key(ca.first_name) = name_key(cb.first_name) AND phone_key(ca.phone) = phone_key(cb.phone)
             AND (name_key(ca.last_name) IS NULL OR name_key(cb.last_name) IS NULL OR name_key(ca.last_name) = name_key(cb.last_name))
           ORDER BY b.created_at, b.id LOOP
    IF EXISTS (SELECT 1 FROM client WHERE id = k.id) AND EXISTS (SELECT 1 FROM client WHERE id = k.other) THEN
      target := client_absorb(k.other, k.id, NULL);
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------- 6. Rappels SMS : la question n'était jamais posée
-- Les anciens « refus » enregistrés sans que le client ait vu la question sont signalés comme tels (aucune ligne supprimée).
UPDATE consent SET proof = proof || '{"non_demande": true}'::jsonb
WHERE channel = 'sms' AND purpose = 'transactional' AND NOT granted AND NOT (proof ? 'non_demande')
  AND proof->>'text' = 'Recevoir les rappels de rendez-vous par SMS';

-- ---------------------------------------------------------------- 7. Pannes et mesure d'audience (équipe Veanio)
CREATE TABLE IF NOT EXISTS app_error (           -- une ligne par type d'erreur, sans donnée de client
  signature   text PRIMARY KEY CHECK (char_length(signature) <= 64),
  place       text NOT NULL CHECK (char_length(place) <= 200),
  message     text NOT NULL CHECK (char_length(message) <= 500),
  count       integer NOT NULL DEFAULT 1,
  first_at    timestamptz NOT NULL DEFAULT now(),
  last_at     timestamptz NOT NULL DEFAULT now(),
  alerted_at  timestamptz,
  resolved_at timestamptz
);
CREATE TABLE IF NOT EXISTS site_stat (           -- totaux par jour : aucun visiteur n'est identifié ni suivi
  day         date NOT NULL,
  event       text NOT NULL CHECK (char_length(event) <= 20),
  page        text NOT NULL CHECK (char_length(page) <= 80),
  source      text NOT NULL CHECK (char_length(source) <= 40),
  count       integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, event, page, source)
);

DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['app_error', 'site_stat'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS staff_only ON %I', t);
    EXECUTE format('CREATE POLICY staff_only ON %I TO venio_app USING (crm_staff_role() IS NOT NULL) WITH CHECK (crm_staff_role() IS NOT NULL)', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO venio_app', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN EXECUTE format('REVOKE ALL ON %I FROM %I', t, r); END IF;
    END LOOP;
  END LOOP;
END $$;

-- Enregistre une erreur ; rend vrai s'il faut prévenir l'équipe (nouvelle, revenue après correction, ou pas signalée depuis 6 h).
CREATE OR REPLACE FUNCTION app_error_record(p_signature text, p_place text, p_message text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE e app_error;
BEGIN
  INSERT INTO app_error AS x (signature, place, message) VALUES (left(p_signature, 64), left(p_place, 200), left(p_message, 500))
  ON CONFLICT (signature) DO UPDATE SET count = x.count + 1, last_at = now(), message = EXCLUDED.message,
    alerted_at = CASE WHEN x.resolved_at IS NULL THEN x.alerted_at END, resolved_at = NULL
  RETURNING * INTO e;
  IF e.alerted_at IS NULL OR e.alerted_at < now() - interval '6 hours' THEN
    UPDATE app_error SET alerted_at = now() WHERE signature = e.signature;
    RETURN true;
  END IF;
  RETURN false;
END $$;

CREATE OR REPLACE FUNCTION site_stat_add(p_day date, p_event text, p_page text, p_source text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO site_stat AS s (day, event, page, source, count) VALUES (p_day, p_event, p_page, p_source, 1)
  ON CONFLICT (day, event, page, source) DO UPDATE SET count = s.count + 1 $$;

REVOKE ALL ON FUNCTION app_error_record(text, text, text), site_stat_add(date, text, text, text),
  client_match(uuid, text, text, text, text), client_pairs(uuid, integer), client_absorb(uuid, uuid, uuid), client_undo_merge(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_error_record(text, text, text), site_stat_add(date, text, text, text),
  client_match(uuid, text, text, text, text), client_pairs(uuid, integer), client_absorb(uuid, uuid, uuid), client_undo_merge(uuid) TO venio_app;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION app_error_record(text, text, text), site_stat_add(date, text, text, text),'
        ' client_match(uuid, text, text, text, text), client_pairs(uuid, integer), client_absorb(uuid, uuid, uuid), client_undo_merge(uuid) FROM %I', r);
    END IF;
  END LOOP;
END $$;
