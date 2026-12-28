# Veanio Autonome — audit, architecture, règles

État au 28 décembre 2026. Ce fichier accompagne le code ; il dit ce qui marche, ce qui manque, et pourquoi.

## Où est quoi

| Rôle | Fichier |
|---|---|
| Comprendre une phrase (règles, sans IA) | `backend/venio/modules/understand.py` |
| Répondre et préparer (agenda, clients, chiffres) | `assistant.py`, `assistant_local.py` |
| Journée, créneau à remplir, appels, tâches, mémoire | `assistant_pilot.py` |
| Remarquer, préparer, agir seul, annuler, tracer | `autonomy.py` (tables : migration 0051) |
| Tâche de fond | `notifications.worker_loop` → `autonomy.tick()` chaque minute, chaque entreprise toutes les dix minutes |
| Orbe et voix | `web/src/components/ai/Orb.tsx`, `Voice.tsx`, `web/src/lib/voice.ts` |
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
| Journée trop chargée, client sans rappel | 1 | la suite appartient à la personne |
| Brief du matin | 0 ou 4 | une notification |

## Garde-fous

- Seul entre 8 h et 20 h, 20 actions par jour et par entreprise au plus, pause immédiate.
- Agir seul suppose une personne qui l'a autorisé et qui est encore propriétaire ou responsable.
- Refus des clients, créneau repris, message déjà reçu : relus au moment d'envoyer.
- Tâches et mémoire sont personnelles. Elles ne partent jamais chez un prestataire d'IA, même si l'IA est activée.
- Effacer un client efface ce qui avait été préparé pour lui. Journal : 90 jours.

## Ajouter un sujet

1. Une fonction qui rend `[{subject, title, why, payload, expires_at}]`, ajoutée à `WATCH`.
2. Une entrée dans `KINDS`, avec un `top` honnête, et le `CHECK` de la table.
3. Si une action existe : une branche dans `run()`, un retour arrière quand c'est possible.
4. Un test : ce qui est remarqué, ce qui n'est pas fait sans accord, ce qui se passe quand la situation a changé.
