-- SMS d'essai envoyé par Brevo après l'inscription : le professionnel reçoit sur son mobile ce que recevra son client.
-- Le numéro n'est jamais gardé, seulement une empreinte, effacée après 30 jours. Limites : par compte, par numéro et par jour.
CREATE TABLE IF NOT EXISTS trial_sms (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid REFERENCES tenant(id) ON DELETE SET NULL,
  number_hash  text,
  at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trial_sms_at ON trial_sms (at DESC);
ALTER TABLE trial_sms ENABLE ROW LEVEL SECURITY;
ALTER TABLE trial_sms FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON trial_sms;
CREATE POLICY tenant_isolation ON trial_sms TO venio_app USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant());
GRANT SELECT, DELETE ON trial_sms TO venio_app;

-- Réserve un envoi avant d'appeler Brevo. Rend 'ok:<id>', ou la limite atteinte : 'compte', 'numero', 'jour'.
CREATE OR REPLACE FUNCTION trial_sms_claim(p_hash text, p_daily integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE t uuid := current_tenant(); n uuid;
BEGIN
  IF t IS NULL THEN RAISE EXCEPTION 'accès refusé' USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('trial_sms', 0));
  UPDATE trial_sms SET number_hash = NULL WHERE number_hash IS NOT NULL AND at < now() - interval '30 days';
  IF (SELECT count(*) FROM trial_sms WHERE tenant_id = t) >= 2 THEN RETURN 'compte'; END IF;
  IF (SELECT count(*) FROM trial_sms WHERE number_hash = p_hash) >= 2 THEN RETURN 'numero'; END IF;
  IF (SELECT count(*) FROM trial_sms WHERE at > now() - interval '24 hours') >= p_daily THEN RETURN 'jour'; END IF;
  INSERT INTO trial_sms (tenant_id, number_hash) VALUES (t, p_hash) RETURNING id INTO n;
  RETURN 'ok:' || n;
END $$;

-- Nombre de comptes créés depuis p_since qui ont reçu leur SMS d'essai (total, réservé à l'équipe).
CREATE OR REPLACE FUNCTION trial_sms_accounts(p_since timestamptz) RETURNS integer
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM crm_require_staff();
  RETURN (SELECT count(DISTINCT s.tenant_id)::int FROM trial_sms s JOIN tenant t ON t.id = s.tenant_id
          WHERE t.created_at >= p_since AND NOT t.is_demo AND NOT t.sales_demo);
END $$;

REVOKE ALL ON FUNCTION trial_sms_claim(text, integer), trial_sms_accounts(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION trial_sms_claim(text, integer), trial_sms_accounts(timestamptz) TO venio_app;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON trial_sms FROM %I', r);
      EXECUTE format('REVOKE ALL ON FUNCTION trial_sms_claim(text, integer), trial_sms_accounts(timestamptz) FROM %I', r);
    END IF;
  END LOOP;
END $$;
