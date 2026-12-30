-- Carnets de séances, suppléments d'une prestation, sommes qu'un client doit encore.
-- Ajouts seulement, aucune donnée supprimée ; le script peut être relancé sans risque.

-- « Nail art, +15 €, +30 min » : proposé avec une prestation, à la réservation et dans l'agenda.
CREATE TABLE IF NOT EXISTS service_extra (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  service_id   uuid NOT NULL REFERENCES service(id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  price_cents  integer NOT NULL DEFAULT 0 CHECK (price_cents BETWEEN 0 AND 5000000),
  minutes      integer NOT NULL DEFAULT 0 CHECK (minutes BETWEEN 0 AND 240),
  position     integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS service_extra_service ON service_extra (service_id, position);

-- Ce qui a été choisi pour un rendez-vous : nom, prix et durée sont recopiés, un changement de tarif n'y touche plus.
CREATE TABLE IF NOT EXISTS booking_extra (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  booking_id   uuid NOT NULL REFERENCES booking(id) ON DELETE CASCADE,
  extra_id     uuid REFERENCES service_extra(id) ON DELETE SET NULL,
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  price_cents  integer NOT NULL DEFAULT 0 CHECK (price_cents BETWEEN 0 AND 5000000),
  minutes      integer NOT NULL DEFAULT 0 CHECK (minutes BETWEEN 0 AND 240),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, extra_id)
);

-- Carnet : un nombre de séances. Ce qui est utilisé se calcule d'après les rendez-vous honorés : rien à tenir à la main.
CREATE TABLE IF NOT EXISTS client_pack (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  client_id    uuid NOT NULL REFERENCES client(id) ON DELETE CASCADE,
  from_client  uuid,                                                          -- fiche d'origine, après une fusion de deux fiches
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  service_id   uuid REFERENCES service(id) ON DELETE SET NULL,                -- vide : toutes les prestations
  total        integer NOT NULL CHECK (total BETWEEN 1 AND 200),
  used_before  integer NOT NULL DEFAULT 0 CHECK (used_before BETWEEN -200 AND 200),   -- séances déjà faites, et corrections à la main
  since        timestamptz NOT NULL DEFAULT now(),                            -- les rendez-vous d'avant ne comptent pas
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS client_pack_client ON client_pack (tenant_id, client_id, since);

-- « Rose me doit 40 € » : un pense-bête, effacé une fois réglé. Veanio n'enregistre aucun paiement reçu : ce n'est pas une caisse.
CREATE TABLE IF NOT EXISTS client_due (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  client_id    uuid NOT NULL REFERENCES client(id) ON DELETE CASCADE,
  from_client  uuid,
  booking_id   uuid REFERENCES booking(id) ON DELETE SET NULL,
  cents        integer CHECK (cents BETWEEN 1 AND 100000000),                 -- vide : la somme n'a pas été dite
  what         text NOT NULL DEFAULT '' CHECK (char_length(what) <= 120),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS client_due_client ON client_due (tenant_id, client_id);

-- Un rendez-vous à plusieurs (déménagement, ménage à deux) : l'agenda des autres personnes est pris par un blocage lié au rendez-vous.
ALTER TABLE time_off ADD COLUMN IF NOT EXISTS booking_id uuid REFERENCES booking(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS time_off_booking ON time_off (booking_id) WHERE booking_id IS NOT NULL;
-- Déplacé ou annulé, d'où que cela vienne (agenda, client, assistant) : l'équipe suit.
CREATE OR REPLACE FUNCTION booking_team_follow() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.status IN ('cancelled', 'expired') THEN
    DELETE FROM time_off WHERE booking_id = NEW.id;
  ELSIF NEW.starts_at <> OLD.starts_at OR NEW.ends_at <> OLD.ends_at THEN
    UPDATE time_off SET time_range = tstzrange(NEW.starts_at, NEW.ends_at) WHERE booking_id = NEW.id;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS booking_team_follow ON booking;
CREATE TRIGGER booking_team_follow AFTER UPDATE OF status, starts_at, ends_at ON booking FOR EACH ROW EXECUTE FUNCTION booking_team_follow();

-- Deux fiches réunies : carnets et sommes dues suivent, et reviennent si la fusion est annulée.
CREATE OR REPLACE FUNCTION client_merge_follow() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE gone uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    gone := (NEW.removed->>'id')::uuid;
    UPDATE client_pack SET client_id = NEW.kept_id, from_client = coalesce(from_client, gone) WHERE client_id = gone;
    UPDATE client_due SET client_id = NEW.kept_id, from_client = coalesce(from_client, gone) WHERE client_id = gone;
    RETURN NEW;
  END IF;
  gone := (OLD.removed->>'id')::uuid;
  IF EXISTS (SELECT 1 FROM client WHERE id = gone) THEN
    UPDATE client_pack SET client_id = gone, from_client = NULL WHERE client_id = OLD.kept_id AND from_client = gone;
    UPDATE client_due SET client_id = gone, from_client = NULL WHERE client_id = OLD.kept_id AND from_client = gone;
  END IF;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS client_merge_follow ON client_merge;
CREATE TRIGGER client_merge_follow AFTER INSERT OR DELETE ON client_merge FOR EACH ROW EXECUTE FUNCTION client_merge_follow();

DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['service_extra', 'booking_extra', 'client_pack', 'client_due'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I TO venio_app USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO venio_app', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN EXECUTE format('REVOKE ALL ON %I FROM %I', t, r); END IF;
    END LOOP;
  END LOOP;
  REVOKE ALL ON FUNCTION client_merge_follow() FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION client_merge_follow() TO venio_app;
  REVOKE ALL ON FUNCTION booking_team_follow() FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION booking_team_follow() TO venio_app;
END $$;
