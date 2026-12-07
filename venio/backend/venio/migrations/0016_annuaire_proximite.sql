-- Annuaire : recherche par nom de boutique, proximité par code postal (même département, du plus proche au plus
-- éloigné numériquement) et exclusion d'une entreprise (lien « trouver une alternative » depuis sa propre page).
CREATE OR REPLACE FUNCTION directory_find(p_vertical text, p_place text, p_query text, p_exclude text,
                                          p_limit integer, p_offset integer)
RETURNS TABLE (id uuid, slug text, name text, vertical text, city text, postal_code text, tagline text,
               has_logo boolean, has_cover boolean, services integer, min_price_cents integer,
               timezone text, holidays_country text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH q AS (
    SELECT nullif(trim(coalesce(p_place, '')), '') AS place,
           nullif(directory_norm(trim(coalesce(p_query, ''))), '') AS query,
           replace(coalesce(p_place, ''), ' ', '') ~ '^[0-9]{5}$' AS is_cp,
           replace(coalesce(p_place, ''), ' ', '') AS cp
  ), dep AS (
    SELECT q.*, CASE WHEN q.is_cp THEN left(q.cp, CASE WHEN q.cp LIKE '97%' OR q.cp LIKE '98%' THEN 3 ELSE 2 END) END AS dept FROM q
  )
  SELECT t.id, t.slug::text, t.name, t.vertical, t.city, t.postal_code, t.public_profile->>'tagline',
         coalesce(t.branding->>'logo_url', '') <> '', coalesce(t.branding->>'cover_url', '') <> '',
         (SELECT count(*)::int FROM service s WHERE s.tenant_id = t.id AND s.is_active),
         CASE WHEN coalesce((t.branding->>'show_prices')::boolean, true)
              THEN (SELECT min(s.price_cents) FROM service s WHERE s.tenant_id = t.id AND s.is_active) END,
         t.timezone, t.holidays_country
  FROM tenant t, dep
  WHERE t.directory_listed AND t.status = 'active' AND NOT t.is_demo
    AND (p_vertical IS NULL OR t.vertical = p_vertical)
    AND (p_exclude IS NULL OR t.slug <> p_exclude)
    AND (dep.query IS NULL OR directory_norm(t.name) LIKE '%' || dep.query || '%' OR t.slug::text LIKE '%' || replace(dep.query, ' ', '-') || '%')
    AND (dep.place IS NULL
         OR (dep.is_cp AND replace(coalesce(t.postal_code, ''), ' ', '') LIKE dep.dept || '%')
         OR (NOT dep.is_cp AND (directory_norm(t.city) LIKE directory_norm(dep.place) || '%'
                                OR replace(coalesce(t.postal_code, ''), ' ', '') LIKE dep.cp || '%')))
  ORDER BY
    CASE WHEN dep.is_cp THEN (replace(coalesce(t.postal_code, ''), ' ', '') <> dep.cp) END,
    CASE WHEN dep.is_cp AND replace(coalesce(t.postal_code, ''), ' ', '') ~ '^[0-9]{5}$'
         THEN abs(replace(t.postal_code, ' ', '')::int - dep.cp::int) END,
    (coalesce(t.branding->>'logo_url', '') <> '') DESC, t.created_at
  LIMIT least(greatest(p_limit, 1), 50) OFFSET greatest(p_offset, 0) $$;

REVOKE ALL ON FUNCTION directory_find(text, text, text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION directory_find(text, text, text, text, integer, integer) TO venio_app;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION directory_find(text, text, text, text, integer, integer) FROM %I', r);
    END IF;
  END LOOP;
END $$;
