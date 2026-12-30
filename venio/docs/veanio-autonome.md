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
| Choisir un modèle d'IA, changer en cas de panne, compter le coût | `backend/venio/brain/adapters.py`, `brain/router.py` |
| Coût de l'IA et crédit restant, pour l'équipe (`/crm/ia`) | `ai_costs.py` (migration 0054) |
| Missions en plusieurs étapes | `missions.py` (migration 0053) |
| Automatisations « Quand… » et « Tous les… » | `automations.py` ; tâche de fond `automations.tick()` chaque minute |
| Registre des connexions, connecteurs personnalisés, modules du cerveau | `connect.py` |
| Ordinateurs reliés, côté serveur | `computers.py` |
| Veanio Local, le programme de l'ordinateur | `local/veanio_local.py` (copie servie par le site : `web/public/veanio-local/`) |
| Le cerveau en 3D | `web/src/components/ai/core/scene.ts` (Three.js), `Core.tsx` |
| Écrans Missions, Automatisations, Connexions | `web/src/components/ai/Missions.tsx`, `Automations.tsx`, `Connect.tsx` |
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
Le niveau 5 de la vision (enchaîner plusieurs missions) existe avec un accord par mission, jamais sans accord.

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
- **Pas encore** : factures, envoi d'une campagne ou d'une publication (il prépare, la personne envoie depuis l'écran), création d'un employé, parcours de réservation, studio de la page.
- La version simplifiée (`/m`), le back-office (`/crm`) et l'accès salarié n'ont pas l'icône.

## Ajouter un sujet

1. Une fonction qui rend `[{subject, title, why, payload, expires_at}]`, ajoutée à `WATCH`.
2. Une entrée dans `KINDS`, avec un `top` honnête, et le `CHECK` de la table.
3. Si une action existe : une branche dans `run()`, un retour arrière quand c'est possible.
4. Un test : ce qui est remarqué, ce qui n'est pas fait sans accord, ce qui se passe quand la situation a changé.

---

# Veanio Autonome 4.0 : le socle

```
Phrase ou voix
   │
   ├─ règles (understand, assistant_site, missions, automations, connect)   gratuit, rien ne sort
   │
   └─ sinon : routeur (brain/router.py)
          accord du propriétaire → budget du mois → difficulté → pannes récentes
          ├─ Claude          (adaptateur claude)
          ├─ OpenAI          (adaptateur openai)
          ├─ autre service   (même format : Mistral, serveur à soi…)
          └─ modèle local    (par Veanio Local, rien ne sort de l'ordinateur)
                 │
                 └─ outils : lectures, préparations, « demander_a_veanio » (toutes les règles)
   │
Carte à confirmer, ou mission (un accord pour toutes les étapes)
   │
Exécution par la fonction de l'écran habituel → vérification de l'envoi réel → journal
```

## Tableau de suivi

| Fonctionnalité | Statut | Testée | Limites | Prochaine étape |
|---|---|---|---|---|
| Cerveau 3D et modules à l'état réel | Opérationnelle | navigateur, téléphone et ordinateur | WebGL requis, sinon l'orbe dessinée ; jamais mesuré sur un vieux téléphone | essai sur l'appareil de Marco |
| Missions : enchaînement, appels en attente | Opérationnelle | serveur et navigateur | 6 étapes et 8 personnes par mission | relances et préparation de semaine |
| Automatisations | Opérationnelle | serveur et navigateur | 9 événements et l'heure fixe ; une action par règle ; pas de branches | plusieurs actions par règle |
| Registre des connexions | Opérationnelle | serveur et navigateur | dit l'état, renvoie à l'écran de réglage | — |
| Connecteur personnalisé (webhook signé) | Opérationnelle | serveur, avec un service de remplacement | sortant seulement ; jamais essayé avec un vrai compte Make ou Zapier | essai avec un compte réel |
| Veanio Local : chercher, ouvrir, écrire | Opérationnelle | le vrai programme contre le vrai serveur, sous Linux ; ses règles aussi sous Windows (CI) | ouverture réelle d'un document non vérifiée sur un vrai PC ; programme Windows non signé | signature, installation en un clic |
| Cerveau multi-modèles, repli, budget | Partiellement opérationnelle | serveur, avec des réponses écrites par les tests | aucune clé n'est configurée ici : aucun vrai modèle n'a répondu | une clé Claude ou OpenAI |
| Modèle local (Ollama) | Prototype | avec un serveur de remplacement au même format | aucun vrai Ollama essayé | essai sur un PC équipé |
| Voix | Partiellement opérationnelle | navigateur (micro simulé) ; application Android sur émulateur, avec un service vocal d'essai | navigateur : reconnaissance de Chrome, Edge ou Safari ; application : service vocal du téléphone (`mobile/modules/veanio-voice`, pont `mobile/src/voice.ts`), sans mains libres | essai avec un vrai micro sur plusieurs téléphones |
| Mémoire | Partiellement opérationnelle | serveur et navigateur | recherche par mots, pas par sens | recherche sémantique quand une clé d'IA existera |
| Multi-agents | Non connectée, exprès | — | une mission suffit : même travail, un seul endroit où les droits sont vérifiés | à revoir si une mission dépasse ce modèle |
| Gmail, Outlook, WhatsApp, Notion, HubSpot | Non connectée | — | validations et comptes nécessaires, expliqués à l'écran | choix de la première liaison |
| Rendu RayScale | Bloquée, exprès | essais ci-dessous | voir la décision | Blender ou Three.js pour les visuels |

## Règles du routeur

- Les phrases comprises par des règles n'atteignent jamais un modèle : ni coût, ni donnée transmise.
- Un fournisseur sans clé n'apparaît pas. Avec une clé, il reste coupé jusqu'à l'accord du propriétaire, fournisseur par fournisseur.
- « Mon ordinateur seulement » : aucune question ne sort, même si le modèle local est éteint (les règles répondent).
- À 80 % du budget du mois, seul le modèle économique répond ; à 100 %, seul l'ordinateur ou les règles.
- Une panne écarte le modèle cinq minutes. La question repart au suivant, et les cartes préparées par l'essai raté sont abandonnées.
- Un modèle reçoit prénom et initiale. Quand il passe par « demander_a_veanio », il sait qu'une carte est prête, pas ce qu'elle contient.

## Veanio Local : ce qui est garanti par le code

- Quatre tâches, pas une de plus : `chercher`, `ouvrir`, `ecrire`, `modele`. Ni commande, ni script, ni suppression, ni remplacement.
- La liste des dossiers est sur l'ordinateur. Le serveur demande « Documents/x.pdf » ; le programme vérifie le vrai chemin, liens compris.
- Aucun port ouvert : c'est l'ordinateur qui appelle Veanio. Un code de dix minutes, à usage unique, donne un jeton ; le retirer dans Veanio le rend inutile.
- Les modèles qu'Ollama exécute sur internet sont écartés : la question sortirait de l'ordinateur.
- Le texte d'un document n'est jamais transmis à un modèle d'IA distant.

## Devis et plans

On parle, le document se fait. Quatre fichiers sans IA portent tout ce qui se calcule : `metre.py` (mesures dites à la française, surfaces), `modules/devis.py` (tarifs, lignes, TVA, totaux en centimes) `plan.py` (place des objets, repères, alimentations courantes) et `dessin.py` (vue de face, vue de dessus).

Le dessin reprend le plan technique du guide « Ma cuisine de A à Z » (chapitre 20.8) et le plan 2D de son Atelier (macuisinedeaaz.net) : murs hachurés, façades, plan de travail et plinthe continus, meubles numérotés, lettres rouges pour l'électricité et bleues pour l'eau, cotes en millimètres, hauteurs à l'axe depuis le sol fini. `alimentations` place les sorties courantes d'une cuisine aux hauteurs du guide (20.7), toujours marquées à valider. Dans la page Devis, la vue de dessus se modifie au doigt ; le serveur redessine et contrôle à chaque fois.

`modules/chantier.py` relie la conversation à ces fichiers, par deux chemins qui donnent le même résultat :

- **avec une IA** acceptée par le propriétaire : elle lit la phrase et la photo (réduite à 1 400 pixels, sans position GPS), puis remplit les outils `faire_devis`, `dessiner_plan`, `enregistrer_tarifs`. Elle ne donne ni surface, ni total, ni prix : s'il en manque un, l'outil lui rend « il manque » et elle pose la question ;
- **sans IA** : des règles comprennent les phrases courantes et les réponses courtes (« 2 m 50 », « 150 € », « 4 »).

Règles tenues par le code, pas par le modèle :

- un devis naît en brouillon ; l'envoi par e-mail est une carte à confirmer, refusée tant qu'il manque l'adresse, le SIRET ou le régime de TVA ; une fois parti, il ne se modifie plus, il se duplique ;
- le lien du client ne marche qu'après l'envoi et n'ouvre qu'un devis ;
- une dimension courante retenue faute de mesure porte « ≈ » et « à vérifier » ; un objet qui dépasse est refusé, un chevauchement ou une porte qui bute est signalé ;
- une photo sans plan s'efface après 7 jours.

Pas fait : factures (obligations légales, envoi électronique), signature en ligne, mesure automatique sur la photo, version portugaise. Tables : `0056_devis_plans.sql`.

## Décision : pas de RayScale dans Veanio

Dépôt `benc-uk/rayscale`, licence MIT, version 2.0.1, dernière modification le 30 juin 2023. Compilé et lancé ici le 28 décembre 2026 : un contrôleur, deux moteurs, deux cœurs.

| Essai | Résultat |
|---|---|
| Une image 1280 × 720 d'une scène simple (79 sphères) | 21,5 secondes. Dix secondes de vidéo à 25 images par seconde demanderaient environ une heure et demie |
| Un moteur arrêté pendant le rendu | bloqué à 7 tâches sur 8, sans erreur, une minute plus tard ; tout nouveau rendu refusé jusqu'à une annulation à la main |
| Contrôleur redémarré | rendu oublié, zéro moteur : il faut tous les relancer |
| Accès | aucune authentification ; la route de suppression efface un dossier situé hors du sien (vérifié sur un dossier jetable) |
| Dépendances | 13 alertes de sécurité connues côté contrôleur, 20 côté moteur, dont 1 et 5 critiques |

Conclusion : pas d'adaptateur, pas de bouton. L'interface vivante est faite en temps réel avec Three.js, sans serveur. Pour un visuel de présentation, Blender (déjà utilisé pour la vidéo principale) fait mieux.

## Mise en ligne

1. Fusionner la PR, puis appliquer `0051_autonomie.sql`, `0052_stock.sql` si elle manque, et `0053_cerveau.sql`. Le code tolère leur absence : les écrans disent « dans quelques minutes ».
2. Déployer l'API, puis le site. La tâche de fond suffit : pas de nouveau service.
3. Facultatif, pour les questions libres : `VENIO_AI_API_KEY` (Claude ; `VENIO_AI_WORKSPACE_ID` en plus si la clé vaut pour toute l'organisation), `VENIO_OPENAI_API_KEY`, ou `VENIO_OTHER_AI_URL`, `_KEY`, `_MODEL`, `_PLACE`. Budget par entreprise : `VENIO_AI_MONTHLY_USD` (1 dollar par défaut).
4. Suivre la dépense : appliquer `0054_cout_ia.sql`, puis noter le solde du fournisseur dans Coût de l'IA (back-office). Aucun fournisseur ne donne ce solde à Veanio : il est estimé.
5. Vérifier : une mission, une automatisation d'essai, un ordinateur relié. Retour arrière : redéployer la version d'avant ; les nouvelles tables ne gênent pas l'ancien code.
