# D-001 — Stack de la phase 1 : Vite + React + Supabase sur GitHub Pages (30/11/2026)

**Contexte.** Le prompt maître envisage Next.js + Vercel. Le propriétaire travaille uniquement depuis un téléphone et publie tout via GitHub Pages ; le dépôt maîtrise déjà Vite + React + Supabase (BODYTRACK, agenda) avec tests RLS en CI.

**Options.** (A) Next.js sur Vercel dès maintenant. (B) Vite SPA sur GitHub Pages, Supabase pour le backend.

**Choix : B.** Gratuit, déjà outillé (CI, déploiement), aucun nouvel environnement à créer, publiable en un clic. L'espace projet est derrière une connexion : le rendu serveur n'apporte rien. La seule faiblesse (SEO de la landing) est traitée par une landing statique pré-rendue, puis par une migration éventuelle.

**Conséquences.** Logique métier isolée dans `src/domain/` (pur TypeScript) pour pouvoir migrer vers Next.js sans réécriture. Stripe et OCR passeront par des Edge Functions Supabase.

# D-002 — Hébergement du code dans SA-IA pour le MVP

**Choix.** Dossier `cuisine-premium/` dans SA-IA, seul dépôt accessible aujourd'hui. **Avant les paiements réels**, migration vers un dépôt dédié privé (produit commercial séparé des outils Sector Alarm).

# D-003 — Marque

**Choix.** Marque d'écosystème « Ma cuisine de A à Z » (déjà portée par l'ebook) ; la plateforme s'appelle « l'Atelier ». Charte de l'ebook réutilisée. Recherche d'antériorité INPI à faire avant dépôt.

# D-004 — Local-first avant les comptes

**Choix.** L'espace projet fonctionne d'abord sans compte (stockage local), clairement signalé. Permet de tester le parcours tout de suite, sans environnement réel ni données personnelles. Synchronisation Supabase en phase 1b.
