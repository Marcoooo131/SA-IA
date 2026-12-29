-- Coût de l'IA : un compteur par jour et par modèle, pour l'équipe. Aucune entreprise, aucune personne, aucune question : seulement des nombres.
-- Le journal de l'assistant (assistant_log) appartient à chaque entreprise et s'efface : espaces de démonstration après deux heures, lignes après douze mois.
-- La dépense, elle, a bien eu lieu : elle est comptée ici au moment où elle est écrite. Ajouts seulement ; le script peut être relancé sans risque.

CREATE TABLE IF NOT EXISTS ai_spend (
  day              date NOT NULL,                                          -- jour de Paris
  model            text NOT NULL CHECK (char_length(model) BETWEEN 1 AND 80),   -- « claude:claude-haiku-5-5 »
  questions        integer NOT NULL DEFAULT 0,                             -- demandes abouties
  failed           integer NOT NULL DEFAULT 0,                             -- demandes sans réponse
  refused          integer NOT NULL DEFAULT 0,                             -- dont refusées par le fournisseur
  unpriced         integer NOT NULL DEFAULT 0,                             -- tarif inconnu : coût non compté
  tokens_in        bigint NOT NULL DEFAULT 0,
  tokens_out       bigint NOT NULL DEFAULT 0,
  cost_usd         numeric(14,6) NOT NULL DEFAULT 0,
  last_ok_at       timestamptz,
  last_refused_at  timestamptz,
  last_refusal     text,                                                   -- pourquoi : voir assistant_log.refusal
  PRIMARY KEY (day, model)
);

-- Lecture réservée à l'équipe ; personne n'écrit directement, seul le déclencheur ci-dessous compte.
ALTER TABLE ai_spend ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_spend FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_only ON ai_spend;
CREATE POLICY staff_only ON ai_spend FOR SELECT TO venio_app USING (crm_staff_role() IS NOT NULL);
REVOKE ALL ON ai_spend FROM venio_app;
GRANT SELECT ON ai_spend TO venio_app;

-- Un refus du fournisseur se distingue d'une panne : crédit épuisé, clé sans espace de travail, clé refusée, modèle inconnu, demande mal formée.
ALTER TABLE assistant_log ADD COLUMN IF NOT EXISTS refusal text CHECK (refusal IN ('credit', 'espace', 'cle', 'modele', 'demande'));

-- Le solde relevé chez le fournisseur se range avec les réglages du pilotage.
ALTER TABLE pilot_setting DROP CONSTRAINT IF EXISTS pilot_setting_key_check;
ALTER TABLE pilot_setting ADD CONSTRAINT pilot_setting_key_check CHECK (key IN ('budgets', 'goals', 'charges', 'ia_credit'));

CREATE OR REPLACE FUNCTION ai_spend_count() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO ai_spend AS s (day, model, questions, failed, refused, unpriced, tokens_in, tokens_out, cost_usd, last_ok_at, last_refused_at, last_refusal)
  VALUES ((NEW.created_at AT TIME ZONE 'Europe/Paris')::date, NEW.model, (NEW.outcome = 'ok')::int, (NEW.outcome <> 'ok')::int, (NEW.refusal IS NOT NULL)::int,
          (NEW.cost_usd IS NULL AND NEW.tokens_in + NEW.tokens_out > 0)::int, NEW.tokens_in, NEW.tokens_out, coalesce(NEW.cost_usd, 0),
          CASE WHEN NEW.outcome = 'ok' THEN NEW.created_at END, CASE WHEN NEW.refusal IS NOT NULL THEN NEW.created_at END, NEW.refusal)
  ON CONFLICT (day, model) DO UPDATE SET
    questions = s.questions + excluded.questions, failed = s.failed + excluded.failed, refused = s.refused + excluded.refused, unpriced = s.unpriced + excluded.unpriced,
    tokens_in = s.tokens_in + excluded.tokens_in, tokens_out = s.tokens_out + excluded.tokens_out, cost_usd = s.cost_usd + excluded.cost_usd,
    last_ok_at = greatest(s.last_ok_at, excluded.last_ok_at), last_refused_at = greatest(s.last_refused_at, excluded.last_refused_at),
    last_refusal = coalesce(excluded.last_refusal, s.last_refusal);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS ai_spend_count ON assistant_log;
-- Seulement une question posée dans l'application (l'entreprise courante est alors connue) : une sauvegarde restaurée remet le journal ET le compteur,
-- rien ne doit être compté une seconde fois.
CREATE TRIGGER ai_spend_count AFTER INSERT ON assistant_log FOR EACH ROW
  WHEN (NEW.ai AND NEW.model IS NOT NULL AND NEW.tenant_id::text = current_setting('app.tenant_id', true)) EXECUTE FUNCTION ai_spend_count();

-- Ce qui a été dépensé avant ce script, une seule fois.
INSERT INTO ai_spend (day, model, questions, failed, unpriced, tokens_in, tokens_out, cost_usd, last_ok_at)
SELECT (created_at AT TIME ZONE 'Europe/Paris')::date, model, count(*) FILTER (WHERE outcome = 'ok'), count(*) FILTER (WHERE outcome <> 'ok'),
       count(*) FILTER (WHERE cost_usd IS NULL AND tokens_in + tokens_out > 0), sum(tokens_in), sum(tokens_out), coalesce(sum(cost_usd), 0), max(created_at) FILTER (WHERE outcome = 'ok')
  FROM assistant_log WHERE ai AND model IS NOT NULL GROUP BY 1, 2
ON CONFLICT (day, model) DO NOTHING;

REVOKE ALL ON FUNCTION ai_spend_count() FROM PUBLIC;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ai_spend FROM %I', r);
      EXECUTE format('REVOKE ALL ON FUNCTION ai_spend_count() FROM %I', r);
    END IF;
  END LOOP;
END $$;
