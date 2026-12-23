-- Lots 2 à 7 : communication, assistant, campagnes, équipe, agenda externe, double vérification.
-- Ajouts seulement, aucune donnée supprimée ; le script peut être relancé sans risque. À passer après 0038.

-- ---------------------------------------------------------------- 1. Communication
-- Étapes de suivi, communes aux appels manqués et aux messages de la page.
ALTER TABLE missed_call_recovery ADD COLUMN IF NOT EXISTS stage text;
ALTER TABLE missed_call_recovery ADD COLUMN IF NOT EXISTS assignee_id uuid REFERENCES app_user(id) ON DELETE SET NULL;
ALTER TABLE contact_request ADD COLUMN IF NOT EXISTS stage text;
ALTER TABLE contact_request ADD COLUMN IF NOT EXISTS assignee_id uuid REFERENCES app_user(id) ON DELETE SET NULL;
UPDATE missed_call_recovery SET stage = CASE WHEN booked_at IS NOT NULL THEN 'rdv' WHEN handled_at IS NOT NULL THEN 'contacte' ELSE 'nouveau' END WHERE stage IS NULL;
UPDATE contact_request SET stage = CASE WHEN status = 'handled' THEN 'contacte' ELSE 'nouveau' END WHERE stage IS NULL;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['missed_call_recovery', 'contact_request'] LOOP
    EXECUTE format('ALTER TABLE %I ALTER COLUMN stage SET DEFAULT ''nouveau''', t);
    EXECUTE format('ALTER TABLE %I ALTER COLUMN stage SET NOT NULL', t);
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT IF EXISTS %I', t, t || '_stage');
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (stage IN (''nouveau'', ''a_rappeler'', ''contacte'', ''rdv'', ''sans_suite''))', t, t || '_stage');
  END LOOP;
END $$;

-- L'étape et les anciens repères (« traité », rendez-vous obtenu) restent d'accord, quel que soit l'écran utilisé.
CREATE OR REPLACE FUNCTION follow_up_sync() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'missed_call_recovery' THEN
    IF NEW.booked_at IS NOT NULL AND OLD.booked_at IS NULL THEN NEW.stage := 'rdv'; END IF;
    IF NEW.handled_at IS NOT NULL AND OLD.handled_at IS NULL AND NEW.stage = OLD.stage AND NEW.stage IN ('nouveau', 'a_rappeler') THEN NEW.stage := 'contacte'; END IF;
    IF NEW.stage <> OLD.stage THEN
      NEW.handled_at := CASE WHEN NEW.stage IN ('nouveau', 'a_rappeler') THEN NULL ELSE coalesce(NEW.handled_at, now()) END;
    END IF;
  ELSE
    IF NEW.status <> OLD.status AND NEW.stage = OLD.stage THEN NEW.stage := CASE WHEN NEW.status = 'handled' THEN 'contacte' ELSE 'nouveau' END; END IF;
    IF NEW.stage <> OLD.stage THEN
      NEW.status := CASE WHEN NEW.stage IN ('nouveau', 'a_rappeler') THEN 'new' ELSE 'handled' END;
      NEW.handled_at := CASE WHEN NEW.status = 'new' THEN NULL ELSE coalesce(NEW.handled_at, now()) END;
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS follow_up_sync ON missed_call_recovery;
CREATE TRIGGER follow_up_sync BEFORE UPDATE ON missed_call_recovery FOR EACH ROW EXECUTE FUNCTION follow_up_sync();
DROP TRIGGER IF EXISTS follow_up_sync ON contact_request;
CREATE TRIGGER follow_up_sync BEFORE UPDATE ON contact_request FOR EACH ROW EXECUTE FUNCTION follow_up_sync();

ALTER TABLE notification ADD COLUMN IF NOT EXISTS subject text;

