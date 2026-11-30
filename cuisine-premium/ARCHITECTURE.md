# Architecture

## Architecture cible
```mermaid
flowchart LR
  U[Client web mobile-first] -->|HTTPS| SPA[App React - GitHub Pages puis Vercel]
  SPA -->|supabase-js, RLS| DB[(PostgreSQL Supabase)]
  SPA --> ST[Storage privé - URLs signées]
  SPA --> EF[Edge Functions]
  EF --> STRIPE[Stripe Checkout + webhooks signés]
  EF --> OCR[Extraction PDF / OCR / IA]
  EF --> MAIL[E-mails transactionnels - Resend]
```

## Choix (voir `docs/decisions/`)
- **Phase actuelle : Vite + React 19 + TypeScript strict + Tailwind 4 + Zustand + Zod**, déployé en statique sur GitHub Pages (D-001). Même stack que BODYTRACK/agenda : déjà maîtrisée dans le dépôt, gratuite, publiable sans ordinateur.
- **Backend : Supabase** (auth, PostgreSQL + RLS, storage, edge functions). Stripe côté serveur uniquement.
- **Next.js / Vercel** envisagé au lancement si le SEO de la landing ou du contenu l'exige ; le domaine métier est isolé dans `src/domain/` (TypeScript pur) pour rendre la migration peu coûteuse.
- **2D** : SVG (précision, accessibilité, export) ; **3D** : React Three Fiber, alimentée par le même modèle.

## Structure du code
```
src/
  domain/      règles métier pures, testées (étapes, budget, tâches, progression)
  state/       store Zustand persisté (local-first)
  ui/          composants réutilisables (design system)
  pages/       Landing, Projets, Projet (onglets)
supabase/
  migrations/  schéma cible + RLS
```

## Domaines de données
compte · projet · étape · poste de budget · dépense · tâche · document · devis/ligne de devis · enseigne · artisan · demande · avis · offre partenaire · abonnement · journal d'audit.
Chaque table métier porte `owner_id` (ou `project_id` → owner) ; RLS « propriétaire uniquement » par défaut ; rôles `client`, `artisan`, `partner`, `admin` séparés (table `profiles.role`, jamais modifiable par l'utilisateur lui-même).

## Stockage local (phase 1a)
Les projets sont enregistrés dans le navigateur (`localStorage`, clé versionnée `cuisine-premium:v1`) avec migration de schéma. La synchronisation compte arrive en phase 1b ; l'interface l'indique clairement.
