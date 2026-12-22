-- Fidélité : apparence de la carte choisie par le professionnel, protection contre les doubles validations,
-- et annulation tracée d'une erreur de caisse (l'historique n'est jamais modifié ni effacé).

ALTER TABLE loyalty_program
  ADD COLUMN IF NOT EXISTS card_title    text CHECK (char_length(card_title) <= 40),
  ADD COLUMN IF NOT EXISTS card_finish   text NOT NULL DEFAULT 'mat' CHECK (card_finish IN ('mat', 'verre', 'metal')),
  ADD COLUMN IF NOT EXISTS card_color    text CHECK (card_color ~ '^#[0-9A-Fa-f]{6}$'),
  ADD COLUMN IF NOT EXISTS card_pattern  text NOT NULL DEFAULT 'fil' CHECK (card_pattern IN ('fil', 'lignes', 'aucun')),
  ADD COLUMN IF NOT EXISTS terms         text CHECK (char_length(terms) <= 300);

ALTER TABLE loyalty_entry
  ADD COLUMN IF NOT EXISTS request_id  text CHECK (char_length(request_id) BETWEEN 8 AND 64),
  ADD COLUMN IF NOT EXISTS created_by  uuid REFERENCES app_user(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cancels     uuid REFERENCES loyalty_entry(id) ON DELETE CASCADE;

-- Une même demande (double toucher, réseau coupé puis nouvel essai) ne compte qu'une fois.
CREATE UNIQUE INDEX IF NOT EXISTS loyalty_entry_request ON loyalty_entry (tenant_id, request_id) WHERE request_id IS NOT NULL;
-- Une opération ne s'annule qu'une fois.
CREATE UNIQUE INDEX IF NOT EXISTS loyalty_entry_cancels ON loyalty_entry (cancels) WHERE cancels IS NOT NULL;
CREATE INDEX IF NOT EXISTS loyalty_entry_created_by ON loyalty_entry (created_by) WHERE created_by IS NOT NULL;