CREATE TABLE IF NOT EXISTS exchange (              -- réponses et notes sur un appel ou un message
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  recovery_id     uuid REFERENCES missed_call_recovery(id) ON DELETE CASCADE,
  request_id      uuid REFERENCES contact_request(id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('email', 'sms', 'note')),
  body            text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  author_id       uuid REFERENCES app_user(id) ON DELETE SET NULL,
  notification_id uuid REFERENCES notification(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(recovery_id, request_id) = 1)
);
CREATE INDEX IF NOT EXISTS exchange_recovery ON exchange (recovery_id, created_at);
CREATE INDEX IF NOT EXISTS exchange_request ON exchange (request_id, created_at);

CREATE TABLE IF NOT EXISTS message_template (      -- textes modifiés par le pro, et réponses rapides (clé « reponse:… »)
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  key         text NOT NULL CHECK (char_length(key) BETWEEN 1 AND 60),
  title       text CHECK (char_length(title) <= 60),
  body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, key)
);

-- ---------------------------------------------------------------- 2. Campagnes
CREATE TABLE IF NOT EXISTS marketing_choice (      -- accord ou refus de recevoir des offres, par adresse ou numéro
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  channel     text NOT NULL CHECK (channel IN ('email', 'sms')),
  address     text NOT NULL CHECK (char_length(address) <= 254),   -- e-mail en minuscules ou numéro +33…
  granted     boolean NOT NULL,
  source      text NOT NULL CHECK (source IN ('lien_stop', 'professionnel', 'reservation', 'fidelite')),
  at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, channel, address)
);
CREATE TABLE IF NOT EXISTS campaign (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  channel       text NOT NULL CHECK (channel IN ('email', 'sms')),
  segment       text NOT NULL CHECK (char_length(segment) <= 30),
  service_id    uuid REFERENCES service(id) ON DELETE SET NULL,
  subject       text CHECK (char_length(subject) <= 120),
  body          text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'cancelled')),
  scheduled_for timestamptz,
  recipients    integer NOT NULL DEFAULT 0,
  credits       integer NOT NULL DEFAULT 0,
  created_by    uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  sent_at       timestamptz
);
CREATE INDEX IF NOT EXISTS campaign_tenant ON campaign (tenant_id, created_at DESC);
CREATE TABLE IF NOT EXISTS campaign_recipient (
  campaign_id     uuid NOT NULL REFERENCES campaign(id) ON DELETE CASCADE,
  tenant_id       uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  client_id       uuid NOT NULL REFERENCES client(id) ON DELETE CASCADE,
  notification_id uuid REFERENCES notification(id) ON DELETE SET NULL,
  basis           text NOT NULL CHECK (basis IN ('accord', 'client_existant')),   -- pourquoi l'envoi était permis
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (campaign_id, client_id)
);
CREATE INDEX IF NOT EXISTS campaign_recipient_client ON campaign_recipient (client_id, created_at DESC);

