# Carte de fidélité

## Audit avant refonte
- En place et conservé : tampons ou cashback, inscription par QR code, validation par le serveur, relance SMS avec accord, Google / Apple Wallet (à configurer), scanner Android.
- Bugs corrigés : numéro à 8 chiffres toujours refusé ; double crédit possible (double toucher, réseau) ; icône d'accueil du client ouvrant l'espace pro ; scanner absent sur iPhone.
- Manquait : recto-verso, personnalisation, aperçu, historique client, annulation tracée, liste des cartes du client.

## Règles
- Le serveur décide seul (`backend/venio/modules/loyalty.py`). Scanner ne crédite rien ; il faut un professionnel connecté.
- `request_id` : une même demande ne compte qu'une fois. Second crédit en moins d'une minute : confirmation (`recent_credit`).
- Annulation pendant 24 h par une opération inverse ; l'historique n'est jamais modifié.
- Le QR code contient un jeton aléatoire permanent (exigé par Wallet), sans donnée personnelle. Copié par un tiers, il permet de voir la carte et de la présenter en caisse, pas de la créditer.
- L'écran du client interroge `/state` pendant qu'il présente son code : l'animation suit la validation réelle.

## Interface
- `web/src/components/loyalty/` : carte 3D (CSS, sans bibliothèque), scanner (détecteur natif, sinon jsQR), niveaux d'animation, « Mes cartes » (stockées sur le téléphone).
- `mobile/src/components/LoyaltyCard.tsx`, `ScanFrame.tsx`, `screens/Scanner.tsx`.

## Mise en ligne
1. Appliquer `backend/venio/migrations/0034_fidelite_carte.sql` **avant** le nouveau code (ajouts seulement, l'ancien code continue de marcher).
2. Fusionner : site, API et APK se mettent à jour.

## Tests
`pytest tests/test_loyalty.py` et `node e2e/fidelite.cjs` (scénario complet avec fausse caméra).

## Pas fait
Récompenses avec date d'expiration ou à plusieurs paliers, notifications push au client (les SMS existent), fonctionnement hors ligne de la validation (volontairement impossible).
