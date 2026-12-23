# Copie de secours gratuite, hors de Supabase

Chaque nuit, GitHub copie la base, la chiffre (AES-256), **essaie de la restaurer** dans une base vide, puis garde la copie 30 jours.
Chaque heure en journée, il vérifie que veanio.fr et la base répondent. En cas d'échec, GitHub envoie un e-mail.

Coût : 0 €. Un dépôt privé dispose de 2 000 minutes gratuites par mois ; il en faut environ 600.
Non inclus : les photos envoyées par les clients (stockage de fichiers Supabase).

## Mise en place (une fois, environ 10 minutes, sur ordinateur)

1. GitHub : créer un dépôt **privé**, par exemple `veanio-secours`.
2. Y déposer `sauvegarde.sh` à la racine, et `sauvegarde.yml` dans le dossier `.github/workflows/`.
3. Supabase : bouton **Connect**, puis **Session pooler**, copier l'adresse et y mettre le mot de passe de la base.
4. Dans le dépôt privé : **Settings → Secrets and variables → Actions → New repository secret**
   - `BASE_URL` : l'adresse copiée à l'étape 3 ;
   - `PHRASE` : une phrase d'au moins 20 caractères. **La noter aussi sur papier** : sans elle, la copie est illisible.
5. Onglet **Actions → Veanio, copie de secours et surveillance → Run workflow**. La tâche « copie » doit finir par « Restauration réussie ».

Ne jamais faire cela dans le dépôt public SA-IA : les copies y seraient téléchargeables par tout le monde.

## Restaurer après un incident

Télécharger la dernière copie (onglet Actions, bas de la page d'une exécution), la décompresser, créer un projet Supabase vide, puis :

```bash
export PHRASE="la phrase notée"
./sauvegarde.sh essayer veanio-2026-12-24.gpg "ADRESSE_DU_NOUVEAU_PROJET"
```

Relancer ensuite `python -m venio.migrate` avec `VENIO_APP_DB_ROLE` pour redonner ses droits à l'application, puis changer
`VENIO_DATABASE_URL` sur Render. Les utilisateurs devront se reconnecter.

## À faire en même temps

Une fois la copie activée, ajouter GitHub (États-Unis) à la liste des sous-traitants de la politique de confidentialité
(`venio/web/src/content/legal.ts`) : la copie est chiffrée, mais elle contient des données de clients.
