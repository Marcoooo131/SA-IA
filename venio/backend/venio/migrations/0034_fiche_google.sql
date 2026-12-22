-- Bouton « Publier sur ma fiche Google » : autorisation Google de l'entreprise (jeton chiffré par l'application,
-- illisible depuis la base seule) et lien de réservation publié sur sa fiche d'établissement.

CREATE TABLE IF NOT EXISTS google_business_link (
  tenant_id          uuid PRIMARY KEY REFERENCES tenant(id) ON DELETE CASCADE,
  refresh_token_enc  text NOT NULL CHECK (char_length(refresh_token_enc) <= 4000),
  location_name      text CHECK (char_length(location_name) <= 200),
  location_title     text CHECK (char_length(location_title) <= 300),
  link_name          text CHECK (char_length(link_name) <= 300),
  link_uri           text CHECK (char_length(link_uri) <= 500),
  published_at       timestamptz,
  connected_by       uuid REFERENCES app_user(id) ON DELETE SET NULL,
  connected_at       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE google_business_link ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_business_link FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON google_business_link;
CREATE POLICY tenant_isolation ON google_business_link TO venio_app
  USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant());
GRANT SELECT, INSERT, UPDATE, DELETE ON google_business_link TO venio_app;

-- Back-office : ce qu'il faut pour savoir quels clients pourraient être transmis à Google (programme partenaire).
-- Le jeton n'est jamais renvoyé.
CREATE OR REPLACE FUNCTION crm_google_merchants()
RETURNS TABLE (id uuid, slug text, name text, vertical text, city text, postal_code text, address text, phone text,
               services integer, connected boolean, published_at timestamptz, google_bookings integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM crm_require_staff();
  RETURN QUERY
  SELECT t.id, t.slug::text, t.name, t.vertical, t.city, t.postal_code,
         nullif(trim(t.public_profile->>'address'), ''), nullif(trim(t.public_profile->>'phone'), ''),
         (SELECT count(*)::int FROM service s WHERE s.tenant_id = t.id AND s.is_active),
         g.tenant_id IS NOT NULL, g.published_at,
         (SELECT count(*)::int FROM booking b JOIN case_file c ON c.id = b.case_file_id
            WHERE b.tenant_id = t.id AND b.status <> 'cancelled' AND c.source->>'utm_source' = 'google')
  FROM tenant t LEFT JOIN google_business_link g ON g.tenant_id = t.id
  WHERE NOT t.is_demo AND t.status = 'active'
  ORDER BY t.name;
END $$;
REVOKE ALL ON FUNCTION crm_google_merchants() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION crm_google_merchants() TO venio_app;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON google_business_link FROM %I', r);
      EXECUTE format('REVOKE ALL ON FUNCTION crm_google_merchants() FROM %I', r);
    END IF;
  END LOOP;
END $$;
