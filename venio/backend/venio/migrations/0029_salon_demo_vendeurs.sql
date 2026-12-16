-- Salon de démonstration des vendeurs : un vrai espace (vrai numéro Veanio, vrais SMS) au nom fictif,
-- que les vendeurs font appeler par les prospects. Les données des prospects y sont effacées après 24 h.
ALTER TABLE tenant ADD COLUMN IF NOT EXISTS sales_demo boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS tenant_one_sales_demo ON tenant ((true)) WHERE sales_demo;

-- SMS de démonstration envoyés par les vendeurs (traçabilité et limites anti-abus).
CREATE TABLE IF NOT EXISTS sales_demo_sms (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reseller_id    uuid REFERENCES reseller(id) ON DELETE SET NULL,
  to_number      text NOT NULL,
  business_name  text NOT NULL CHECK (char_length(business_name) BETWEEN 2 AND 60),
  notification_id uuid,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sales_demo_sms_seller ON sales_demo_sms (reseller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sales_demo_sms_number ON sales_demo_sms (to_number, created_at DESC);
ALTER TABLE sales_demo_sms ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_demo_sms FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_app ON sales_demo_sms;
CREATE POLICY platform_app ON sales_demo_sms TO venio_app
  USING (reseller_row_visible(NULL, reseller_id)) WITH CHECK (reseller_row_visible(NULL, reseller_id));
GRANT SELECT, INSERT, DELETE ON sales_demo_sms TO venio_app;

-- Accès réservé à l'équipe ou à un vendeur actif.
CREATE OR REPLACE FUNCTION sales_demo_allowed() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT crm_staff_role() IS NOT NULL
      OR EXISTS (SELECT 1 FROM reseller r WHERE r.user_id = current_app_user() AND r.active) $$;
REVOKE ALL ON FUNCTION sales_demo_allowed() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sales_demo_allowed() TO venio_app;

-- Le salon de démonstration et son numéro Veanio.
CREATE OR REPLACE FUNCTION sales_demo_info()
RETURNS TABLE (tenant_id uuid, slug text, name text, provider_number text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT sales_demo_allowed() THEN
    RAISE EXCEPTION 'accès refusé' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT t.id, t.slug::text, t.name::text,
         (SELECT l.provider_number FROM telephony_line l WHERE l.tenant_id = t.id AND l.status = 'active'
            AND l.provider_number IS NOT NULL ORDER BY l.created_at LIMIT 1)
    FROM tenant t WHERE t.sales_demo;
END $$;
REVOKE ALL ON FUNCTION sales_demo_info() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sales_demo_info() TO venio_app;

-- Dernières réservations du salon de démonstration (prénom, prestation, créneau ; téléphone masqué).
CREATE OR REPLACE FUNCTION sales_demo_recent(p_minutes integer)
RETURNS TABLE (id uuid, first_name text, service text, starts_at timestamptz, created_at timestamptz, phone_end text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT sales_demo_allowed() THEN
    RAISE EXCEPTION 'accès refusé' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT b.id, c.first_name::text, s.name::text, b.starts_at, b.created_at, right(regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g'), 2)
    FROM booking b
    JOIN tenant t ON t.id = b.tenant_id AND t.sales_demo
    LEFT JOIN service s ON s.id = b.service_id
    LEFT JOIN case_file cf ON cf.id = b.case_file_id
    LEFT JOIN contact c ON c.id = cf.contact_id
   WHERE b.created_at > now() - make_interval(mins => LEAST(GREATEST(p_minutes, 1), 1440))
   ORDER BY b.created_at DESC LIMIT 20;
END $$;
REVOKE ALL ON FUNCTION sales_demo_recent(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sales_demo_recent(integer) TO venio_app;

-- Effacement des données des prospects passées par le salon de démonstration (après 24 h).
CREATE OR REPLACE FUNCTION sales_demo_purge() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE t uuid; n integer := 0; k integer;
BEGIN
  SELECT id INTO t FROM tenant WHERE sales_demo;
  IF t IS NULL THEN RETURN 0; END IF;
  DELETE FROM booking WHERE tenant_id = t AND created_at < now() - interval '24 hours';
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  DELETE FROM contact WHERE tenant_id = t AND created_at < now() - interval '24 hours';
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  DELETE FROM call WHERE tenant_id = t AND created_at < now() - interval '24 hours';
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  DELETE FROM notification WHERE tenant_id = t AND created_at < now() - interval '24 hours';
  DELETE FROM waitlist_entry WHERE tenant_id = t AND created_at < now() - interval '24 hours';
  DELETE FROM sales_demo_sms WHERE created_at < now() - interval '30 days';
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION sales_demo_purge() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sales_demo_purge() TO venio_app;
