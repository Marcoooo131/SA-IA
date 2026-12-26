-- Mails de prospection par code postal : zones à explorer, messages préparés un par un (validés par un membre de
-- l'équipe avant de partir), réponses reçues, état de la boîte mail.
-- RGPD : seules les adresses qu'une entreprise publie elle-même (OpenStreetMap ou son site) sont gardées, avec leur
-- source. Une opposition efface les messages et ne laisse qu'une empreinte de l'adresse, pour ne plus jamais lui écrire.
ALTER TABLE prospect ADD COLUMN IF NOT EXISTS email_source text CHECK (char_length(email_source) <= 400);
ALTER TABLE prospect ADD COLUMN IF NOT EXISTS email_invalid boolean NOT NULL DEFAULT false;
ALTER TABLE prospect ADD COLUMN IF NOT EXISTS public_name text CHECK (char_length(public_name) <= 200);
-- Prise de rendez-vous repérée sur le site : NULL = site non lu, '' = rien trouvé, sinon le nom de l'outil.
ALTER TABLE prospect ADD COLUMN IF NOT EXISTS booking_tool text CHECK (char_length(booking_tool) <= 40);

CREATE TABLE IF NOT EXISTS prospect_zone (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  postal_code  text NOT NULL UNIQUE CHECK (postal_code ~ '^[0-9]{5}$'),
  trades       text[] NOT NULL CHECK (cardinality(trades) BETWEEN 1 AND 30),
  status       text NOT NULL DEFAULT 'attente' CHECK (status IN ('attente', 'en_cours', 'termine', 'erreur')),
  companies    integer NOT NULL DEFAULT 0,
  with_email   integer NOT NULL DEFAULT 0,
  detail       text CHECK (char_length(detail) <= 300),
  created_by   uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  started_at   timestamptz,
  done_at      timestamptz
);

CREATE TABLE IF NOT EXISTS prospect_message (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id  uuid NOT NULL REFERENCES prospect(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('premier', 'relance', 'reponse', 'recu')),
  status       text NOT NULL CHECK (status IN ('a_valider', 'en_file', 'envoi', 'envoye', 'echec', 'ecarte', 'recu')),
  subject      text NOT NULL DEFAULT '' CHECK (char_length(subject) <= 300),
  body         text NOT NULL CHECK (char_length(body) <= 20000),
  message_id   text UNIQUE CHECK (char_length(message_id) <= 500),
  automatic    boolean NOT NULL DEFAULT false,   -- réponse automatique (absence, accusé de réception)
  approved_by  uuid REFERENCES app_user(id) ON DELETE SET NULL,
  read_at      timestamptz,
  error        text CHECK (char_length(error) <= 300),
  created_at   timestamptz NOT NULL DEFAULT now(),
  at           timestamptz                       -- date d'envoi ou de réception
);
CREATE INDEX IF NOT EXISTS prospect_message_thread ON prospect_message (prospect_id, created_at);
CREATE INDEX IF NOT EXISTS prospect_message_status ON prospect_message (status, created_at);
-- Un seul premier message et une seule relance par entreprise, quoi qu'il arrive.
CREATE UNIQUE INDEX IF NOT EXISTS prospect_message_once ON prospect_message (prospect_id, kind) WHERE kind IN ('premier', 'relance');

CREATE TABLE IF NOT EXISTS prospect_mailbox (
  id           smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  paused       boolean NOT NULL DEFAULT false,
  daily_cap    smallint NOT NULL DEFAULT 15 CHECK (daily_cap BETWEEN 1 AND 25),
  uidvalidity  bigint,
  last_uid     bigint,
  checked_at   timestamptz,
  reminded_on  date,                              -- dernier rappel du matin envoyé à l'équipe
  error        text CHECK (char_length(error) <= 300)
);
INSERT INTO prospect_mailbox (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS prospect_stop (
  email_hash   text PRIMARY KEY CHECK (email_hash ~ '^[0-9a-f]{64}$'),
  at           timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['prospect_zone', 'prospect_message', 'prospect_mailbox', 'prospect_stop'] LOOP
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

CREATE OR REPLACE FUNCTION prospect_email_hash(p_email text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, public AS $$
  SELECT encode(sha256(convert_to(lower(btrim(p_email)), 'UTF8')), 'hex') $$;

-- Opposition (bouton de l'équipe, lien de désinscription ou réponse « STOP ») : les messages disparaissent, l'empreinte reste.
CREATE OR REPLACE FUNCTION prospect_on_stop() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.status = 'opposition' AND OLD.status <> 'opposition' THEN
    IF OLD.email IS NOT NULL THEN
      INSERT INTO prospect_stop (email_hash) VALUES (prospect_email_hash(OLD.email)) ON CONFLICT DO NOTHING;
    END IF;
    DELETE FROM prospect_message WHERE prospect_id = NEW.id;
    NEW.email_source := NULL; NEW.public_name := NULL; NEW.booking_tool := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS prospect_stop_trigger ON prospect;
CREATE TRIGGER prospect_stop_trigger BEFORE UPDATE OF status ON prospect FOR EACH ROW EXECUTE FUNCTION prospect_on_stop();

-- Peut-on écrire à cette adresse ? Non si elle s'est opposée ou si elle a déjà un compte Veanio.
CREATE OR REPLACE FUNCTION prospect_can_write(p_email text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM crm_require_staff();
  RETURN NOT EXISTS (SELECT 1 FROM prospect_stop WHERE email_hash = prospect_email_hash(p_email))
     AND NOT EXISTS (SELECT 1 FROM app_user WHERE lower(email::text) = lower(btrim(p_email)));
END $$;

-- Tâche de fond : elle agit au nom d'un propriétaire de l'équipe, les règles d'accès restent donc les mêmes.
CREATE OR REPLACE FUNCTION prospect_mail_actor() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT user_id FROM staff_member WHERE active AND role IN ('owner', 'admin') ORDER BY (role = 'owner') DESC, created_at LIMIT 1 $$;

REVOKE ALL ON FUNCTION prospect_email_hash(text), prospect_on_stop(), prospect_can_write(text), prospect_mail_actor() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION prospect_email_hash(text), prospect_can_write(text), prospect_mail_actor() TO venio_app;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION prospect_email_hash(text), prospect_on_stop(), prospect_can_write(text), prospect_mail_actor() FROM %I', r);
    END IF;
  END LOOP;
END $$;
