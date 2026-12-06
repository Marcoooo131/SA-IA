-- Annuaire public (recherche par métier et ville) : chaque entreprise choisit d'y apparaître (désactivé par défaut).
ALTER TABLE tenant ADD COLUMN IF NOT EXISTS directory_listed boolean NOT NULL DEFAULT false;
ALTER TABLE tenant ADD COLUMN IF NOT EXISTS city text CHECK (city IS NULL OR length(city) <= 80);
ALTER TABLE tenant ADD COLUMN IF NOT EXISTS postal_code text CHECK (postal_code IS NULL OR postal_code ~ '^[0-9A-Za-z -]{3,10}$');
CREATE INDEX IF NOT EXISTS tenant_directory_idx ON tenant (vertical) WHERE directory_listed;

-- Comparaison sans accents ni majuscules (« Évry » = « evry »), sans dépendre de l'extension unaccent.
CREATE OR REPLACE FUNCTION directory_norm(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT lower(translate(coalesce(t, ''), 'ÀÁÂÄÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝàáâäãåçéèêëíìîïñóòôöõúùûüýÿ-''',
                                          'AAAAAACEEEEIIIINOOOOOUUUUYaaaaaaceeeeiiiinooooouuuuyy  ')) $$;

-- Lecture de l'annuaire à travers toutes les entreprises : uniquement les informations publiques des entreprises
-- inscrites, actives et hors démonstration. Le filtre d'abonnement (réservations ouvertes) est appliqué par l'API.
CREATE OR REPLACE FUNCTION directory_search(p_vertical text, p_place text, p_limit integer, p_offset integer)
RETURNS TABLE (id uuid, slug text, name text, vertical text, city text, postal_code text, tagline text,
               has_logo boolean, has_cover boolean, services integer, min_price_cents integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT t.id, t.slug::text, t.name, t.vertical, t.city, t.postal_code, t.public_profile->>'tagline',
         coalesce(t.branding->>'logo_url', '') <> '', coalesce(t.branding->>'cover_url', '') <> '',
         (SELECT count(*)::int FROM service s WHERE s.tenant_id = t.id AND s.is_active),
         CASE WHEN coalesce((t.branding->>'show_prices')::boolean, true)
              THEN (SELECT min(s.price_cents) FROM service s WHERE s.tenant_id = t.id AND s.is_active) END
  FROM tenant t
  WHERE t.directory_listed AND t.status = 'active' AND NOT t.is_demo
    AND (p_vertical IS NULL OR t.vertical = p_vertical)
    AND (p_place IS NULL OR p_place = ''
         OR directory_norm(t.city) LIKE directory_norm(p_place) || '%'
         OR replace(coalesce(t.postal_code, ''), ' ', '') LIKE replace(p_place, ' ', '') || '%')
  ORDER BY (coalesce(t.branding->>'logo_url', '') <> '') DESC, t.created_at
  LIMIT least(greatest(p_limit, 1), 50) OFFSET greatest(p_offset, 0) $$;

-- Villes présentes dans l'annuaire (pages par ville, plan du site).
CREATE OR REPLACE FUNCTION directory_places(p_vertical text)
RETURNS TABLE (vertical text, city text, n integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT t.vertical, min(t.city), count(*)::int FROM tenant t
  WHERE t.directory_listed AND t.status = 'active' AND NOT t.is_demo AND coalesce(t.city, '') <> ''
    AND (p_vertical IS NULL OR t.vertical = p_vertical)
  GROUP BY t.vertical, directory_norm(t.city) ORDER BY count(*) DESC LIMIT 500 $$;

REVOKE ALL ON FUNCTION directory_search(text, text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION directory_places(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION directory_search(text, text, integer, integer) TO venio_app;
GRANT EXECUTE ON FUNCTION directory_places(text) TO venio_app;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION directory_search(text, text, integer, integer) FROM %I', r);
      EXECUTE format('REVOKE ALL ON FUNCTION directory_places(text) FROM %I', r);
      EXECUTE format('REVOKE ALL ON FUNCTION directory_norm(text) FROM %I', r);
    END IF;
  END LOOP;
END $$;
