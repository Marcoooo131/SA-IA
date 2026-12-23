-- Pilotage de Veanio (back-office) : budget, marketing, développement, réunions, réseaux sociaux.
-- Tables de plateforme réservées à l'équipe : la politique RLS revérifie l'appartenance à l'équipe (crm_staff_role).
-- Ajouts seulement ; le script peut être relancé sans risque.

CREATE TABLE IF NOT EXISTS pilot_expense (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label         text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
  category      text NOT NULL CHECK (category IN ('marketing', 'developpement', 'outils', 'envois', 'deplacements', 'administratif', 'autre')),
  channel       text CHECK (char_length(channel) <= 30),        -- dépense marketing : canal, pour le coût par inscription
  amount_cents  integer NOT NULL CHECK (amount_cents BETWEEN 1 AND 100000000),
  recurrence    text NOT NULL DEFAULT 'once' CHECK (recurrence IN ('once', 'monthly', 'yearly')),
  spent_on      date NOT NULL,                                  -- date de la dépense, ou de la première échéance
  ends_on       date,                                           -- dernière échéance d'une dépense régulière
  note          text CHECK (char_length(note) <= 500),
  created_by    uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on IS NULL OR ends_on >= spent_on)
);
CREATE INDEX IF NOT EXISTS pilot_expense_date ON pilot_expense (spent_on DESC);

