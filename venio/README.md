# Venio — prise de rendez-vous qualifiés (version pilote 0.1)

Plateforme SaaS multi-entreprise : chaque entreprise dispose d'une page publique où ses clients décrivent
leur besoin (parcours conversationnel, une question par écran), choisissent un créneau réellement libre
et reçoivent une confirmation. L'entreprise reçoit un dossier structuré.

Conception et stratégie : [`../plateforme-rdv/`](../plateforme-rdv/README.md).

**Démonstration sans serveur (GitHub Pages) : `…/SA-IA/venio/`** — même interface, API simulée dans le navigateur
(`web/src/lib/demo/`) : données conservées dans ce navigateur uniquement, aucun email envoyé, seul l'appareil utilisé
peut réserver. Pour montrer le produit, pas pour de vrais clients. Construction :
`NEXT_PUBLIC_VENIO_DEMO=1 NEXT_PUBLIC_BASE_PATH=/SA-IA/venio npm run build` (sortie dans `web/out/`).

**Mise en ligne gratuite (Supabase + Render + Netlify + Brevo) : [tutoriel pas à pas](TUTORIEL-MISE-EN-LIGNE.md) · [vue technique](DEPLOIEMENT-GRATUIT.md).**

## État réel des fonctionnalités

| Fonctionnalité | État |
|---|---|
| Inscription, connexion, sessions (cookie HttpOnly), plusieurs espaces par utilisateur | ✅ Opérationnel, testé |
| Isolation des entreprises : RLS PostgreSQL (rôle applicatif sans BYPASSRLS) + contrôles API | ✅ Testé (API et SQL direct) |
| Modèles métier : rénovation, déménagement, garage, immobilier, **coiffure, prothésiste ongulaire**, générique (adaptable à toute activité) | ✅ |
| Choix de la prestation par le client (coiffure, ongles) : liste des prestations actives avec durée et prix, créneau de la durée exacte, pas de 15 min, salon ouvert du mardi au samedi par défaut | ✅ Testé |
| Prix des prestations (montant, « à partir de », ou mention libre), ajout de prestations depuis les paramètres, prix masquables | ✅ Testé |
| Personnalisation de la page publique : logo et photo de couverture déposés depuis le téléphone (ré-encodés côté serveur, aucune métadonnée), couleurs, horaires affichés | ✅ Testé |
| Parcours conditionnel (choix, multi-choix, oui/non, texte, nombre, curseur, date, photos), validation serveur, reprise après fermeture, retour arrière, modification depuis le récapitulatif | ✅ |
| Prestation choisie selon les réponses (ex. « je me renseigne » → appel au lieu d'une visite) | ✅ |
| Créneaux : horaires par collaborateur, pauses, jours fériés FR, délai minimum, horizon, battement (trajet), absences, changement d'heure | ✅ Testé |
| Anti-double réservation : blocage temporaire 10 min + contrainte d'exclusion PostgreSQL | ✅ Testé (15 réservations simultanées → 1 seule réussit) |
| Zone d'intervention par codes postaux, adresse et téléphone exigés pour les visites sur place | ✅ |
| Photos/PDF : 10 Mo max, ré-encodage des images (suppression EXIF/GPS), accès réservé à l'entreprise | ✅ Stockage disque local ou bucket privé Supabase Storage (`VENIO_STORAGE_BACKEND=supabase`) |
| Confirmation, lien de gestion signé (report, annulation, délai configurable), fichier agenda .ics | ✅ |
| Espace entreprise : tableau de bord, demandes, dossier complet, notes, statuts, agenda semaine, terminé/absent/annulé, report | ✅ |
| Paramètres : page publique (logo, couverture, couleurs), points forts, horaires, prestations et prix, absences | ✅ |
| Parcours : édition des textes, icônes et caractère obligatoire, brouillon, publication versionnée (les demandes en cours restent sur leur version) | ✅ — l'ajout de questions/conditions dans l'interface n'est **pas encore** disponible (modification par nous en attendant) |
| Statistiques : entonnoir par question, conversion, abandons, absences, avec avertissement de faible volume | ✅ |
| Emails (confirmation, rappel J-1, report, annulation, alertes entreprise) via file de tâches + worker | ✅ Fournisseur `log` par défaut : **rien n'est envoyé**, le statut affiché est « Non envoyé (mode test) ». Envoi réel avec `VENIO_EMAIL_PROVIDER=brevo` (API web Brevo, **vérifié en production le 18/11/2026**) ou `smtp` (bloqué sur l'offre gratuite de Render) |
| Parler à Veanio (`web/src/components/ai/Voice.tsx`, `lib/voice.ts`) : orbe animée, écoute et réponse à voix haute par le navigateur (aucun service payant), mêmes outils et mêmes cartes à confirmer que l'assistant, « oui » accepté seulement comme phrase entière, brief du jour | ✅ Testé avec un micro simulé. Pas encore dans l'application Android : sa vue web ne sait pas écouter, on y écrit |
| Veanio Autonome ([détails](docs/veanio-autonome.md)) : remarque (créneau libéré, message sans réponse, client pas revenu…), prépare, agit selon un niveau d'autonomie par sujet, journal et retour arrière, tâches, mémoire personnelle, « organise ma journée », conversation suivie, mains libres | ✅ 31 tests dédiés, 2 parcours dans un vrai navigateur (micro simulé). Migration 0051 |
| Veanio sur tout le site (`assistant_site.py`, `Companion.tsx`) : petite icône sur chaque page, panneau qui laisse travailler, et demandes en français pour les fermetures, horaires, prestations, prix, clients, avis, fidélité, promotions, stock, congés, appels manqués, textes de la page, brouillons Instagram. Chaque changement passe par une carte à confirmer ; l'écran ouvert se met à jour sans perdre la saisie en cours | ✅ 107 tests dédiés, 1 parcours dans un vrai navigateur. Pas l'argent ni les suppressions définitives |
| Socle « 4.0 » ([détails](docs/veanio-autonome.md)) : cerveau 3D à l'état réel, modèles d'IA interchangeables avec routeur et budget, missions en plusieurs étapes, automatisations en français, registre des connexions, connecteur personnalisé signé, Veanio Local (`local/`) | ✅ 76 tests serveur, 9 du programme local (Linux et Windows), 2 parcours navigateur ; aucun vrai modèle d'IA essayé faute de clé |
| SMS | ❌ Pas encore : le consentement est recueilli, l'envoi viendra avec le choix du fournisseur |
| Abonnements Stripe (**mode test uniquement**) : comparatif des offres mensuel/annuel, paiement Stripe Checkout (essai conservé), portail client (factures, carte, changement d'offre, résiliation), packs de crédits SMS, webhooks signés et idempotents, impayés avec délai de grâce, essai terminé → nouvelles réservations suspendues, assistant de configuration | ✅ 13 tests (Stripe simulé). Clé réelle refusée au démarrage. Vérification contre un vrai compte Stripe de test : en attente d'une clé `sk_test_` valide |
| Back-office interne (CRM Venio, `/crm`) : tableau de bord (MRR, ARR, CA encaissé, conversion, taux de résiliation, fidélité moyenne, LTV, motifs de résiliation), liste des comptes avec santé du compte (risque de départ), fiche détaillée (abonnement, utilisation, consommation SMS / emails, comparaison avec la moyenne Venio, notes et relances, gestes commerciaux, résiliation), gestion des accès (rôles des membres, déconnexion, suspension d'un espace), équipe du back-office avec 4 rôles et journal de toutes les actions, export CSV | ✅ 8 tests dédiés. Réservé à l'équipe : `VENIO_STAFF_OWNER_EMAILS` pour le premier accès, puis « Équipe & accès ». Le CA encaissé se remplit avec les factures Stripe payées à partir de cette version |
| Synchronisation Google / Outlook, messagerie client, invitations de collaborateurs | ❌ À venir |
| Design system « le fil » : jetons de couleur à contraste vérifié, polices auto-hébergées (Fraunces, Inter, JetBrains Mono), composants et états partagés, catalogue sur `/design-system`, couleur d'entreprise corrigée automatiquement pour rester lisible | ✅ Audit axe WCAG 2.1 AA : 0 violation sur 11 pages |
| Récupération des appels manqués (cœur) : lignes de test simulées, événements normalisés indépendants du fournisseur (webhook signé, idempotent), machine d'états, délai de validation, 12 règles (masqué, fixe/étranger, exclusions, STOP, anti-rafale, plafond, rappelé, demande récente, horaires, crédits, plafond journalier), SMS par Brevo derrière l'interrupteur des envois payants, lien court suivi jusqu'au rendez-vous, historique, statistiques, réglages | ✅ 48 tests dédiés. **Aucun SMS réel** : lignes de test uniquement, fournisseur de téléphonie à choisir (étape 3) |
| Vitrine commerciale (accueil, fonctionnalités, secteurs, tarifs depuis `/api/plans`, démo, ressources, FAQ, pages légales provisoires, sitemap) | ✅ 0 violation axe. Captures réelles générées par `node e2e/captures.cjs` |
| Démonstration interactive (`/demo`) : espace jetable par visiteur, appel manqué simulé, SMS simulé, réservation réelle dans l'espace fictif | ✅ 3 tests : aucun envoi possible, aucun paiement, purge automatique sous 2 h |
| Pilotes et lancement | 🟡 Préparés : [06-pilotes.md](../plateforme-rdv/06-pilotes.md), [07-lancement.md](../plateforme-rdv/07-lancement.md) |

## Lancer en local

Prérequis : Python 3.12+, Node 22, PostgreSQL 16.

```bash
# Base de données (rôle applicatif "venio" non propriétaire)
createdb venio
psql -d venio -c "CREATE ROLE venio LOGIN PASSWORD 'venio'"

# API
cd backend
python -m venv .venv && . .venv/bin/activate && pip install -e ".[dev]"
VENIO_DATABASE_ADMIN_URL=postgresql+asyncpg://postgres@localhost:5432/venio VENIO_APP_DB_ROLE=venio python -m venio.migrate
VENIO_DATABASE_URL=postgresql+asyncpg://venio:venio@localhost:5432/venio uvicorn venio.main:app --port 8000
# Worker d'envoi (autre terminal, même variables)
python -m venio.worker

# Interface
cd ../web && npm install && npm run dev        # http://localhost:3000
```

Documentation de l'API : http://localhost:8000/api/docs

Avec Docker : `docker compose up --build` dans ce dossier (base, migrations, API, worker, interface sur le port 3000).
Les fichiers Docker sont vérifiés par l'intégration continue ; ils n'ont pas pu être construits dans l'environnement de développement.

## Tests

```bash
cd backend
source <(scripts/test-db.sh)   # démarre un PostgreSQL 16 jetable et exporte VENIO_TEST_ADMIN_URL
pytest -q                      # 30 tests : moteur de parcours, créneaux, parcours complet, isolation, concurrence
cd ../web && npm run typecheck && npm run build
node ../e2e/smoke.cjs /tmp/venio-shots   # scénario navigateur complet (serveurs démarrés)
```

## Variables d'environnement (API)

| Variable | Rôle |
|---|---|
| `VENIO_DATABASE_URL` | Connexion du rôle applicatif (membre de `venio_app`, sans BYPASSRLS) |
| `VENIO_DATABASE_ADMIN_URL` / `VENIO_APP_DB_ROLE` | Migrations (rôle propriétaire) et rôle à rattacher à `venio_app` |
| `VENIO_ENVIRONMENT` | `production` impose une clé secrète forte et des cookies sécurisés |
| `VENIO_SECRET_KEY` | Signature des liens de gestion de rendez-vous (32 caractères minimum en production) |
| `VENIO_PUBLIC_BASE_URL` | URL publique de l'interface (liens dans les emails) |
| `VENIO_COOKIE_SECURE` | `true` derrière HTTPS |
| `VENIO_EMAIL_PROVIDER` | `log` (aucun envoi) ou `smtp` + `VENIO_SMTP_HOST/PORT/USER/PASSWORD`, `VENIO_EMAIL_FROM` |
| `VENIO_STORAGE_DIR` | Dossier des fichiers déposés (stockage local) |
| `VENIO_STORAGE_BACKEND` | `local` ou `supabase` (+ `VENIO_SUPABASE_URL`, `VENIO_SUPABASE_SERVICE_KEY`, `VENIO_SUPABASE_BUCKET`) |
| `VENIO_STAFF_OWNER_EMAILS` | Adresses (séparées par des virgules) toujours propriétaires du back-office `/crm` ; les autres membres de l'équipe sont ajoutés depuis le back-office |
| `VENIO_RUN_WORKER` | `true` : envoi des emails dans le processus de l'API (une seule instance) |

## Architecture

```
backend/venio/
  migrations/0001_init.sql   schéma, RLS, offres
  flows/                     schéma des parcours, moteur (conditions, chemin, validation), modèles métier
  scheduling/                calcul des créneaux, jours fériés
  modules/identity.py        inscription, connexion, sessions
  modules/provisioning.py    création d'un espace à partir d'un modèle
  modules/public.py          page publique, parcours, créneaux, réservation, lien de gestion
  modules/business.py        tableau de bord, rendez-vous, dossiers, fichiers, envois
  modules/settings_api.py    page publique, prestations, horaires, absences, parcours
  modules/notifications.py   messages, file de tâches, worker
  modules/crm.py             back-office interne : comptes, indicateurs, accès, équipe (migration 0017)
  modules/missed_calls.py    appels manqués : réglages, lignes, historique
  modules/site_contacts.py   contacts du site à rappeler : démo, rendez-vous, inscriptions (migration 0045)
  modules/phone_app.py       réponse par SMS depuis l'application Android (migration 0044, voir docs/appels-manques-android.md)
web/src/
  app/r/[slug]               page publique + parcours de réservation (mobile d'abord)
  app/r/[slug]/rdv/[token]   gestion du rendez-vous par le client
  app/app/*                  espace entreprise
  app/crm/*                  back-office interne (équipe Venio)
mobile/
  modules/veanio-calls       module Android natif : détection des appels manqués et envoi des SMS
  src/screens/AutoReply.tsx  réglages, historique et diagnostic de la réponse automatique
```
