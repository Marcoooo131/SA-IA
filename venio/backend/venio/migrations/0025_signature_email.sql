-- Signature des emails de prospection, propre à chaque membre de l'équipe (nom affiché, fonction, téléphone).
ALTER TABLE staff_member ADD COLUMN IF NOT EXISTS signature_name text CHECK (char_length(signature_name) <= 80);
ALTER TABLE staff_member ADD COLUMN IF NOT EXISTS signature_title text CHECK (char_length(signature_title) <= 80);
ALTER TABLE staff_member ADD COLUMN IF NOT EXISTS signature_phone text CHECK (char_length(signature_phone) <= 30);
