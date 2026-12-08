-- Back-office interne (CRM Veanio) : suivi des comptes clients, consommation, accès, chiffre d'affaires, résiliations.
--
-- Principe de sécurité : le rôle applicatif reste sans BYPASSRLS. Les écrans d'un compte précis lisent ses données
-- en se plaçant dans le contexte de cette entreprise (RLS normale), après vérification par l'API que l'utilisateur
-- est membre actif de l'équipe Veanio. Seules les vues transverses (liste des comptes, agrégats mensuels) passent par
-- des fonctions SECURITY DEFINER, qui revérifient elles-mêmes l'appartenance à l'équipe (défense en profondeur).

-- ---------------------------------------------------------------- Équipe Veanio (accès au back-office)
-- Table plateforme (niveau du compte utilisateur, comme app_user) : pas de tenant_id.
CREATE TABLE staff_member (
  user_id    uuid PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('owner', 'admin', 'support', 'viewer')),
  active     boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE staff_member ENABLE ROW LEVEL SECURITY;
CREATE POLICY platform_app ON staff_member TO venio_app USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON staff_member TO venio_app;

-- Journal des actions de l'équipe (qui a consulté / modifié quel compte). Table plateforme : la colonne
-- target_tenant_id désigne le compte concerné, sans en contenir les données.
CREATE TABLE staff_audit (
  id               bigserial PRIMARY KEY,
  actor_user_id    uuid REFERENCES app_user(id) ON DELETE SET NULL,
  action           text NOT NULL,
  target_tenant_id uuid REFERENCES tenant(id) ON DELETE SET NULL,
  data             jsonb NOT NULL DEFAULT '{}',
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX staff_audit_target ON staff_audit (target_tenant_id, created_at DESC);
ALTER TABLE staff_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY platform_app ON staff_audit TO venio_app USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON staff_audit TO venio_app;
GRANT USAGE ON SEQUENCE staff_audit_id_seq TO venio_app;

-- ---------------------------------------------------------------- Fiche CRM d'un compte (cloisonnée par entreprise)
CREATE TABLE crm_account (
  tenant_id      uuid PRIMARY KEY REFERENCES tenant(id) ON DELETE CASCADE,
  stage          text NOT NULL DEFAULT 'auto'
                 CHECK (stage IN ('auto', 'onboarding', 'actif', 'a_risque', 'vip', 'perdu')),
  owner_user_id  uuid REFERENCES app_user(id) ON DELETE SET NULL,   -- chargé de compte (membre de l'équipe)
  tags           text[] NOT NULL DEFAULT '{}',
  phone          text CHECK (phone IS NULL OR length(phone) <= 30),
  next_action    text CHECK (next_action IS NULL OR length(next_action) <= 200),
  next_action_at date,
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE crm_note (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  author_id  uuid REFERENCES app_user(id) ON DELETE SET NULL,
  kind       text NOT NULL DEFAULT 'note' CHECK (kind IN ('note', 'appel', 'email', 'rdv', 'resiliation', 'geste', 'acces')),
  body       text NOT NULL CHECK (length(body) BETWEEN 1 AND 5000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crm_note_tenant ON crm_note (tenant_id, created_at DESC);

-- Paiements encaissés (factures Stripe payées, packs de SMS) : base du chiffre d'affaires réel.
CREATE TABLE billing_payment (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('subscription', 'sms_pack')),
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  currency    text NOT NULL DEFAULT 'eur',
  stripe_ref  text UNIQUE,                    -- in_… ou cs_… : un paiement n'est compté qu'une fois
  paid_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX billing_payment_tenant ON billing_payment (tenant_id, paid_at);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['crm_account', 'crm_note', 'billing_payment'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO venio_app', t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------- Cycle de vie de l'abonnement
-- started_at : première mise en service payante ; canceled_at / cancel_reason : résiliation (Stripe ou saisie CRM).
ALTER TABLE subscription ADD COLUMN started_at timestamptz;
ALTER TABLE subscription ADD COLUMN canceled_at timestamptz;
ALTER TABLE subscription ADD COLUMN cancel_reason text;
ALTER TABLE subscription ADD COLUMN cancel_comment text CHECK (cancel_comment IS NULL OR length(cancel_comment) <= 1000);
UPDATE subscription SET started_at = COALESCE(trial_ends_at, updated_at) WHERE status IN ('active', 'past_due', 'unpaid');
UPDATE subscription SET canceled_at = updated_at WHERE status = 'canceled';

-- ---------------------------------------------------------------- Lecture transverse (équipe uniquement)
CREATE OR REPLACE FUNCTION crm_staff_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT role FROM staff_member WHERE user_id = current_app_user() AND active $$;

CREATE OR REPLACE FUNCTION crm_require_staff() RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF crm_staff_role() IS NULL THEN
    RAISE EXCEPTION 'réservé à l''équipe Veanio' USING ERRCODE = '42501';
  END IF;
END $$;

-- Une ligne par compte (hors espaces de démonstration) : identité, offre, cycle de vie, usage récent, fiche CRM.
CREATE OR REPLACE FUNCTION crm_accounts()
RETURNS TABLE (
  id uuid, slug text, name text, vertical text, city text, status text, created_at timestamptz,
  owner_name text, owner_email text, last_login_at timestamptz, members integer,
  plan_code text, plan_name text, monthly_cents integer, yearly_cents integer, billing_interval text,
  sub_status text, trial_ends_at timestamptz, current_period_end timestamptz, cancel_at_period_end boolean,
  past_due_since timestamptz, started_at timestamptz, canceled_at timestamptz, cancel_reason text,
  bookings_30d integer, bookings_prev_30d integer, bookings_total integer,
  sms_month integer, sms_credits_month integer, emails_month integer, sms_credits_extra integer,
  revenue_cents bigint, last_activity_at timestamptz,
  crm_stage text, crm_owner_id uuid, crm_owner_name text, crm_tags text[], next_action text, next_action_at date
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM crm_require_staff();
  RETURN QUERY
  SELECT t.id, t.slug::text, t.name, t.vertical, t.city, t.status, t.created_at,
         o.full_name, o.email::text, lu.last_login,
         (SELECT count(*)::int FROM membership m WHERE m.tenant_id = t.id),
         p.code, p.name, p.monthly_cents, p.yearly_cents, s.billing_interval,
         s.status, s.trial_ends_at, s.current_period_end, coalesce(s.cancel_at_period_end, false),
         s.past_due_since, s.started_at, s.canceled_at, s.cancel_reason,
         (SELECT count(*)::int FROM booking b WHERE b.tenant_id = t.id AND b.status IN ('confirmed','completed','no_show')
            AND b.created_at >= now() - interval '30 days'),
         (SELECT count(*)::int FROM booking b WHERE b.tenant_id = t.id AND b.status IN ('confirmed','completed','no_show')
            AND b.created_at >= now() - interval '60 days' AND b.created_at < now() - interval '30 days'),
         (SELECT count(*)::int FROM booking b WHERE b.tenant_id = t.id AND b.status IN ('confirmed','completed','no_show')),
         (SELECT count(*)::int FROM notification n WHERE n.tenant_id = t.id AND n.channel = 'sms' AND n.status = 'sent'
            AND n.sent_at >= date_trunc('month', now())),
         coalesce((SELECT u.value::int FROM usage_counter u WHERE u.tenant_id = t.id AND u.key = 'sms_credits'
            AND u.period = date_trunc('month', now())::date), 0),
         (SELECT count(*)::int FROM notification n WHERE n.tenant_id = t.id AND n.channel = 'email' AND n.status IN ('sent','logged')
            AND coalesce(n.sent_at, n.scheduled_for) >= date_trunc('month', now())),
         coalesce((SELECT u.value::int FROM usage_counter u WHERE u.tenant_id = t.id AND u.key = 'sms_credits_extra'
            AND u.period = DATE '2000-01-01'), 0),
         coalesce((SELECT sum(bp.amount_cents) FROM billing_payment bp WHERE bp.tenant_id = t.id), 0)::bigint,
         greatest(lu.last_login, (SELECT max(b.created_at) FROM booking b WHERE b.tenant_id = t.id)),
         coalesce(c.stage, 'auto'), c.owner_user_id, cu.full_name, coalesce(c.tags, '{}'), c.next_action, c.next_action_at
  FROM tenant t
  LEFT JOIN subscription s ON s.tenant_id = t.id
  LEFT JOIN plan p ON p.id = s.plan_id
  LEFT JOIN crm_account c ON c.tenant_id = t.id
  LEFT JOIN app_user cu ON cu.id = c.owner_user_id
  LEFT JOIN LATERAL (SELECT u.full_name, u.email FROM membership m JOIN app_user u ON u.id = m.user_id
                     WHERE m.tenant_id = t.id ORDER BY (m.role = 'owner') DESC, m.created_at LIMIT 1) o ON true
  LEFT JOIN LATERAL (SELECT max(u.last_login_at) AS last_login FROM membership m JOIN app_user u ON u.id = m.user_id
                     WHERE m.tenant_id = t.id) lu ON true
  WHERE NOT t.is_demo
  ORDER BY t.created_at DESC;
END $$;

-- Usage et encaissements par mois et par compte depuis p_from (graphiques du tableau de bord et des fiches).
CREATE OR REPLACE FUNCTION crm_monthly(p_from date)
RETURNS TABLE (month date, tenant_id uuid, bookings integer, sms integer, sms_credits integer, emails integer,
               revenue_cents bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM crm_require_staff();
  RETURN QUERY
  WITH months AS (
    SELECT generate_series(date_trunc('month', p_from), date_trunc('month', now()), interval '1 month')::date AS m),
  b AS (SELECT date_trunc('month', x.created_at)::date AS m, x.tenant_id AS t, count(*)::int AS n FROM booking x
        WHERE x.status IN ('confirmed','completed','no_show') AND x.created_at >= p_from GROUP BY 1, 2),
  sm AS (SELECT date_trunc('month', x.sent_at)::date AS m, x.tenant_id AS t, count(*)::int AS n FROM notification x
         WHERE x.channel = 'sms' AND x.status = 'sent' AND x.sent_at >= p_from GROUP BY 1, 2),
  sc AS (SELECT x.period AS m, x.tenant_id AS t, x.value::int AS n FROM usage_counter x
         WHERE x.key = 'sms_credits' AND x.period >= date_trunc('month', p_from)::date),
  em AS (SELECT date_trunc('month', coalesce(x.sent_at, x.scheduled_for))::date AS m, x.tenant_id AS t, count(*)::int AS n
         FROM notification x WHERE x.channel = 'email' AND x.status IN ('sent','logged')
           AND coalesce(x.sent_at, x.scheduled_for) >= p_from GROUP BY 1, 2),
  rv AS (SELECT date_trunc('month', x.paid_at)::date AS m, x.tenant_id AS t, sum(x.amount_cents)::bigint AS n
         FROM billing_payment x WHERE x.paid_at >= p_from GROUP BY 1, 2),
  keys AS (SELECT m, t FROM b UNION SELECT m, t FROM sm UNION SELECT m, t FROM sc UNION SELECT m, t FROM em
           UNION SELECT m, t FROM rv)
  SELECT k.m, k.t, coalesce(b.n, 0), coalesce(sm.n, 0), coalesce(sc.n, 0), coalesce(em.n, 0), coalesce(rv.n, 0)::bigint
  FROM keys k
  JOIN months ON months.m = k.m
  JOIN tenant tt ON tt.id = k.t AND NOT tt.is_demo
  LEFT JOIN b ON b.m = k.m AND b.t = k.t
  LEFT JOIN sm ON sm.m = k.m AND sm.t = k.t
  LEFT JOIN sc ON sc.m = k.m AND sc.t = k.t
  LEFT JOIN em ON em.m = k.m AND em.t = k.t
  LEFT JOIN rv ON rv.m = k.m AND rv.t = k.t
  ORDER BY k.m, k.t;
END $$;

REVOKE ALL ON FUNCTION crm_staff_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION crm_require_staff() FROM PUBLIC;
REVOKE ALL ON FUNCTION crm_accounts() FROM PUBLIC;
REVOKE ALL ON FUNCTION crm_monthly(date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION crm_staff_role() TO venio_app;
GRANT EXECUTE ON FUNCTION crm_require_staff() TO venio_app;
GRANT EXECUTE ON FUNCTION crm_accounts() TO venio_app;
GRANT EXECUTE ON FUNCTION crm_monthly(date) TO venio_app;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON staff_member, staff_audit, crm_account, crm_note, billing_payment FROM %I', r);
      EXECUTE format('REVOKE ALL ON FUNCTION crm_staff_role(), crm_require_staff(), crm_accounts(), crm_monthly(date) FROM %I', r);
    END IF;
  END LOOP;
END $$;
