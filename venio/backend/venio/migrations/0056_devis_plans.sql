-- Devis et plans : tarifs du professionnel, devis calculés, plans cotés, photos envoyées à Veanio.
-- Ajouts seulement, aucune donnée supprimée ; le script peut être relancé sans risque. (0055 est pris par « carnets et suppléments ».)

CREATE TABLE IF NOT EXISTS quote_item (              -- « Pose de carrelage au sol, 45 € HT le m² »
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  unit         text NOT NULL CHECK (unit IN ('m2', 'ml', 'u', 'h', 'jour', 'forfait')),
  basis        text NOT NULL DEFAULT 'libre' CHECK (basis IN ('sol', 'murs', 'plafond', 'plinthes', 'libre')),   -- ce qu'on mesure dans la pièce
  price_cents  integer NOT NULL CHECK (price_cents BETWEEN 0 AND 100000000),                                     -- hors taxes, par unité
  vat          numeric(4,1) CHECK (vat IN (0, 5.5, 10, 20)),                                                     -- vide : le taux habituel de l'entreprise
  waste_pct    integer NOT NULL DEFAULT 0 CHECK (waste_pct BETWEEN 0 AND 50),                                    -- chutes, ajoutées à la quantité
  archived_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS quote_item_name ON quote_item (tenant_id, lower(name)) WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS quote (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  year           integer NOT NULL,
  seq            integer NOT NULL,
  client_id      uuid REFERENCES client(id) ON DELETE SET NULL,
  client_name    text NOT NULL DEFAULT '' CHECK (char_length(client_name) <= 160),
  client_address text NOT NULL DEFAULT '' CHECK (char_length(client_address) <= 300),
  site_address   text NOT NULL DEFAULT '' CHECK (char_length(site_address) <= 300),
  title          text NOT NULL DEFAULT 'Travaux' CHECK (char_length(title) BETWEEN 1 AND 160),
  rooms          jsonb NOT NULL DEFAULT '[]',
  lines          jsonb NOT NULL DEFAULT '[]',
  discount_pct   numeric(4,1) NOT NULL DEFAULT 0 CHECK (discount_pct BETWEEN 0 AND 100),
  notes          text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  total_ht       bigint NOT NULL DEFAULT 0,
  total_vat      bigint NOT NULL DEFAULT 0,
  total_ttc      bigint NOT NULL DEFAULT 0,
  status         text NOT NULL DEFAULT 'brouillon' CHECK (status IN ('brouillon', 'envoye', 'accepte', 'refuse')),
  valid_until    date,
  token          uuid NOT NULL DEFAULT gen_random_uuid(),   -- lien du client, actif seulement une fois le devis envoyé
  created_by     uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  sent_at        timestamptz,
  decided_at     timestamptz,
  UNIQUE (tenant_id, year, seq)
);
CREATE INDEX IF NOT EXISTS quote_recent ON quote (tenant_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS quote_token ON quote (token);

CREATE TABLE IF NOT EXISTS plan_doc (                -- plan coté : vue de face et plan de dessus, redessinés à partir de « spec »
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  client_id    uuid REFERENCES client(id) ON DELETE CASCADE,
  quote_id     uuid REFERENCES quote(id) ON DELETE SET NULL,
  title        text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  client_name  text NOT NULL DEFAULT '' CHECK (char_length(client_name) <= 160),
  spec         jsonb NOT NULL,
  created_by   uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plan_doc_recent ON plan_doc (tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS site_photo (              -- photo envoyée dans la conversation ; gardée si un plan s'en sert, sinon effacée après 7 jours
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  user_id      uuid REFERENCES app_user(id) ON DELETE SET NULL,
  plan_id      uuid REFERENCES plan_doc(id) ON DELETE SET NULL,
  storage_key  text NOT NULL,
  mime_type    text NOT NULL,
  size_bytes   integer NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS site_photo_plan ON site_photo (plan_id);
CREATE INDEX IF NOT EXISTS site_photo_loose ON site_photo (created_at) WHERE plan_id IS NULL;

DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['quote_item', 'quote', 'plan_doc', 'site_photo'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I TO venio_app USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO venio_app', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- Le lien reçu par le client ne connaît que son jeton : il rend l'entreprise et le devis, seulement s'il a été envoyé.
CREATE OR REPLACE FUNCTION quote_by_token(p_token uuid) RETURNS TABLE (tenant_id uuid, id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT q.tenant_id, q.id FROM quote q JOIN tenant t ON t.id = q.tenant_id WHERE q.token = p_token AND q.sent_at IS NOT NULL AND t.status = 'active'
$$;

-- Droit à l'effacement : la fiche emporte ses brouillons et ses devis refusés. Un devis envoyé ou accepté reste, comme pièce de l'entreprise, sans lien vers la fiche.
CREATE OR REPLACE FUNCTION quote_forget_client() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  DELETE FROM quote WHERE tenant_id = OLD.tenant_id AND client_id = OLD.id AND status IN ('brouillon', 'refuse');
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS quote_forget_client ON client;
CREATE TRIGGER quote_forget_client BEFORE DELETE ON client FOR EACH ROW EXECUTE FUNCTION quote_forget_client();

-- Photos sans plan : 7 jours. Rend les fichiers à retirer du stockage.
CREATE OR REPLACE FUNCTION purge_photos() RETURNS SETOF text
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  DELETE FROM site_photo WHERE plan_id IS NULL AND created_at < now() - interval '7 days' RETURNING storage_key
$$;

DO $$
DECLARE f text; r text;
BEGIN
  FOREACH f IN ARRAY ARRAY['quote_by_token(uuid)', 'quote_forget_client()', 'purge_photos()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO venio_app', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;
END $$;
