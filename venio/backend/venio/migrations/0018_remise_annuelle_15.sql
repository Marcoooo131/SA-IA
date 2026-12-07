-- Abonnement annuel (engagement 12 mois) : remise de 15 % sur 12 mensualités de 39 € HT, soit 397,80 € HT par an.
-- Le prix Stripe correspondant est recréé automatiquement par l'API (la clé venio_unique_year est transférée).
UPDATE plan SET yearly_cents = 39780 WHERE code = 'unique';