-- ---------------------------------------------------------------- 3. Agenda externe, catégories, monnaie
CREATE TABLE IF NOT EXISTS calendar_link (         -- agenda personnel lu par Veanio pour bloquer les créneaux
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  resource_id  uuid NOT NULL REFERENCES resource(id) ON DELETE CASCADE,
  label        text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 60),
  url_enc      text NOT NULL,                      -- adresse secrète, chiffrée
  synced_at    timestamptz,
  claimed_at   timestamptz,
  events       integer NOT NULL DEFAULT 0,
  error        text CHECK (char_length(error) <= 200),
  created_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE time_off ADD COLUMN IF NOT EXISTS calendar_link_id uuid REFERENCES calendar_link(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS time_off_calendar ON time_off (calendar_link_id) WHERE calendar_link_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS calendar_feed (         -- abonnement à l'agenda Veanio depuis Google, Apple ou Outlook
  token_hash   bytea PRIMARY KEY,
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  resource_id  uuid REFERENCES resource(id) ON DELETE CASCADE,   -- NULL : toute l'équipe
  created_by   uuid REFERENCES app_user(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  used_at      timestamptz
);
ALTER TABLE service ADD COLUMN IF NOT EXISTS category text CHECK (char_length(category) <= 60);
ALTER TABLE tenant ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'EUR' CHECK (currency ~ '^[A-Z]{3}$');

-- ---------------------------------------------------------------- 4. Assistant
CREATE TABLE IF NOT EXISTS assistant_log (         -- journal : quels outils, quel coût ; les questions s'effacent après 30 jours
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  user_id     uuid REFERENCES app_user(id) ON DELETE SET NULL,
  question    text CHECK (char_length(question) <= 1000),
  tools       text[] NOT NULL DEFAULT '{}',
  tokens_in   integer NOT NULL DEFAULT 0,
  tokens_out  integer NOT NULL DEFAULT 0,
  outcome     text NOT NULL DEFAULT 'ok' CHECK (outcome IN ('ok', 'error', 'limit')),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assistant_log_tenant ON assistant_log (tenant_id, created_at DESC);
CREATE TABLE IF NOT EXISTS assistant_action (      -- action préparée, exécutée seulement après confirmation de la même personne
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (char_length(kind) <= 40),
  payload     jsonb NOT NULL,
  summary     text NOT NULL CHECK (char_length(summary) <= 500),
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'cancelled', 'failed')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  decided_at  timestamptz
);

DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['exchange', 'message_template', 'marketing_choice', 'campaign', 'campaign_recipient', 'calendar_link', 'calendar_feed',
                           'assistant_log', 'assistant_action'] LOOP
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

-- ---------------------------------------------------------------- 5. Double vérification à la connexion
CREATE TABLE IF NOT EXISTS user_totp (
  user_id      uuid PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
  secret_enc   text NOT NULL,                      -- chiffré avec la clé du serveur
  enabled_at   timestamptz,                        -- NULL : en cours de mise en place
  last_step    bigint NOT NULL DEFAULT 0,          -- un code ne sert qu'une fois
  recovery     text[] NOT NULL DEFAULT '{}'        -- empreintes des codes de secours restants
);
ALTER TABLE user_totp ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_totp FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_only ON user_totp;
CREATE POLICY own_only ON user_totp TO venio_app USING (user_id = current_app_user()) WITH CHECK (user_id = current_app_user());
GRANT SELECT, INSERT, UPDATE, DELETE ON user_totp TO venio_app;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN EXECUTE format('REVOKE ALL ON user_totp FROM %I', r); END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------- 6. Fonctions du serveur
-- Agendas à relire (toutes les 15 minutes) : ne renvoie que des identifiants.
CREATE OR REPLACE FUNCTION calendar_links_due(p_limit integer DEFAULT 20) RETURNS TABLE (id uuid, tenant_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE calendar_link c SET claimed_at = now() WHERE c.id IN (
    SELECT x.id FROM calendar_link x WHERE x.claimed_at IS NULL OR x.claimed_at < now() - interval '15 minutes' ORDER BY x.claimed_at NULLS FIRST LIMIT p_limit FOR UPDATE SKIP LOCKED)
  RETURNING c.id, c.tenant_id $$;

-- Abonnement : retrouve l'entreprise à partir du jeton secret de l'adresse.
CREATE OR REPLACE FUNCTION calendar_feed_find(p_hash bytea) RETURNS TABLE (tenant_id uuid, resource_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE calendar_feed f SET used_at = now() WHERE f.token_hash = p_hash RETURNING f.tenant_id, f.resource_id $$;

-- Durées de conservation des nouveautés.
CREATE OR REPLACE FUNCTION purge_2030() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE assistant_log SET question = NULL WHERE question IS NOT NULL AND created_at < now() - interval '30 days';
  DELETE FROM assistant_log WHERE created_at < now() - interval '12 months';
  DELETE FROM assistant_action WHERE created_at < now() - interval '30 days';
$$;

REVOKE ALL ON FUNCTION calendar_links_due(integer), calendar_feed_find(bytea), purge_2030() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION calendar_links_due(integer), calendar_feed_find(bytea), purge_2030() TO venio_app;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION calendar_links_due(integer), calendar_feed_find(bytea), purge_2030() FROM %I', r);
    END IF;
  END LOOP;
END $$;
