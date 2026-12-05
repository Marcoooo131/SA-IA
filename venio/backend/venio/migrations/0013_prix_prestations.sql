-- Prix des prestations (coiffeurs, prothésistes ongulaires…) : montant en centimes, éventuellement « à partir de ».
-- Le texte libre price_display reste disponible pour les mentions sans montant (« Gratuit », « Sur devis »).
ALTER TABLE service ADD COLUMN IF NOT EXISTS price_cents integer CHECK (price_cents BETWEEN 0 AND 100000000);
ALTER TABLE service ADD COLUMN IF NOT EXISTS price_from boolean NOT NULL DEFAULT false;
