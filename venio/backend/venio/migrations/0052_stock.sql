-- Stock de l'entreprise : produits, quantité utilisée par prestation, liens fournisseurs et prix, commandes d'achat, alertes.
-- Ajouts seulement, aucune donnée supprimée ; le script peut être relancé sans risque.

CREATE TABLE IF NOT EXISTS stock_item (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  pack_label   text NOT NULL DEFAULT 'pièce' CHECK (char_length(pack_label) BETWEEN 1 AND 30),   -- ce qu'on achète : tube, flacon, boîte
  unit         text NOT NULL DEFAULT 'piece' CHECK (unit IN ('piece', 'utilisation', 'ml', 'g', 'cm')),   -- ce qu'on consomme
  per_pack     numeric(10,2) NOT NULL DEFAULT 1 CHECK (per_pack > 0),        -- un tube = 60 ml, une boîte = 100 pièces
  quantity     numeric(12,2) NOT NULL DEFAULT 0 CHECK (quantity >= 0),       -- toujours dans l'unité consommée
  alert_at     numeric(12,2) CHECK (alert_at >= 0),                          -- vide : pas d'alerte
  target       numeric(12,2) CHECK (target > 0),                             -- quantité souhaitée après une commande
  low_told_at  timestamptz,                                                  -- alerte de stock bas déjà envoyée
  archived_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);

