-- Suppression d'un vendeur désactivé : ses clients sont détachés, l'historique des commissions est conservé
-- (nom du vendeur recopié), son compte de connexion est supprimé s'il ne sert à rien d'autre.
ALTER TABLE reseller_commission ADD COLUMN IF NOT EXISTS seller_name text;
ALTER TABLE reseller_commission ALTER COLUMN reseller_id DROP NOT NULL;
ALTER TABLE reseller_commission DROP CONSTRAINT IF EXISTS reseller_commission_reseller_id_fkey;
ALTER TABLE reseller_commission ADD CONSTRAINT reseller_commission_reseller_id_fkey
  FOREIGN KEY (reseller_id) REFERENCES reseller(id) ON DELETE SET NULL;
ALTER TABLE reseller_client DROP CONSTRAINT IF EXISTS reseller_client_reseller_id_fkey;
ALTER TABLE reseller_client ADD CONSTRAINT reseller_client_reseller_id_fkey
  FOREIGN KEY (reseller_id) REFERENCES reseller(id) ON DELETE CASCADE;
GRANT DELETE ON reseller TO venio_app;

-- Le compte de connexion sert-il encore (membre d'une entreprise ou de l'équipe) ? Réservé à l'équipe.
CREATE OR REPLACE FUNCTION app_user_in_use(p_user uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF crm_staff_role() IS NULL THEN
    RAISE EXCEPTION 'accès refusé' USING ERRCODE = '42501';
  END IF;
  RETURN EXISTS (SELECT 1 FROM membership m WHERE m.user_id = p_user)
      OR EXISTS (SELECT 1 FROM staff_member s WHERE s.user_id = p_user);
END $$;
REVOKE ALL ON FUNCTION app_user_in_use(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_user_in_use(uuid) TO venio_app;
