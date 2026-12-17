-- Démos personnalisées : à partir du site (ou de la page de réservation) d'un pro démarché, une page de démonstration
-- à son nom, à ses couleurs et avec ses prestations, réservable dans le salon de démo. Valable 7 jours.
CREATE TABLE IF NOT EXISTS sales_demo_page (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code           text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9]{6,12}$'),
  reseller_id    uuid REFERENCES reseller(id) ON DELETE SET NULL,
  prospect_id    uuid REFERENCES prospect(id) ON DELETE SET NULL,
  source_url     text CHECK (char_length(source_url) <= 500),
  business_name  text NOT NULL CHECK (char_length(business_name) BETWEEN 2 AND 60),
  logo_url       text CHECK (logo_url IS NULL OR (logo_url ~ '^https://' AND char_length(logo_url) <= 500)),
  color          text CHECK (color IS NULL OR color ~ '^#[0-9a-fA-F]{6}$'),
  address        text CHECK (char_length(address) <= 160),
  services       jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at     timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL DEFAULT now() + interval '7 days'
);
CREATE INDEX IF NOT EXISTS sales_demo_page_seller ON sales_demo_page (reseller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sales_demo_page_prospect ON sales_demo_page (prospect_id, created_at DESC);
ALTER TABLE sales_demo_page ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_demo_page FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_app ON sales_demo_page;
-- Lecture publique (page de démo) en contexte système ; écriture par le vendeur propriétaire ou l'équipe.
CREATE POLICY platform_app ON sales_demo_page TO venio_app
  USING (reseller_row_visible(NULL, reseller_id)) WITH CHECK (reseller_row_visible(NULL, reseller_id));
GRANT SELECT, INSERT, DELETE ON sales_demo_page TO venio_app;

-- Les démos personnalisées expirées depuis 30 jours sont supprimées avec la purge du salon de démo.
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
  DELETE FROM sales_demo_page WHERE expires_at < now() - interval '30 days';
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION sales_demo_purge() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sales_demo_purge() TO venio_app;

-- Adresse publique du salon de démo (sa page est publique) : lisible sans contexte d'entreprise.
CREATE OR REPLACE FUNCTION sales_demo_slug() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT slug::text FROM tenant WHERE sales_demo $$;
REVOKE ALL ON FUNCTION sales_demo_slug() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sales_demo_slug() TO venio_app;
