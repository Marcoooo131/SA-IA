# Veanio Autonome — audit, architecture, règles

État au 28 décembre 2026. Ce fichier accompagne le code ; il dit ce qui marche, ce qui manque, et pourquoi.

## Où est quoi

| Rôle | Fichier |
|---|---|
| Comprendre une phrase (règles, sans IA) | `backend/venio/modules/understand.py` |
| Répondre et préparer (agenda, clients, chiffres) | `assistant.py`, `assistant_local.py` |
| Journée, créneau à remplir, appels, tâches, mémoire | `assistant_pilot.py` |
| Tout le reste du site : fermetures, horaires, prestations, prix, clients, avis, fidélité, promotions, stock, congés, appels, page, publications | `assistant_site.py` |
| Remarquer, préparer, agir seul, annuler, tracer | `autonomy.py` (tables : migration 0051) |
| Tâche de fond | `notifications.worker_loop` → `autonomy.tick()` chaque minute, chaque entreprise toutes les dix minutes |
| Orbe et voix | `web/src/components/ai/Orb.tsx`, `Voice.tsx`, `web/src/lib/voice.ts` |
| Tour de parole, commun au plein écran et à l'icône | `web/src/components/ai/useVoice.ts` |
| Petite icône et panneau sur toutes les pages | `web/src/components/ai/Companion.tsx` |
| L'écran ouvert suit ce que Veanio change | `web/src/lib/veanio.ts` (`announce`, `useVeanio`, `merge`) |
| Propositions, tâches, réglages, journal | `web/src/components/ai/Pilot.tsx` |

## Cycle d'une initiative

`open` → `running` → `done` ou `failed` (puis `undone` si on revient en arrière). Sinon `dismissed` (non merci) ou `expired` (plus d'actualité).
Le passage `open` → `running` se fait en une seule requête : une action ne part jamais deux fois. `UNIQUE (tenant_id, kind, subject)` : une chose n'est signalée qu'une fois.

## Niveaux

0 coupé · 1 signale · 2 prépare · 3 demande (par défaut) · 4 fait seul. `KINDS[...].top` est le niveau le plus haut réellement construit ; l'écran ne montre pas les autres.
Le niveau 5 de la vision (« processus complets ») n'existe pas encore.

| Sujet | Maximum | Pourquoi |
|---|---|---|
| Créneau libéré, client pas revenu | 3 | offre commerciale : accord à chaque envoi, lien de refus, 14 jours entre deux offres |
| Message sans réponse, rendez-vous passés, tâches en retard | 4 | sans engagement, et réversible pour les deux derniers |
| Avis sans réponse, demande de congé | 3 | réponse publique, décision du responsable ; invisibles pour l'accueil |
| Tampons de fidélité oubliés | 4 | sans engagement, réversible pendant 24 heures |
| Journée trop chargée, client sans rappel | 1 | la suite appartient à la personne |
| Brief du matin | 0 ou 4 | une notification |

## Garde-fous

- Seul entre 8 h et 20 h, 20 actions par jour et par entreprise au plus, pause immédiate.
- Agir seul suppose une personne qui l'a autorisé et qui est encore propriétaire ou responsable.
- Refus des clients, créneau repris, message déjà reçu : relus au moment d'envoyer.
- Tâches et mémoire sont personnelles. Elles ne partent jamais chez un prestataire d'IA, même si l'IA est activée.
- Effacer un client efface ce qui avait été préparé pour lui. Journal : 90 jours.

## Ajouter une demande (« Ferme vendredi »)

1. Une règle dans `assistant_site.ORDERS`, lue sur la phrase sans accents. Attention à l'ordre, et aux messages dictés (`DICTATED`).
2. Une fonction dans `HANDLERS` : elle répond, ou prépare une carte avec `q.card(...)`. S'il manque une information, `_missing(...)` garde le début de la phrase.
3. L'exécution dans `_run`, par la fonction de l'écran habituel. Réservée au responsable ? L'ajouter à `MANAGE` et à `ADMIN_ONLY` : les fonctions appelées directement ne revérifient pas le rôle.
4. Un cas dans `tests/test_site.py` : la phrase reconnue, rien avant l'accord, le vrai résultat après.

## Ce que Veanio ne fait pas, exprès ou pas encore

- **Exprès** : paiements, abonnement, remboursements, suppressions définitives. Il ouvre la bonne page.
- **Pas encore** : devis et factures, envoi d'une campagne ou d'une publication (il prépare, la personne envoie depuis l'écran), création d'un employé, parcours de réservation, studio de la page.
- La version simplifiée (`/m`), le back-office (`/crm`) et l'accès salarié n'ont pas l'icône.

## Ajouter un sujet

1. Une fonction qui rend `[{subject, title, why, payload, expires_at}]`, ajoutée à `WATCH`.
2. Une entrée dans `KINDS`, avec un `top` honnête, et le `CHECK` de la table.
3. Si une action existe : une branche dans `run()`, un retour arrière quand c'est possible.
4. Un test : ce qui est remarqué, ce qui n'est pas fait sans accord, ce qui se passe quand la situation a changé.
