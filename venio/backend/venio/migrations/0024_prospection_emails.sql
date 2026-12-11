-- Emails de prospection : date d'envoi de la présentation et du message de suivi après visite (jamais deux fois),
-- et désinscription publique en un clic (lien signé dans chaque email).
ALTER TABLE prospect ADD COLUMN IF NOT EXISTS emailed_at timestamptz;
ALTER TABLE prospect ADD COLUMN IF NOT EXISTS followup_sent_at timestamptz;

-- Le visiteur qui se désinscrit n'est pas membre de l'équipe : fonction dédiée, limitée à ce seul changement.
CREATE OR REPLACE FUNCTION prospect_unsubscribe(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE prospect SET status = 'opposition', phone = NULL, email = NULL, website = NULL, notes = NULL, manager = NULL,
         lat = NULL, lng = NULL, next_action_at = NULL, assigned_to = NULL, updated_at = now()
   WHERE id = p_id;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION prospect_unsubscribe(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION prospect_unsubscribe(uuid) TO venio_app;