-- Quantité utilisée à chaque rendez-vous. « since » : les rendez-vous passés avant ce réglage ne sont jamais déduits.
CREATE TABLE IF NOT EXISTS stock_use (
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  item_id     uuid NOT NULL,
  service_id  uuid NOT NULL REFERENCES service(id) ON DELETE CASCADE,
  amount      numeric(10,2) NOT NULL CHECK (amount > 0),
  since       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (item_id, service_id),
  FOREIGN KEY (tenant_id, item_id) REFERENCES stock_item (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS stock_use_service ON stock_use (service_id);

CREATE TABLE IF NOT EXISTS stock_supplier (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  email       text CHECK (char_length(email) <= 200),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS stock_supplier_name ON stock_supplier (tenant_id, lower(name));

-- Un même produit peut avoir plusieurs fournisseurs : le moins cher est proposé en premier.
CREATE TABLE IF NOT EXISTS stock_offer (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  item_id      uuid NOT NULL,
  supplier_id  uuid NOT NULL,
  url          text CHECK (char_length(url) <= 1000 AND url ~ '^https?://'),
  packs        integer NOT NULL DEFAULT 1 CHECK (packs BETWEEN 1 AND 1000),  -- vendu à l'unité, ou par lot de 6
  price_cents  integer CHECK (price_cents BETWEEN 1 AND 10000000),           -- prix du lot
  was_cents    integer CHECK (was_cents BETWEEN 1 AND 10000000),             -- prix d'avant le dernier changement
  changed_at   timestamptz,
  source       text NOT NULL DEFAULT 'main' CHECK (source IN ('main', 'site')),   -- noté à la main, ou lu sur le site
  watch        boolean NOT NULL DEFAULT true,                                -- relire le prix chaque jour
  available    boolean,                                                      -- vide : le site ne le dit pas
  checked_at   timestamptz,                                                  -- dernière lecture réussie
  claimed_at   timestamptz,                                                  -- une lecture à la fois
  error        text CHECK (char_length(error) <= 300),
  created_at   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, item_id) REFERENCES stock_item (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, supplier_id) REFERENCES stock_supplier (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS stock_offer_item ON stock_offer (tenant_id, item_id);
CREATE INDEX IF NOT EXISTS stock_offer_due ON stock_offer (claimed_at NULLS FIRST) WHERE watch AND url IS NOT NULL;

-- Commandes d'achat. Veanio ne paie rien : la commande se passe chez le fournisseur, on la note ici, puis on la reçoit.
CREATE TABLE IF NOT EXISTS stock_order (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  supplier_id    uuid REFERENCES stock_supplier(id) ON DELETE SET NULL,
  supplier_name  text NOT NULL CHECK (char_length(supplier_name) <= 80),
  status         text NOT NULL DEFAULT 'commandee' CHECK (status IN ('commandee', 'recue', 'annulee')),
  expected_on    date,
  created_by     uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  closed_at      timestamptz,
  UNIQUE (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS stock_order_list ON stock_order (tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS stock_order_line (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  order_id     uuid NOT NULL,
  item_id      uuid REFERENCES stock_item(id) ON DELETE SET NULL,
  label        text NOT NULL CHECK (char_length(label) <= 160),
  lots         integer NOT NULL CHECK (lots BETWEEN 1 AND 1000),
  units        numeric(12,2) NOT NULL CHECK (units > 0),                     -- contenu d'un lot, dans l'unité consommée
  price_cents  integer CHECK (price_cents BETWEEN 1 AND 10000000),           -- prix d'un lot
  received     integer NOT NULL DEFAULT 0 CHECK (received BETWEEN 0 AND 10000),
  FOREIGN KEY (tenant_id, order_id) REFERENCES stock_order (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS stock_order_line_order ON stock_order_line (tenant_id, order_id);
CREATE INDEX IF NOT EXISTS stock_order_line_item ON stock_order_line (item_id);

-- Journal : d'où vient chaque changement. « delta » est ce qui a vraiment bougé (un stock ne passe pas sous zéro).
CREATE TABLE IF NOT EXISTS stock_move (
  id          bigserial PRIMARY KEY,
  tenant_id   uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  item_id     uuid NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('rendez-vous', 'utilisation', 'reception', 'inventaire')),
  delta       numeric(12,2) NOT NULL,
  after       numeric(12,2) NOT NULL,
  booking_id  uuid REFERENCES booking(id) ON DELETE SET NULL,
  order_id    uuid REFERENCES stock_order(id) ON DELETE SET NULL,
  user_id     uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, item_id) REFERENCES stock_item (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS stock_move_item ON stock_move (tenant_id, item_id, id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS stock_move_booking ON stock_move (item_id, booking_id) WHERE booking_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS stock_move_visit ON stock_move (booking_id) WHERE booking_id IS NOT NULL;

DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['stock_item', 'stock_use', 'stock_supplier', 'stock_offer', 'stock_order', 'stock_order_line', 'stock_move'] LOOP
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
GRANT USAGE ON SEQUENCE stock_move_id_seq TO venio_app;

-- Stock remonté au-dessus du seuil : la prochaine baisse préviendra de nouveau.
CREATE OR REPLACE FUNCTION stock_item_rearm() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.alert_at IS NULL OR NEW.quantity > NEW.alert_at THEN NEW.low_told_at := NULL; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS stock_item_rearm ON stock_item;
CREATE TRIGGER stock_item_rearm BEFORE UPDATE ON stock_item FOR EACH ROW EXECUTE FUNCTION stock_item_rearm();

-- ----------------------------------------------------------------- tâches de fond, toutes entreprises confondues

-- Rendez-vous terminés : ce qu'ils ont consommé sort du stock, une seule fois. Rendez-vous annulé, déplacé ou client absent après coup :
-- la quantité revient, sauf si le produit a été recompté depuis (le comptage fait foi).
CREATE OR REPLACE FUNCTION stock_settle() RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE m record; was numeric; n integer := 0;
BEGIN
  IF NOT pg_try_advisory_xact_lock(520052) THEN RETURN 0; END IF;
  FOR m IN
    SELECT v.id, v.item_id, v.delta FROM stock_move v JOIN booking b ON b.id = v.booking_id
    WHERE v.kind = 'rendez-vous' AND v.created_at > now() - interval '60 days' AND (b.status NOT IN ('confirmed', 'completed') OR b.ends_at > now())
    ORDER BY v.item_id, v.id LIMIT 500
  LOOP
    PERFORM 1 FROM stock_item i WHERE i.id = m.item_id FOR UPDATE;
    IF NOT EXISTS (SELECT 1 FROM stock_move c WHERE c.item_id = m.item_id AND c.kind = 'inventaire' AND c.id > m.id) THEN
      UPDATE stock_item i SET quantity = i.quantity - m.delta WHERE i.id = m.item_id;
      UPDATE stock_move c SET after = c.after - m.delta WHERE c.item_id = m.item_id AND c.id > m.id;
    END IF;
    DELETE FROM stock_move v WHERE v.id = m.id;
    n := n + 1;
  END LOOP;
  FOR m IN
    SELECT u.tenant_id, u.item_id, u.amount, b.id AS booking_id FROM stock_use u
    JOIN booking b ON b.service_id = u.service_id AND b.tenant_id = u.tenant_id
    JOIN stock_item i ON i.id = u.item_id
    WHERE b.status IN ('confirmed', 'completed') AND b.starts_at > now() - interval '8 days' AND b.ends_at <= now() AND b.ends_at > u.since
      AND i.archived_at IS NULL AND NOT EXISTS (SELECT 1 FROM stock_move v WHERE v.item_id = u.item_id AND v.booking_id = b.id)
    ORDER BY u.item_id, b.ends_at LIMIT 500
  LOOP
    SELECT i.quantity INTO was FROM stock_item i WHERE i.id = m.item_id FOR UPDATE;
    UPDATE stock_item i SET quantity = greatest(0, was - m.amount) WHERE i.id = m.item_id;
    INSERT INTO stock_move (tenant_id, item_id, kind, delta, after, booking_id)
    VALUES (m.tenant_id, m.item_id, 'rendez-vous', greatest(0, was - m.amount) - was, greatest(0, was - m.amount), m.booking_id);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- Produits passés sous leur seuil, à signaler une seule fois, en journée. Déjà commandés : on ne dérange pas.
CREATE OR REPLACE FUNCTION stock_low_due() RETURNS TABLE (tenant_id uuid, item_id uuid)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE stock_item i SET low_told_at = now()
  WHERE i.id IN (SELECT x.id FROM stock_item x JOIN tenant t ON t.id = x.tenant_id
    WHERE x.archived_at IS NULL AND x.low_told_at IS NULL AND x.alert_at IS NOT NULL AND x.quantity <= x.alert_at
      AND x.updated_at < now() - interval '10 minutes'                       -- le temps de finir sa saisie
      AND t.status = 'active' AND NOT t.is_demo AND extract(hour FROM now() AT TIME ZONE t.timezone) BETWEEN 8 AND 19
      AND NOT EXISTS (SELECT 1 FROM stock_order_line l JOIN stock_order o ON o.id = l.order_id WHERE l.item_id = x.id AND o.status = 'commandee')
    LIMIT 200 FOR UPDATE OF x SKIP LOCKED)
  RETURNING i.tenant_id, i.id
$$;

-- Prix à relire : chaque lien une fois par jour, en journée ; tous les trois jours quand le site ne se laisse pas lire.
CREATE OR REPLACE FUNCTION stock_offers_due() RETURNS TABLE (tenant_id uuid, offer_id uuid)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE stock_offer o SET claimed_at = now()
  WHERE o.id IN (SELECT x.id FROM stock_offer x JOIN tenant t ON t.id = x.tenant_id JOIN stock_item i ON i.id = x.item_id
    WHERE x.watch AND x.url IS NOT NULL AND i.archived_at IS NULL AND t.status = 'active' AND NOT t.is_demo
      AND (x.claimed_at IS NULL OR x.claimed_at < now() - CASE WHEN x.error IS NULL THEN interval '22 hours' ELSE interval '3 days' END)
      AND extract(hour FROM now() AT TIME ZONE t.timezone) BETWEEN 8 AND 18
    ORDER BY x.claimed_at NULLS FIRST LIMIT 10 FOR UPDATE OF x SKIP LOCKED)
  RETURNING o.tenant_id, o.id
$$;

DO $$
DECLARE f text; r text;
BEGIN
  FOREACH f IN ARRAY ARRAY['stock_settle()', 'stock_low_due()', 'stock_offers_due()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO venio_app', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;
END $$;
