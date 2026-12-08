-- Ligne « téléphone de l'entreprise » : l'application MacroDroid (Android) signale chaque appel manqué à Veanio,
-- qui applique les règles et renvoie le texte du SMS ; le téléphone l'envoie lui-même avec le forfait de
-- l'entreprise (aucun crédit SMS consommé). Voir l'aide en ligne (/aide#macrodroid).
ALTER TABLE telephony_line DROP CONSTRAINT IF EXISTS telephony_line_mode_check;
ALTER TABLE telephony_line ADD CONSTRAINT telephony_line_mode_check
  CHECK (mode IN ('forward_no_answer', 'hosted', 'pbx', 'simulator', 'phone'));
