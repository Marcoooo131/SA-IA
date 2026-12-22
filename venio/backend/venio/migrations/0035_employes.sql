-- Employés : fiche RH, congés et absences (demande puis validation), heures supplémentaires,
-- et choix de l'employé par le client au moment de réserver.
-- Ajouts seulement : l'application continue de fonctionner tant que ce script n'est pas passé.

CREATE TABLE IF NOT EXISTS employee_profile (
  resource_id          uuid PRIMARY KEY REFERENCES resource(id) ON DELETE CASCADE,
  tenant_id            uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  phone                text CHECK (char_length(phone) <= 30),
  contract_type        text CHECK (contract_type IN ('cdi', 'cdd', 'apprentissage', 'stage', 'interim', 'independant', 'gerant', 'autre')),
  start_date           date,
  end_date             date,
  weekly_minutes       integer CHECK (weekly_minutes BETWEEN 0 AND 6000),
  leave_allowance      numeric(5,1) CHECK (leave_allowance BETWEEN 0 AND 100),   -- vide : 5 semaines d'après les horaires
  leave_adjust         numeric(5,1) NOT NULL DEFAULT 0 CHECK (leave_adjust BETWEEN -100 AND 100),
  leave_adjust_period  date,
  note                 text CHECK (char_length(note) <= 2000),
  agenda_scope         text NOT NULL DEFAULT 'own' CHECK (agenda_scope IN ('own', 'team')),
  public_visible       boolean NOT NULL DEFAULT true,
  public_name          text CHECK (char_length(public_name) <= 60),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS absence (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  resource_id    uuid NOT NULL REFERENCES resource(id) ON DELETE CASCADE,
  type           text NOT NULL CHECK (type IN ('cp', 'rtt', 'recup', 'unpaid', 'sick', 'family', 'training', 'other')),
  start_date     date NOT NULL,
  end_date       date NOT NULL,
  start_noon     boolean NOT NULL DEFAULT false,   -- commence à la mi-journée
  end_noon       boolean NOT NULL DEFAULT false,   -- se termine à la mi-journée
  days           numeric(5,1) NOT NULL CHECK (days >= 0),
  minutes        integer NOT NULL DEFAULT 0 CHECK (minutes >= 0),
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'refused', 'cancelled')),
  note           text CHECK (char_length(note) <= 500),
  answer         text CHECK (char_length(answer) <= 500),
  time_off_id    uuid REFERENCES time_off(id) ON DELETE SET NULL,
  requested_by   uuid REFERENCES app_user(id) ON DELETE SET NULL,
  decided_by     uuid REFERENCES app_user(id) ON DELETE SET NULL,
  decided_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date),
  CHECK (NOT (start_date = end_date AND start_noon AND end_noon))
);
CREATE INDEX IF NOT EXISTS absence_period ON absence (tenant_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS absence_resource ON absence (resource_id, start_date);
CREATE INDEX IF NOT EXISTS absence_time_off ON absence (time_off_id) WHERE time_off_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS work_entry (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  resource_id    uuid NOT NULL REFERENCES resource(id) ON DELETE CASCADE,
  day            date NOT NULL,
  kind           text NOT NULL CHECK (kind IN ('overtime', 'recovered', 'paid')),
  minutes        integer NOT NULL CHECK (minutes BETWEEN 1 AND 30000),
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'refused')),
  note           text CHECK (char_length(note) <= 300),
  created_by     uuid REFERENCES app_user(id) ON DELETE SET NULL,
  decided_by     uuid REFERENCES app_user(id) ON DELETE SET NULL,
  decided_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS work_entry_resource ON work_entry (resource_id, day);
CREATE INDEX IF NOT EXISTS work_entry_tenant ON work_entry (tenant_id, day);

-- Le client a choisi cette personne : elle est gardée s'il déplace son rendez-vous.
ALTER TABLE booking ADD COLUMN IF NOT EXISTS staff_requested boolean NOT NULL DEFAULT false;

-- Le responsable confie le rendez-vous à quelqu'un d'autre : ce n'est plus la personne demandée par le client.
CREATE OR REPLACE FUNCTION booking_staff_changed() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.resource_id IS DISTINCT FROM OLD.resource_id THEN NEW.staff_requested := false; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS booking_staff_changed ON booking;
CREATE TRIGGER booking_staff_changed BEFORE UPDATE OF resource_id ON booking FOR EACH ROW EXECUTE FUNCTION booking_staff_changed();

DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['employee_profile', 'absence', 'work_entry'] LOOP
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

-- Conservation : 5 ans pour les absences et le suivi du temps de travail (repère de la CNIL).
CREATE OR REPLACE FUNCTION purge_hr() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE a integer; b integer;
BEGIN
  DELETE FROM absence WHERE end_date < current_date - interval '5 years';
  GET DIAGNOSTICS a = ROW_COUNT;
  DELETE FROM work_entry WHERE day < current_date - interval '5 years';
  GET DIAGNOSTICS b = ROW_COUNT;
  RETURN a + b;
END $$;
REVOKE ALL ON FUNCTION purge_hr() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION purge_hr() TO venio_app;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION purge_hr() FROM %I', r);
    END IF;
  END LOOP;
END $$;
