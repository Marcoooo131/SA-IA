-- Équipe : les salariés reçoivent un accès réduit (rôle « employee ») à leur propre agenda,
-- et les rendez-vous sont attribués à un collaborateur (ressource liée à son compte).
ALTER TABLE membership DROP CONSTRAINT IF EXISTS membership_role_check;
ALTER TABLE membership ADD CONSTRAINT membership_role_check CHECK (role IN ('owner', 'admin', 'member', 'employee'));

ALTER TABLE resource ADD COLUMN IF NOT EXISTS color text CHECK (color ~ '^#[0-9a-fA-F]{6}$');
ALTER TABLE resource ADD COLUMN IF NOT EXISTS job_title text CHECK (char_length(job_title) <= 60);
