# 13 — Audit de sécurité automatisé (étape 3.9, palier 0) — 24/11/2026

> Audit réalisé avec des outils gratuits reconnus, sur le code de la branche et la base de production. Il ne remplace
> pas un test d'intrusion par un professionnel (prévu au palier 2) : les failles de logique propres à l'application
> ne sont pas toutes détectables automatiquement.

## Résultats

| Contrôle | Outil | Résultat | Suite donnée |
|---|---|---|---|
| Dépendances Python | pip-audit | **14 alertes sur Starlette 0.46.2** (blocage du serveur par un gros envoi de fichier, déni de service via l'en-tête Range, reconstruction d'URL) | **Corrigé** : FastAPI 0.165 / Starlette 1.10 ; 0 vulnérabilité connue ; 117 tests au vert |
| Code Python | bandit | 14 alertes « injection SQL possible » (B608), 2 faibles | **Faux positifs vérifiés un par un** : seuls des noms de colonnes figés dans le code sont insérés ; toutes les valeurs sont des paramètres liés |
| Dépendances web | npm audit | PostCSS (embarqué par Next.js) : 1 élevée, 1 modérée | **Risque accepté** : PostCSS ne traite qu'au moment de la construction les feuilles de style du site, jamais un contenu fourni par un utilisateur. Correctif = Next.js 16 (changement majeur) → planifié |
| Base Supabase | conseiller de sécurité | Extensions dans le schéma public (citext, btree_gist, pg_net) ; journal des migrations sans politique | Vérifié : **aucun droit** des rôles anonymes sur les tables, aucune fonction privilégiée appelable par eux ; **droit d'exécution de pg_net retiré** aux rôles anonymes (migration 0010) ; extensions laissées en place (les déplacer casserait le type des emails) |
| Cloisonnement des entreprises | test automatique `test_rls_coverage.py` (nouveau) | 4 tables sans RLS | Toutes documentées depuis leur création comme tables techniques **sans donnée personnelle** ; inscrites comme exceptions nommées. Le test échouera si une future table est oubliée |
| Sauvegardes | test `test_backup.py` | — | Schéma `backup` inaccessible à l'application, vérifié |

## Mesures déjà en place (rappel)

Mots de passe Argon2 · jetons de session et de réinitialisation stockés hachés · cookie HttpOnly, Secure, SameSite ·
limites de débit (connexion, inscription, mot de passe oublié, démo) · RLS forcée par entreprise avec rôle applicatif
sans contournement · en-têtes de sécurité (nosniff, DENY, no-store sur l'API) · photos ré-encodées sans métadonnées ·
webhooks signés et idempotents · journal des consultations de dossiers, ouvertures de fichiers, exports, suppressions.

## Nouvel audit du 23/12/2026 (Messages, Assistant, Campagnes, Établissements, agendas, fichiers clients)

| Contrôle | Résultat | Suite donnée |
|---|---|---|
| Accès à chaque route de l'API (`tests/test_access_matrix.py`, nouveau) | Toutes les routes essayées sans session, avec un salarié, avec l'accueil et depuis un compte étranger au back-office. **Aucune route ouverte par erreur** | Le test est rejoué à chaque modification : une nouvelle route publique ou ouverte à l'accueil doit être déclarée volontairement |
| Images piégées | **Corrigé.** Une petite image de très grandes dimensions, déposée par un visiteur, pouvait remplir la mémoire du serveur. Les photos de page étaient déjà protégées, pas les pièces jointes ni les logos | Dimensions vérifiées avant décompression (50 millions de points), et seuls JPEG, PNG et WebP sont lus |
| Dépendances Python (`pip-audit`) | 1 alerte : Pillow 13.0.0, CVE-2026-137940, sans correctif publié à ce jour | **Non concerné** : la fonction visée (ImageMath) n'est pas utilisée, et le format TIFF nécessaire à l'attaque est désormais refusé |
| Code Python (`bandit`) | 65 alertes B608 (SQL assemblé), 2 B324 (SHA-1) | B608 : noms de colonnes et conditions figés dans le code, valeurs toujours en paramètres liés. B324 : empreintes de cache et format imposé par Apple Wallet, aucun usage de sécurité |
| Dépendances du site (`npm audit`) | PostCSS embarqué par Next.js (1 élevée, 1 modérée) | Inchangé, risque accepté : construction du site seulement |
| Dépendances de l'application | 8 alertes (css-what, domutils, minimatch) | Outils d'analyse, sur nos propres fichiers : aucun contenu d'utilisateur. À reprendre avec la prochaine version d'Expo |
| Cloisonnement des nouvelles données | Horaires exceptionnels, fichiers, historique de l'assistant, accueil personnel : une autre entreprise reçoit 404 ou une liste vide | Tests dans `test_points.py` et `test_lots.py` |
| Assistant | Aucune action sans confirmation ; chaque action est revérifiée au moment de confirmer ; historique visible par son auteur seulement | Tests, et parcours dans un vrai navigateur |
| Parcours complets | Inscription, réservation, report, annulation, appel manqué, connexion, accès salarié, assistant, ouverture exceptionnelle, démonstration, liens du site | `venio/e2e`, rejoués dans Chromium à chaque modification (GitHub Actions, gratuit) |

Choix connus : l'accueil peut bloquer une période de l'agenda (besoin quotidien) ; les compteurs anti-abus restent en
mémoire tant qu'il n'y a qu'un seul serveur. Cet audit reste interne : il ne vaut pas un test par un prestataire.

## À refaire

À chaque ajout de dépendance et au moins une fois par mois : `pip-audit`, `npm audit --omit=dev`, conseiller de
sécurité Supabase. Test d'intrusion par un professionnel au palier 2 (≈ 30 à 50 clients).
