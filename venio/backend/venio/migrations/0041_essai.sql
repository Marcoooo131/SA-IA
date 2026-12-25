-- Essai gratuit : e-mails de conseil et de fin d'essai, suivi des étapes après l'inscription, numéro à appeler pour voir le vrai SMS.

-- Un e-mail de chaque sorte au plus par entreprise ; 'stop' : l'entreprise ne veut plus des conseils.
CREATE TABLE IF NOT EXISTS trial_mail (
  tenant_id  uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('j1', 'j3', 'j7', 'j12', 'j14', 'stop')),
  at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, kind)
);
ALTER TABLE trial_mail ENABLE ROW LEVEL SECURITY;
ALTER TABLE trial_mail FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON trial_mail;
CREATE POLICY tenant_isolation ON trial_mail TO venio_app USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant());
GRANT SELECT, INSERT, DELETE ON trial_mail TO venio_app;

-- E-mails à envoyer maintenant. Fenêtre de deux jours : après une panne ou une mise en service, aucun message en retard ne part.
-- Jamais aux abonnés, aux espaces de démonstration ni aux espaces suspendus.
CREATE OR REPLACE FUNCTION trial_mail_due(p_now timestamptz)
RETURNS TABLE (tenant_id uuid, kind text, email text, full_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT t.id, k.kind, o.email, o.full_name
  FROM tenant t
  JOIN subscription s ON s.tenant_id = t.id
  JOIN LATERAL (SELECT u.email::text AS email, u.full_name FROM membership m JOIN app_user u ON u.id = m.user_id
                WHERE m.tenant_id = t.id AND m.role = 'owner' ORDER BY m.created_at LIMIT 1) o ON true
  JOIN LATERAL (VALUES
    ('j1',  t.created_at + interval '20 hours'),
    ('j3',  t.created_at + interval '3 days'),
    ('j7',  t.created_at + interval '7 days'),
    ('j12', s.trial_ends_at - interval '2 days'),
    ('j14', s.trial_ends_at)) AS k(kind, due) ON true
  WHERE NOT t.is_demo AND NOT t.sales_demo AND t.status = 'active'
    AND s.status = 'trialing' AND s.stripe_subscription_id IS NULL
    AND k.due <= p_now AND k.due > p_now - interval '2 days'
    AND (k.kind IN ('j12', 'j14') OR s.trial_ends_at > p_now + interval '2 days')
    AND (k.kind <> 'j12' OR s.trial_ends_at > p_now)
    AND o.email NOT LIKE '%.invalid'
    AND NOT EXISTS (SELECT 1 FROM trial_mail x WHERE x.tenant_id = t.id
                    AND (x.kind = k.kind OR (x.kind = 'stop' AND k.kind IN ('j1', 'j3', 'j7'))))
  ORDER BY k.due LIMIT 100 $$;

-- Combien de comptes créés depuis p_since ont franchi chaque étape. Des totaux seulement, réservés à l'équipe.
CREATE OR REPLACE FUNCTION signup_funnel(p_since timestamptz)
RETURNS TABLE (accounts integer, services integer, hours integer, calls integer, shared integer, booked integer, booked_7d integer, subscribed integer, paid integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM crm_require_staff();
  RETURN QUERY
  WITH a AS (SELECT t.id, t.created_at, coalesce(t.settings->'onboarding_seen', '[]'::jsonb) AS seen FROM tenant t
             WHERE NOT t.is_demo AND NOT t.sales_demo AND t.created_at >= p_since),
       b AS (SELECT a.id, min(k.created_at) - a.created_at AS wait FROM a JOIN booking k ON k.tenant_id = a.id
             WHERE k.intake_session_id IS NOT NULL AND k.status IN ('confirmed', 'completed', 'no_show', 'cancelled') GROUP BY a.id, a.created_at)
  SELECT count(*)::int,
         count(*) FILTER (WHERE a.seen ? 'prestations')::int,
         count(*) FILTER (WHERE a.seen ? 'horaires')::int,
         count(*) FILTER (WHERE EXISTS (SELECT 1 FROM telephony_line l WHERE l.tenant_id = a.id AND l.provider <> 'simulator'))::int,
         count(*) FILTER (WHERE a.seen ? 'partage')::int,
         count(b.id)::int,
         count(*) FILTER (WHERE b.wait <= interval '7 days')::int,
         count(*) FILTER (WHERE EXISTS (SELECT 1 FROM subscription s WHERE s.tenant_id = a.id AND s.stripe_subscription_id IS NOT NULL))::int,
         count(*) FILTER (WHERE EXISTS (SELECT 1 FROM billing_payment p WHERE p.tenant_id = a.id AND p.amount_cents > 0))::int
  FROM a LEFT JOIN b ON b.id = a.id;
END $$;

-- Numéro Veanio du salon de démonstration : le professionnel l'appelle et reçoit le vrai SMS sur son mobile.
CREATE OR REPLACE FUNCTION trial_call_number() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT l.provider_number FROM telephony_line l JOIN tenant t ON t.id = l.tenant_id
  WHERE t.sales_demo AND l.status = 'active' AND l.provider_number IS NOT NULL ORDER BY l.created_at LIMIT 1 $$;

REVOKE ALL ON FUNCTION trial_mail_due(timestamptz), signup_funnel(timestamptz), trial_call_number() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION trial_mail_due(timestamptz), signup_funnel(timestamptz), trial_call_number() TO venio_app;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON trial_mail FROM %I', r);
      EXECUTE format('REVOKE ALL ON FUNCTION trial_mail_due(timestamptz), signup_funnel(timestamptz), trial_call_number() FROM %I', r);
    END IF;
  END LOOP;
END $$;
