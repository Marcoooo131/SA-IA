# Ma cuisine de A à Z — l'Atelier

Plateforme d'accompagnement de projet cuisine, complément de l'ebook (`../ebook-cuisine/`).

**En ligne :** https://marcoooo131.github.io/SA-IA/cuisine/ · **Statut :** bêta 0.1, local-first, aucune vente.

## Ce qui fonctionne
- Landing page honnête (fonctions disponibles / en préparation clairement séparées, aucun avis, aucun prix).
- Espace projet sur l'appareil : plusieurs projets, 12 étapes personnalisables avec avancement automatique, budget prévu / réel par poste avec alertes (90 %, dépassement, enveloppes), dépenses payées / à venir, tâches avec retards, dimensions de la pièce, notes.
- Sauvegarde / import d'un fichier (validé, jamais d'écrasement).
- Schéma Supabase cible + RLS **testé** (non déployé).

## Développement
```
npm ci
npm test              # tests unitaires (domaine + store)
bash scripts/test-db.sh   # migration + tests de sécurité sur un PostgreSQL jetable
npm run build
```

## Pilotage
[ROADMAP](ROADMAP.md) · [BACKLOG](BACKLOG.md) · [ARCHITECTURE](ARCHITECTURE.md) · [MVP](docs/MVP.md) · [DIAGNOSTIC](docs/DIAGNOSTIC.md) · [SÉCURITÉ](SECURITY.md) · [DESIGN SYSTEM](DESIGN_SYSTEM.md) · [DÉCISIONS](docs/decisions/) · [CHANGELOG](CHANGELOG.md)
