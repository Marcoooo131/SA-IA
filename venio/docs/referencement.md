# Référencement de veanio.fr

## Où se règle quoi
- **Ce qu'est Veanio** (définition, faits, prix, comptes officiels) : `web/src/content/veanio.ts`. Une seule source pour l'accueil, `/a-propos`, `/llms.txt` et les données structurées.
- **Données structurées** : `web/src/lib/schema.ts`. Une organisation, un site, un logiciel, reliés par `@id`. Jamais de note ni d'avis sur Veanio tant qu'il n'y en a pas de réels.
- **Pages métiers et usages** : `web/src/content/metiers.ts` (`usage` = page d'usage, rattachée à Fonctionnalités) + un fichier de route de 8 lignes dans `web/src/app/(site)/<adresse>/`.
- **Guides** : `web/src/content/guides.ts`. `pages` et `related` créent les liens dans les deux sens.
- **Plan du site** : `web/src/app/sitemap.ts`. Avancer `CONTENT_UPDATED` (ou `updated` d'un guide) seulement quand le texte change vraiment.
- **Images** : déposer le JPEG dans `public/captures` ou `public/guide`, puis `npm run images`.

## Règles
1. Un sujet = une page. Avant d'en créer une, vérifier qu'aucune ne vise déjà la même recherche.
2. Titre : 65 caractères au plus, « · Veanio » compris. Description : 70 à 160. Un seul h1.
3. Uniquement des fonctions en service et des faits vérifiables. Les comparatifs sont datés et relus à chaque changement d'offre.
4. Annuaire : une page sans professionnel est en `noindex` et absente du plan du site. Elle devient visible toute seule au premier inscrit.
5. Pas de lien acheté, pas de faux avis, pas de pages « métier + ville » vides.

`e2e/test_seo.py` vérifie ces points à chaque modification.

## Après une mise en ligne
- Bing (Copilot, recherche de ChatGPT) est prévenu tout seul : `.github/workflows/veanio-indexnow.yml`.
- Google : le plan du site déclaré dans Search Console suffit. Pour une page importante, Inspection de l'URL → Demander une indexation.
