-- Prospection commerciale (back-office) : entreprises repérées dans la base publique SIRENE (API Recherche
-- d'entreprises), par code postal et par métier, puis suivies par l'équipe (visite, rappel, intérêt, signature).
--
-- Table de plateforme sans tenant_id, réservée à l'équipe Veanio : la politique RLS revérifie l'appartenance à
-- l'équipe (crm_staff_role), en plus du contrôle fait par l'API.
-- RGPD (prospection B2B, intérêt légitime) : seules des données professionnelles publiques sont importées ; une
-- entreprise qui s'oppose passe en « opposition » (coordonnées effacées, SIRET conservé pour ne plus la recontacter) ;
-- les fiches sans échange depuis 3 ans sont supprimées.
CREATE TABLE IF NOT EXISTS prospect (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  siret          text NOT NULL UNIQUE CHECK (siret ~ '^[0-9]{14}$'),
  siren          text NOT NULL CHECK (siren ~ '^[0-9]{9}$'),
  name           text NOT NULL CHECK (char_length(name) <= 200),
  trade          text NOT NULL CHECK (char_length(trade) <= 40),
  naf            text CHECK (char_length(naf) <= 10),
  address        text CHECK (char_length(address) <= 300),
  postal_code    text CHECK (char_length(postal_code) <= 10),
  city           text CHECK (char_length(city) <= 100),
  lat            double precision,
  lng            double precision,
  manager        text CHECK (char_length(manager) <= 200),
  created_on     date,
  headcount      text CHECK (char_length(headcount) <= 60),
  phone          text CHECK (char_length(phone) <= 30),
  email          text CHECK (char_length(email) <= 200),
  website        text CHECK (char_length(website) <= 300),
  status         text NOT NULL DEFAULT 'a_visiter'
                 CHECK (status IN ('a_visiter', 'visite', 'rappeler', 'interesse', 'signe', 'refus', 'opposition')),
  assigned_to    uuid REFERENCES app_user(id) ON DELETE SET NULL,
  notes          text CHECK (char_length(notes) <= 5000),
  next_action_at date,
  added_by       uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS prospect_postal ON prospect (postal_code, trade);
CREATE INDEX IF NOT EXISTS prospect_status ON prospect (status, updated_at DESC);

ALTER TABLE prospect ENABLE ROW LEVEL SECURITY;
ALTER TABLE prospect FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_only ON prospect;
CREATE POLICY staff_only ON prospect TO venio_app USING (crm_staff_role() IS NOT NULL) WITH CHECK (crm_staff_role() IS NOT NULL);
GRANT SELECT, INSERT, UPDATE, DELETE ON prospect TO venio_app;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON prospect FROM %I', r);
    END IF;
  END LOOP;
END $$;
