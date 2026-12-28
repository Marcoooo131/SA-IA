-- Prospection sur LinkedIn : qui contacter, où on en est avec chacun, ce qui lui a été écrit.
-- Veanio ne se connecte jamais à LinkedIn : il prépare le texte, une personne de l'équipe l'envoie depuis son compte et note l'étape ici.
-- RGPD (prospection B2B, intérêt légitime) : dirigeants publiés dans la base SIRENE, ou profils ajoutés à la main par l'équipe.
-- Une opposition efface le nom, le lien et les messages, et vaut aussi pour les mails de la même entreprise.
CREATE TABLE IF NOT EXISTS linkedin_contact (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  siret           text UNIQUE CHECK (siret ~ '^[0-9]{14}$'),
  url             text CHECK (url ~ '^https://www\.linkedin\.com/in/[^/[:space:]]+$' AND char_length(url) <= 300),
  url_hash        text UNIQUE CHECK (url_hash ~ '^[0-9a-f]{64}$'),   -- reste après une opposition, pour ne plus écrire à cette personne
  full_name       text NOT NULL CHECK (char_length(full_name) <= 120),
  company         text CHECK (char_length(company) <= 200),
  trade           text NOT NULL CHECK (char_length(trade) <= 40),
  city            text CHECK (char_length(city) <= 100),
  postal_code     text CHECK (char_length(postal_code) <= 10),
  step            text NOT NULL DEFAULT 'a_inviter'
                  CHECK (step IN ('a_inviter', 'invite', 'a_ecrire', 'ecrit', 'repondu', 'ecarte', 'opposition')),
  outcome         text CHECK (outcome IN ('interesse', 'plus_tard', 'non')),
  message         text CHECK (char_length(message) <= 3000),
  memo            text CHECK (char_length(memo) <= 2000),
  owner           uuid REFERENCES app_user(id) ON DELETE SET NULL,   -- la relation LinkedIn est celle de cette personne
  invited_at      timestamptz,
  accepted_at     timestamptz,
  written_at      timestamptz,
  followed_up_at  timestamptz,
  replied_at      timestamptz,
  created_by      uuid REFERENCES app_user(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS linkedin_contact_step ON linkedin_contact (step, created_at);
CREATE INDEX IF NOT EXISTS linkedin_contact_owner ON linkedin_contact (owner, invited_at);

ALTER TABLE linkedin_contact ENABLE ROW LEVEL SECURITY;
ALTER TABLE linkedin_contact FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_only ON linkedin_contact;
CREATE POLICY staff_only ON linkedin_contact TO venio_app USING (crm_staff_role() IS NOT NULL) WITH CHECK (crm_staff_role() IS NOT NULL);
GRANT SELECT, INSERT, UPDATE, DELETE ON linkedin_contact TO venio_app;

-- L'entreprise s'oppose par mail (STOP, lien ou bouton de l'équipe) : la fiche LinkedIn est effacée aussi.
CREATE OR REPLACE FUNCTION linkedin_on_prospect_stop() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE linkedin_contact SET step = 'opposition', full_name = '', company = NULL, url = NULL, message = NULL, memo = NULL, outcome = NULL,
         owner = NULL, updated_at = now()
   WHERE siret = NEW.siret AND step <> 'opposition';
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS linkedin_prospect_stop ON prospect;
CREATE TRIGGER linkedin_prospect_stop AFTER UPDATE OF status ON prospect FOR EACH ROW
  WHEN (NEW.status = 'opposition' AND OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION linkedin_on_prospect_stop();
REVOKE ALL ON FUNCTION linkedin_on_prospect_stop() FROM PUBLIC;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON linkedin_contact FROM %I', r);
      EXECUTE format('REVOKE ALL ON FUNCTION linkedin_on_prospect_stop() FROM %I', r);
    END IF;
  END LOOP;
END $$;
