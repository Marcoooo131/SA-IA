# Diagnostic initial — 30/11/2026

## Ce qui existe
| Élément | État | Constat |
|---|---|---|
| Dépôt `SA-IA` | Actif, public | Monorepo de ~35 sous-projets (Movers, BODYTRACK, agenda…). Déploiement GitHub Pages unique (`deploy-pages.yml`). Aucun dépôt dédié à la cuisine. |
| Ebook `ebook-cuisine/` | **Avancé** | Livre complet v3.0 (216 p.) + 21 fiches, chaîne Python SVG → PDF, contrôle QA automatisé, charte graphique, 54 sources. En relecture. |
| Plateforme web | **Inexistante** | Aucun code, aucun schéma de données, aucun compte Supabase/Stripe dédié. |
| Skills | Installées | Les 13 skills du pack (compte Claude + copie dans `cuisine-premium/.claude/skills/`). L'ebook a aussi ses 10 skills propres. |
| Connecteurs disponibles | Présents | Context7, Supabase, Stripe, Vercel, Figma, Netlify, Notion, Canva. Pas de Sentry. GitHub : lecture OK, écriture à autoriser. |
| Briques réutilisables | Oui | BODYTRACK et l'agenda montrent un modèle éprouvé : Vite + React + TS + Supabase (RLS testée en CI sur PostgreSQL). Le prototype Movers a déjà du plan 2D/3D (React Three Fiber). |

## Ce qui est déjà fonctionnel
- La production de l'ebook (build + QA reproductibles).
- Un pipeline CI/CD vers GitHub Pages, et des patrons de tests RLS PostgreSQL.

## Ce qui manque
Toute la plateforme : marque web, landing, comptes, espace projet, budget, planning, documents, comparateur, annuaire, marketplace, 2D/3D, paiement, admin, juridique.

## Ce qui est mal structuré / risques
1. **Monorepo surchargé** : un vrai produit commercial mélangé à des outils internes Sector Alarm dans un dépôt public. → Acceptable pour le MVP ; migration vers un dépôt dédié privé avant le lancement payant (D-002).
2. **Dépôt public** : ne jamais y mettre de secret ni de donnée client.
3. **Ambition très large** (9 phases) pour une seule personne sur téléphone : risque n°1 = ne jamais livrer. → MVP resserré (voir `MVP.md`).
4. **Ebook** : licences des 11 photos non confirmées → bloquant avant toute vente.
5. **Juridique** : CGV, confidentialité, mentions légales, statut de vendeur, TVA sur produits numériques → à faire valider par un professionnel.
6. **Marketplace / avis** : obligations de transparence (classement, avis) ; à n'ouvrir qu'avec modération réelle.
7. **Coûts récurrents OCR/IA** du comparateur : à mesurer avant de fixer les prix.

## Possibilités
- L'ebook, déjà presque prêt, peut générer les premiers revenus **avant** la plateforme.
- Réutiliser la charte de l'ebook donne une marque cohérente immédiatement.
- Le comparateur de devis est le différenciateur le plus fort et le plus facile à expliquer (« ne signez pas un devis sans l'avoir comparé »).
