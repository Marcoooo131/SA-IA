-- Mails de prospection : modèle utilisé pour chaque mail, et modèle choisi pour les suivants.
-- Ajouts seulement ; le script peut être relancé sans risque.
ALTER TABLE prospect_message ADD COLUMN IF NOT EXISTS template text NOT NULL DEFAULT 'direct' CHECK (template IN ('direct', 'presentation'));
ALTER TABLE prospect_mailbox ADD COLUMN IF NOT EXISTS template text NOT NULL DEFAULT 'direct' CHECK (template IN ('direct', 'presentation'));