CREATE TABLE IF NOT EXISTS pilot_setting (       -- budgets mensuels, objectifs, taux de cotisations
  key         text PRIMARY KEY CHECK (key IN ('budgets', 'goals', 'charges')),
  value       jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pilot_content (       -- calendrier marketing
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title       text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  channel     text NOT NULL CHECK (char_length(channel) <= 30),
  status      text NOT NULL DEFAULT 'idee' CHECK (status IN ('idee', 'a_faire', 'programme', 'publie')),
  planned_on  date,
  published_at timestamptz,
  url         text CHECK (char_length(url) <= 500),
  notes       text CHECK (char_length(notes) <= 4000),
  assignee_id uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_by  uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pilot_content_date ON pilot_content (planned_on);

CREATE TABLE IF NOT EXISTS pilot_task (          -- développement du produit et actions décidées en réunion
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area        text NOT NULL CHECK (area IN ('dev', 'action')),
  title       text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  details     text CHECK (char_length(details) <= 4000),
  kind        text NOT NULL DEFAULT 'amelioration' CHECK (kind IN ('amelioration', 'nouveaute', 'bug')),
  status      text NOT NULL DEFAULT 'todo' CHECK (status IN ('idea', 'todo', 'doing', 'done')),
  impact      smallint NOT NULL DEFAULT 2 CHECK (impact BETWEEN 1 AND 3),
  effort      smallint NOT NULL DEFAULT 2 CHECK (effort BETWEEN 1 AND 3),
  assignee_id uuid REFERENCES app_user(id) ON DELETE SET NULL,
  due_on      date,
  ticket_id   uuid,                              -- demande client à l'origine de la carte
  done_at     timestamptz,
  created_by  uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pilot_task_area ON pilot_task (area, status);

CREATE TABLE IF NOT EXISTS pilot_meeting (       -- une réunion par semaine (lundi de la semaine analysée)
  week        date PRIMARY KEY CHECK (extract(isodow FROM week) = 1),
  notes       text CHECK (char_length(notes) <= 8000),
  held_at     timestamptz,
  updated_by  uuid REFERENCES app_user(id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS social_account (      -- comptes de Veanio ; jetons chiffrés par l'application
  network            text PRIMARY KEY CHECK (network IN ('instagram', 'tiktok')),
  external_id        text CHECK (char_length(external_id) <= 100),
  username           text CHECK (char_length(username) <= 100),
  access_enc         text NOT NULL,
  refresh_enc        text,
  expires_at         timestamptz NOT NULL,
  refreshed_at       timestamptz NOT NULL DEFAULT now(),
  connected_by       uuid REFERENCES app_user(id) ON DELETE SET NULL,
  connected_at       timestamptz NOT NULL DEFAULT now(),
  synced_at          timestamptz,
  claimed_at         timestamptz,
  error              text CHECK (char_length(error) <= 300)
);

CREATE TABLE IF NOT EXISTS social_day (          -- un relevé par réseau et par jour
  network     text NOT NULL CHECK (network IN ('instagram', 'tiktok')),
  day         date NOT NULL,
  followers   integer CHECK (followers >= 0),
  views       bigint CHECK (views >= 0),
  reach       bigint CHECK (reach >= 0),
  likes       bigint CHECK (likes >= 0),
  comments    bigint CHECK (comments >= 0),
  shares      bigint CHECK (shares >= 0),
  source      text NOT NULL DEFAULT 'api' CHECK (source IN ('api', 'manual')),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (network, day)
);

CREATE TABLE IF NOT EXISTS social_post (
  network      text NOT NULL CHECK (network IN ('instagram', 'tiktok')),
  external_id  text NOT NULL CHECK (char_length(external_id) <= 100),
  posted_at    timestamptz NOT NULL,
  kind         text CHECK (char_length(kind) <= 30),
  caption      text CHECK (char_length(caption) <= 500),
  url          text CHECK (char_length(url) <= 500),
  views        bigint, reach bigint, likes bigint, comments bigint, shares bigint, saves bigint,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (network, external_id)
);
CREATE INDEX IF NOT EXISTS social_post_date ON social_post (posted_at DESC);

DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['pilot_expense', 'pilot_setting', 'pilot_content', 'pilot_task', 'pilot_meeting',
                           'social_account', 'social_day', 'social_post'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS staff_only ON %I', t);
    EXECUTE format('CREATE POLICY staff_only ON %I TO venio_app USING (crm_staff_role() IS NOT NULL) WITH CHECK (crm_staff_role() IS NOT NULL)', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO venio_app', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- Activité de toute la plateforme entre deux instants (hors espaces de démonstration).
CREATE OR REPLACE FUNCTION crm_period(p_from timestamptz, p_to timestamptz)
RETURNS TABLE (revenue_cents bigint, payments integer, bookings integer, sms integer, emails integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM crm_require_staff();
  RETURN QUERY SELECT
    (SELECT coalesce(sum(x.amount_cents), 0)::bigint FROM billing_payment x JOIN tenant t ON t.id = x.tenant_id AND NOT t.is_demo
      WHERE x.paid_at >= p_from AND x.paid_at < p_to),
    (SELECT count(*)::int FROM billing_payment x JOIN tenant t ON t.id = x.tenant_id AND NOT t.is_demo WHERE x.paid_at >= p_from AND x.paid_at < p_to),
    (SELECT count(*)::int FROM booking x JOIN tenant t ON t.id = x.tenant_id AND NOT t.is_demo
      WHERE x.status IN ('confirmed', 'completed', 'no_show') AND x.created_at >= p_from AND x.created_at < p_to),
    (SELECT count(*)::int FROM notification x JOIN tenant t ON t.id = x.tenant_id AND NOT t.is_demo
      WHERE x.channel = 'sms' AND x.status = 'sent' AND x.sent_at >= p_from AND x.sent_at < p_to),
    (SELECT count(*)::int FROM notification x JOIN tenant t ON t.id = x.tenant_id AND NOT t.is_demo
      WHERE x.channel = 'email' AND x.status = 'sent' AND x.sent_at >= p_from AND x.sent_at < p_to);
END $$;

-- Réponse à « Comment avez-vous connu Veanio ? », par compte.
CREATE OR REPLACE FUNCTION crm_signup_sources() RETURNS TABLE (tenant_id uuid, source text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM crm_require_staff();
  RETURN QUERY SELECT t.id, t.settings->>'signup_source' FROM tenant t WHERE NOT t.is_demo;
END $$;

-- Membres actifs de l'équipe : qui peut être chargé d'une action, à qui envoyer la synthèse.
CREATE OR REPLACE FUNCTION crm_team() RETURNS TABLE (user_id uuid, full_name text, email text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM crm_require_staff();
  RETURN QUERY SELECT u.id, u.full_name, u.email::text FROM staff_member s JOIN app_user u ON u.id = s.user_id WHERE s.active ORDER BY u.full_name;
END $$;

-- Relevé automatique : réserve les comptes sociaux à relire (toutes les 6 h) et indique au nom de quel membre
-- de l'équipe le faire. Ne renvoie ni jeton ni statistique.
CREATE OR REPLACE FUNCTION social_sync_due() RETURNS TABLE (network text, actor uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH due AS (
    UPDATE social_account a SET claimed_at = now()
    WHERE a.claimed_at IS NULL OR a.claimed_at < now() - interval '6 hours' RETURNING a.network)
  SELECT d.network, m.user_id FROM due d
  CROSS JOIN LATERAL (SELECT s.user_id FROM staff_member s WHERE s.active AND s.role IN ('owner', 'admin') ORDER BY (s.role = 'owner') DESC LIMIT 1) m
$$;

REVOKE ALL ON FUNCTION crm_period(timestamptz, timestamptz), crm_signup_sources(), crm_team(), social_sync_due() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION crm_period(timestamptz, timestamptz), crm_signup_sources(), crm_team(), social_sync_due() TO venio_app;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION crm_period(timestamptz, timestamptz), crm_signup_sources(), crm_team(), social_sync_due() FROM %I', r);
    END IF;
  END LOOP;
END $$;
