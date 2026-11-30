# Roadmap

Statuts : ✅ fait · 🔄 en cours · ⏳ à venir · ⛔ bloqué

| Phase | Contenu | Critère de passage | Statut |
|---|---|---|---|
| 0 Audit | Diagnostic, vision, architecture, MVP, backlog, décisions | Documents présents et cohérents | ✅ |
| 1a Fondation | App Vite/React/TS, design system, landing, espace projet local (étapes, budget, tâches), tests | Build + tests verts, vérif visuelle mobile | 🔄 |
| 1b Comptes | Supabase (auth, RLS, sync), export/suppression du compte | Tests RLS en CI ; projet Supabase créé avec accord | ⏳ |
| 1c Vente ebook | Paiement Stripe (test), livraison du PDF, pages légales | Validation juridique | ⏳ |
| 2 Espace projet complet | Documents privés, planning, notifications e-mail | E2E mobile | ⏳ |
| 3 Comparateur de devis | Import, extraction, validation ligne à ligne, comparaison, export | Jeu de 10 vrais devis anonymisés | ⏳ |
| 4 Annuaire | Enseignes, fournisseurs, filtres, date de vérification | Chaque fiche sourcée | ⏳ |
| 5 Marketplace | Profils vérifiés, demandes, avis modérés | Modération et CGU pro en place | ⏳ |
| 6 Concepteur 2D | Pièce, murs, ouvertures, meubles, cotes, collisions, export | Tests géométrie | ⏳ |
| 7 Concepteur 3D | Vue 3D à partir du modèle 2D | Même source de vérité que la 2D | ⏳ |
| 8 Pros & admin | Portails artisan/partenaire, back-office, journal d'audit | Rôles testés | ⏳ |
| 9 Lancement | Sécurité, performance, SEO, paiements réels, analytics | Audit critique sans bloquant | ⏳ |

## Session en cours
- **Objectif** : fondation (phase 1a).
- **Obstacle** : écriture sur GitHub à autoriser pour publier.
- **Prochaine action** : publier, faire tester l'espace projet sur téléphone, puis créer le projet Supabase (1b).
