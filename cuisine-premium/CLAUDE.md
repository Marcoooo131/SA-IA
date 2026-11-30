# Cuisine Premium — instructions de travail

Écosystème « Ma cuisine de A à Z » : l'ebook (dossier `../ebook-cuisine/`) + la plateforme Premium (ce dossier).

## Vision
Aider un particulier à concevoir, budgéter, comparer, planifier et réaliser sa cuisine : ebook pédagogique + plateforme Premium + réseau de professionnels.

## Priorités produit
1. Fiabilité et simplicité pour débutants.
2. MVP testable avant les fonctionnalités complexes.
3. Espace projet : budget, calendrier, documents, tâches et étapes.
4. Comparateur de devis compréhensible et équitable.
5. Catalogue de ressources et professionnels avec transparence.
6. Conception 2D fiable avant d'investir dans une 3D avancée.
7. Ebook clair, original, illustré, vérifié et orienté action.

## Mode de travail
- Inspecter le dépôt avant de modifier ; ne jamais toucher aux autres sous-projets de SA-IA.
- Utiliser les Skills de `.claude/skills/` ; combiner plusieurs Skills pour les tâches transverses.
- Ne jamais simuler une fonctionnalité ou un test réussi.
- Plan bref pour les changements importants ; confirmation si tâche risquée, destructive, coûteuse ou en environnement réel (Supabase, Stripe, Vercel de production).
- Documentation actuelle via Context7 si disponible.
- Tracer décisions (`docs/decisions/`), tâches (`BACKLOG.md`) et état (`ROADMAP.md`).
- Protéger secrets, données clients et environnements de production. Seules l'URL et la clé publique Supabase peuvent figurer dans `.env.production`.
- Ne pas copier l'identité visuelle d'une marque.
- Tout contenu technique de travaux distingue conseil général et validation par professionnel/fabricant.
- Le propriétaire travaille uniquement depuis un téléphone Android : livrer des liens cliquables (GitHub Pages), pas de manipulations en ligne de commande.

## Commandes
```
npm ci && npm test && npm run build   # dans cuisine-premium/
```
Publication : `…/SA-IA/cuisine/` via `.github/workflows/deploy-pages.yml`.
