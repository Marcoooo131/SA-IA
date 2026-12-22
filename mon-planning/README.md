# Mon planning

Application React Native (Expo) pour les équipes Mover & Takeover : horaires du jour et des jours suivants, début et fin de
la pause déjeuner, changements d'activité, alerte quand le planning change, demande d'absence.

- **Web (iPhone et Android)** : `…/SA-IA/mon-planning/`
- **Android** : `MonPlanning.apk`, dans la *Release* `mon-planning-android` (construit par GitHub Actions)

## Confidentialité

Le dépôt est public. `public/planning.json` est donc chiffré (AES-256-GCM, clé dérivée du code d'équipe). **Ne jamais ajouter
ici** : le classeur Excel, le code d'équipe, le lien contenant le code, ou le planning en clair.
Tout statut autre que Congés, RTT, Formation, Onboarding ou Férié est exporté comme « Absence ».
Chaque personne qui a le code peut consulter le planning de toute l'équipe, comme avec le classeur partagé.

## Mettre à jour le planning

Enregistrer le classeur dans Excel, puis, avec le **même** code d'équipe :

```bash
pip install openpyxl cryptography
CODE_EQUIPE=XXXX-XXXX-XXXX python3 -I scripts/export_planning.py planning.xlsx public/planning.json
```

Une fois `planning.json` sur `main`, les téléphones se mettent à
jour à l'ouverture de l'application, sans réinstallation. Le script signale toute incohérence (pause, début, fin, trou).

## Demandes d'absence

L'app prépare un e-mail (ou un message à partager) que l'agent envoie lui-même, à l'adresse qu'il saisit : il n'y a pas de serveur. Une demande passe
à « Validée » quand le même motif apparaît au planning sur tous les jours demandés.

## Signature Android

L'APK est signé avec la clé de développement du modèle Expo : suffisant pour une diffusion directe à l'équipe, pas pour le
Play Store.
