# 🎧 Double écoute – notation des collègues

Page web **local-first** pour noter les collègues après une double écoute, publiée sur GitHub Pages :
**https://marcoooo131.github.io/SA-IA/double-ecoute/**

Les données sont enregistrées **dans le navigateur du PC** (rien n'est envoyé sur Internet). Sauvegarde :
- **automatique** dans un fichier choisi sur le PC (Chrome / Edge), mis à jour à chaque modification ;
- **manuelle** : télécharger / restaurer un fichier `.json`, export CSV pour Excel.

Toute l'appli tient dans `public/index.html`. Le serveur Node (`server.js`, Postgres, Render) est l'ancienne version hébergée, conservée pour mémoire.

- **Grille de critères** notés de 1 à 5 (ou N/A), avec coefficient et remarque par critère — modifiable dans *Réglages*.
- **Note globale /20** calculée en direct (moyenne pondérée × 4) et niveau : Excellent ≥ 16, Bon ≥ 13, À consolider ≥ 10, Prioritaire < 10.
- **Points forts, axes d'amélioration, commentaire**.
- **Actions mises en place** avec échéance et statut (À faire → En cours → Fait), suivi global dans l'onglet *Actions* (retards signalés).
- **Prochaine double écoute** planifiée et rappelée sur le tableau de bord.
- Tableau de bord : moyenne d'équipe, classement, tendance, critères les plus faibles ; fiche collègue avec courbe d'évolution.
- Partage du résumé (WhatsApp, Teams, mail…), impression / PDF, export CSV (Excel).

## Variables d'environnement (Render)

| Variable | Rôle |
|---|---|
| `DATABASE_URL` | URL interne de la base Postgres Render |
| `APP_PASSWORD` | Mot de passe d'accès au site |
| `SESSION_SECRET` | Clé de signature des sessions (aléatoire) |

## Lancer en local

```bash
cd double-ecoute
npm install
DATABASE_URL=postgres://user@localhost:5432/de APP_PASSWORD=test npm start
```
