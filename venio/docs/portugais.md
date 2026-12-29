# Veanio en portugais (Portugal)

Une seule application, deux langues. Le visiteur choisit FR ou PT en haut du site ; le professionnel inscrit depuis
`/pt/criar-conta` reçoit une page de réservation, des mails et des SMS en portugais, à l'heure de Lisbonne.

## Ce qui est en portugais

- Le site (`/pt`, `/pt/precos`…), l'inscription, la connexion et le mot de passe.
- La page de réservation (`/pt/r/<entreprise>`), le lien du SMS (`/pt/c/<code>`), déplacer ou annuler, liste d'attente, avis.
- Les mails et SMS envoyés aux clients et au professionnel, les modèles de prestations et de questions des métiers.
- Numéros portugais (9 chiffres, +351), 13 jours fériés nationaux, fuseau `Europe/Lisbon`.

## Ce qui ne l'est pas encore

- **L'espace professionnel (`/app`) et l'application Android** : à traduire avant de vendre au Portugal.
- L'assistant vocal, les guides, l'annuaire, l'espace vendeur, les vidéos : non proposés sur le site portugais.
- Les textes légaux : en français, et annoncés comme tels. À faire relire (CGV, TVA) avant la première vente.
- Les jours fériés municipaux (ex. 13 juin à Lisbonne, 24 juin à Porto) : à ajouter à la main dans les horaires.

## SMS

Au Portugal, seul le téléphone Android du professionnel envoie les SMS (application Veanio, son forfait). Aucun SMS payé
par Veanio ne part vers un compte portugais : `notifications._deliver_sms`, `telephony/service.py`. Ouvrir Twilio ou Brevo
au Portugal demandera un tarif, un expéditeur accepté là-bas et la levée de ces deux verrous.

## Comment c'est fait

- Langue et pays de l'entreprise : `tenant.settings.language` (`fr`/`pt`) et `country` (`FR`/`PT`), sans migration.
- API : `venio/langues.py`, textes des métiers dans `venio/flows/templates_pt.py`.
- Site : `web/scripts/langues.mjs` relit le code français à chaque construction et écrit la version portugaise dans
  `src/_pt` et `src/app/pt` (générés, hors Git). Les traductions sont dans `web/src/langues/pt/`.

### Modifier un texte du site

1. Modifier la page française comme d'habitude.
2. `npm run langues -- --liste` affiche les textes sans traduction.
3. Les ajouter dans `src/langues/pt/textes/*.json` (`{0}`, `{1}` pour les parties variables).

La vérification du code (`npm run typecheck`, lancée à chaque proposition de modification) échoue s'il en manque un. Un
fichier `nom.pt.tsx` placé à côté de `nom.tsx` le remplace entièrement dans la version portugaise.

### Tests

- `backend/tests/test_portugais.py` : numéros, fériés, SMS, mails, messages d'erreur, aucun SMS payant.
- `e2e/test_portugais.py` : chaque page sans mot français, inscription, réservation, déplacement, annulation.
- `e2e/captures_pt.py` : refait les captures d'écran du site portugais.
