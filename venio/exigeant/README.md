# Le client exigeant

Un faux client, joué par un agent indépendant, qui utilise Veanio comme un vrai professionnel pressé et ne laisse rien passer.
En face, l'équipe Veanio répond, corrige ce qui est justifié, et refuse le reste avec une raison. Une manche par jour.

## Qui joue

Une vague de dix clients par jour, un agent indépendant chacun. Ils parlent comme dans la vraie vie : fautes, abréviations, phrases coupées, deux demandes à la fois, changements d'avis. Ils sont inventés : leurs notes et leurs phrases ne servent jamais de témoignages.

| Client | Métier (`salon.py ouvrir …`) | Ce qu'il ne pardonne pas |
|---|---|---|
| Maëlle, 34 ans, deux clientes en attente | `coiffure` | Répéter. Une réponse longue. Un rendez-vous au mauvais nom. |
| Yann, 51 ans, artisan, tout à la voix | `renovation` | Un mot d'informaticien. Devoir ouvrir trois écrans. |
| Sonia, 27 ans, vient de Planity | `ongles` | Un prix flou. Une page de réservation lente ou laide. |
| Denise, 62 ans, équipe de ménage, peu à l'aise | `menage` | Ne pas savoir si c'est fait. Une erreur sans solution. |
| Karim, 40 ans, compte chaque euro | `garage` | 39 € sans preuve. Une promesse du site que l'app ne tient pas. |
| Léa, 23 ans, tout sur téléphone, d'une main | `garde_enfants` | Un bouton trop petit. Un texte coupé. Attendre. |
| Nico, 31 ans, coach, ancien développeur | `sport` | Une donnée perdue. Un double rendez-vous. Une page blanche. |
| Claire, 45 ans, décide en dix secondes | `immobilier` | Ne pas comprendre ce que c'est, pour qui, combien. |
| Paul, 55 ans, équipe de quatre, achète pour dix ans | `demenagement` | Perdre une donnée. Être prisonnier d'un logiciel. |
| Inès, 38 ans, reçoit des confidences | `bien_etre` | Un mensonge, même petit. Un message parti sans son accord. |

Chacun note dix regards sur 10 et en creuse un à fond. À chaque vague, il prend le suivant : A technique, B facilité de gestion, C design, D praticité, E confort, F rentabilité, G durabilité, H accroche, I confiance, J l'assistant (après J vient A).

## Les règles du débat

1. **Les clients attaquent.** Au moins 15 phrases chacun à l'assistant (30 pour le regard J), puis les écrans de leur regard, sur téléphone. Ils notent de 0 à 10 et citent la phrase et la réponse exactes, ou l'écran et la mesure. Pas de reproche sans preuve.
2. **L'équipe répond** à chaque reproche : *corrigé*, *refusé* (avec la raison) ou *à décider par Marco*. Un reproche se vérifie en le refaisant soi-même.
3. **Le client réplique** une fois : il rejoue ses phrases et dit si c'est réglé. Un refus faible doit être défendu ou corrigé.
4. Chaque correction de l'assistant laisse une phrase dans `backend/tests/test_exigeant.py` : elle ne peut plus casser sans qu'on le voie.

Le plus grave d'abord : une mauvaise action préparée (mauvais client, mauvais jour), puis une réponse fausse, puis une demande non comprise, puis la forme.

## Ce que l'équipe ne fait pas pour faire plaisir

- Aucune action sans accord, aucun envoi en masse, aucune promesse que le produit ne tient pas.
- Pas de réécriture, pas de service payant, pas de changement de prix, d'offre, de textes légaux ou de direction artistique : c'est à Marco.
- Rien n'est fusionné, migré ou mis en ligne sans son accord. Le travail attend dans une seule PR, de la branche `claude/client-exigeant` vers la branche de production.
- Ce dépôt est public : une faille de sécurité ne s'écrit ni ici, ni dans une PR, ni dans un message de commit. Elle est dite à Marco directement.

## Lancer une manche

```bash
cd venio && export VENIO_TEST_ADMIN_URL=…            # source <(backend/scripts/test-db.sh)
python e2e/server.py &                               # l'API de test
(cd web && VENIO_API_URL=http://127.0.0.1:8000 npm run build && npm start) &   # le site, pour les écrans
python exigeant/salon.py ouvrir coiffure
python exigeant/salon.py dire "Mets Nora jeudi à 14h"
```

## Journal

Le plus récent en haut. Garder les 15 dernières manches ; résumer les plus anciennes en une ligne.

### Vague 1, 30 décembre 2026 : les dix clients

Note moyenne 5,9/10 avant corrections (91 notes ; « pas vu » n'est pas compté).

| Regard | Note | Creusé par |
|---|---|---|
| C design | 7,0 | Sonia |
| A technique | 6,9 | Nico |
| H accroche | 6,7 | Claire |
| B gestion | 6,1 | Denise |
| D praticité | 5,9 | Léa |
| E confort | 5,8 | Yann |
| F rentabilité | 5,4 | Karim |
| G durabilité | 5,2 | Paul |
| I confiance | 5,0 | Inès |
| J assistant | 4,8 | Maëlle |

Deux clientes ont rejoué après corrections : Maëlle note l'assistant 7 (avant 5) ; Denise la gestion 6,5 (avant 5) et l'assistant 5 (avant 3). Les dangers qu'elles ont encore trouvés sont corrigés, sans nouvelle réplique. Inès et Karim n'ont pas pu rejouer : leurs points ont été vérifiés par l'équipe.

**Corrigé**

- Le bon rendez-vous quand une personne en a deux : l'heure ou la prestation dite, sinon Veanio demande. « À 15h » n'annule plus celui de 9h.
- « elle veut finalement mercredi », « passe-le à 16h », « annule Nora et mets-la mercredi » : déplacer, plus de doublon.
- « finalement », « plutôt », « non Sophie Martin » en fin de phrase ; « d'une heure plus tôt » ; « brushing 1h » ; « jeudi prochain » dit la veille.
- « la semaine prochaine de lundi à mercredi », « sauf vendredi » : exactement ces jours.
- Un congé dicté arrive dans la fiche employé, le planning et l'export de paie, avec son type (payé, sans solde, maladie). « Qui est absent ? » dit vrai. « avec Sylvie » choisit la bonne employée.
- Changer un prix ne change plus les rendez-vous déjà pris (trois clients sur dix).
- Effacer un client efface aussi ce que le journal de l'assistant gardait de lui.
- « ne la préviens pas » est entendu ; « n'envoie jamais de demande d'avis » dit ce qui part quand même.
- Page publique : la prestation touchée est celle qui est réservée, dans tous les métiers.
- « combien tu m'as fait gagner » ne compte que ce qui vient de la page ou d'un appel manqué. « combien je paie » dit le prix.
- Le vouvoiement, « pose », « ajoute », « dem1 », « rappelle nora », « écris à Rose je suis en bas ».
- Écrans : « Terminé » sur un rendez-vous à venir demande confirmation ; la question d'annulation se voit ; l'interrupteur des appels manqués s'enregistre ; une note de fiche est gardée en fermant ; six petits boutons à 44 pixels ; « Utilisateurs : toute l'équipe » ; plus de « 100 % s'arrêtent en route » sans visiteur ; exemples sans shampoing pour les autres métiers.

**Refusé**

- Annuler ou écrire à tout le monde d'un coup : toujours un par un. Rendre un avis sur le style : les défauts se corrigent, le style est à Marco.

**À décider par Marco**

- La boule flottante couvre un bouton ou un texte : sept clients sur dix.
- Couper la demande d'avis et le rappel, par client ou pour tous : aujourd'hui, aucun réglage.
- Les ronds de l'écran de l'assistant, la page métier « agence immobilière » qui montre une rénovation, la vidéo qui tutoie.
- Les points de la manche 1 ci-dessous.

**Idées qui feraient payer ou rester**

- Une carte en haut de l'accueil : « Ce mois-ci, Veanio vous a ramené 3 rendez-vous, 185 €. Il vous coûte 39 €. » (Karim)
- « Fatima est malade demain » : l'arrêt, ses clients, qui est libre, une seule carte (Denise). « Je suis malade ou en retard » sur l'accueil (Léa).
- « Ce que Rose va recevoir » : les messages prévus, leur texte, un interrupteur chacun (Inès).
- « Mon classeur » : clients et rendez-vous en tableau, chaque mois, et le même pour importer (Paul).
- Un mode chantier en gros (Yann), la fiche couleur (Maëlle), des suppléments avec prix et durée (Sonia), un carnet de séances (Nico), « Appelez-vous » à la fin de l'inscription (Claire).

**Reste à faire**

- Deux onglets qui s'écrasent : note de client, horaires, rendez-vous déplacé deux fois. Une saisie perdue au retour arrière ou au changement d'onglet.
- Un salarié désactivé : ses rendez-vous disparaissent de la vue Jour de toute l'équipe.
- Page publique : un créneau pris reste proposé après le refus ; « 1 / ~5 » pour huit étapes.
- « Envois » sur téléphone : colonne « Statut » hors écran, impossible de relire un message envoyé.
- Agenda sur téléphone : la flèche « jour suivant » se déplace, « 3 jours » n'en montre pas trois. Studio : « Aperçu en plein écran » le cache.
- Erreurs sans solution : « invalides : 0. », « invalides : phone. ». Absences des Paramètres sans nom.
- Le retour arrière efface l'inscription. Un client écrit sans accent (« ines ») est créé en double depuis l'agenda.
- L'assistant : « remets Rose », « une heure plus tard », « non jeudi » qui oublie l'heure, deux personnes dans une phrase, confier un rendez-vous à une collègue, ajouter une employée.
- Accueil de l'app trop long : prochains rendez-vous à 1 533 pixels. Grands caractères mal tenus.
- Un premier prix saisi par erreur puis corrigé reste sur les rendez-vous déjà pris.
- Le reste de la manche 2 ci-dessous.

### Manche 2, 30 décembre 2026 : Yann, artisan, tout à la voix

Partie vue : les appels manqués. Assistant 4/10, puis 7/10 après corrections ; écran des appels manqués 5/10, puis 8/10. Plus de 460 phrases, en deux passages, 66 cartes acceptées. Les dangers trouvés au second passage sont corrigés et couverts par des tests, mais Yann ne les a pas encore rejoués.

**Corrigé**

- La dictée en toutes lettres : heures, dates, minutes, euros, numéro de téléphone. « bloque demain de quatorze heures à seize heures » fermait à partir de 16h.
- Se reprendre dans la phrase : « à dix heures non attends onze heures », « de 14h à 16h non 17h », « annule Nora euh non Yvonne ».
- La durée dite est réservée (« ça va durer deux heures », « de 14h à 16h »), la carte montre l'heure de fin, et Veanio dit quand elle ne tient pas.
- Fermer exactement ce qui est dit : « lundi et mardi », « trois jours à partir de lundi », une carte par jour pour des demi-journées ou des jours séparés. Une heure mal comprise ne ferme plus la journée entière.
- Une phrase sans rapport ne complète plus une carte. « supprime la tâche » n'annule plus un client. « elle peut pas, elle voudrait plutôt mardi » déplace au lieu d'annuler.
- « nouveau client Nora 07 55… » quand une Nora existe : une nouvelle fiche, et c'est dit. Avant, l'ancienne était prise et le numéro perdu.
- « mercredi 14 janvier » quand le 14 est un jeudi : la question est posée.
- Les appels : « j'ai raté des appels », « rappelle le monsieur de tout à l'heure », « à quelle heure Nora a appelé », « j'ai rappelé Nora ».
- Après une carte : « non Rose », « non l'autre », « et Karim à 16h », « oui et préviens-le ». L'ancienne carte est retirée.
- Un prénom mal entendu (« Carime ») propose le plus proche. Jour férié, jour fermé et place prise sont dits avant l'accord. 9h15 est accepté.
- L'écran des appels sur téléphone : la liste d'abord, le nom, le numéro entier, « Rappeler » en grand, « Traité » visible ici et dans les messages.

**Refusé**

- « Combien de temps entre Nora et Rose » : plus tard. Yann l'accepte.
- Cacher la carte « Appel découverte » choisie par habitude : l'heure de fin la montre, et une carte se refuse.

**Décidé par Marco le 30 décembre**

- Les réglages des appels manqués sont réécrits en mots simples : plus de « Variables », « segment », « alphabet étendu », « ARCEP ».
- L'accueil dit « 39 € par mois, 100 SMS inclus » au lieu de « tout compris ».

**À décider par Marco**

- Les ronds de l'écran de l'assistant se chevauchent sur téléphone dès qu'on parle, et cachent « Messages ».
- Les autres points de la manche 1 ci-dessous attendent toujours.

**Reste à faire**

- Montrer dans les réglages le texte exact que reçoit la personne qui a appelé.
- Une nouvelle personne dictée en plusieurs fois : le nom, puis le numéro, puis le jour.
- Deux fiches au même nom : « Lequel ? » n'a pas d'issue ; proposer le numéro.
- « écris au 06 11 00 00 01 que… », « le numéro inconnu c'est Marcel Dubois ».
- « mets pas Karim, mets Rose jeudi à 9h », « non celui de Nora », « lundi alors, même heure ».
- « combien de temps dure une visite », « j'attaque à sept heures », « rallonge Karim d'une heure », « congés du 2 au 6 non au 8 ».
- Une adresse dans la phrase (« au 12 rue des Lilas ») est prise pour un nom.
- « Que sais-tu faire ? » donne des exemples de coiffure à un artisan.
- La pastille de la cloche ne baisse pas quand un appel est traité.
- De la manche 1 : la fiche compte « 1 annulation » contre la cliente quand c'est le salon qui annule ; « Durée et prix indiqués par le salon » sans prix rempli ; annuler sans prévenir.

### Manche 1, 29 décembre 2026 : Maëlle, coiffeuse

Assistant 3/10, puis 6/10 après une première série de corrections ; app 7/10, site 7/10. Plus de 300 phrases, en deux passages. La seconde série de corrections n'a pas encore été rejouée par elle.

**Corrigé**

- L'inverse de ce qui est dit : « ne mets pas », « annule pas », « évite de », « arrête de », et les questions prises pour des ordres.
- Le mauvais rendez-vous : le jour donné est respecté, « lequel ? » quand il y en a deux, « de 9h à 10h », « de lundi à vendredi », « avance de 30 minutes ».
- La mauvaise prestation, donc la mauvaise durée : le nom exact d'abord ; inconnue ou double, Veanio demande.
- Les dates et heures dites : « en huit », « jeudi de la semaine prochaine », « vendredi 8 », « le premier samedi de février », « quatorze heures trente », « moins dix », « après 17h », « en fin de matinée », « dans 2 heures ».
- La conversation : « oui » et « non » au clavier, « non plutôt 17h » remplace la carte, « laisse tomber » la retire, « la deuxième », « Martin », « plutôt une couleur ».
- Une nouvelle cliente et son rendez-vous en une phrase, une seule carte.
- La carte dit la vérité : personne ne sera prévenu sans e-mail, jour férié, déjà un rendez-vous ce jour-là, prix de départ manquant.
- « Je ferme à 16h » ne ferme plus toute la journée. Boutons à 44 pixels.

**Refusé**

- Annuler toute une journée d'un coup, écrire à toutes les clientes d'un coup : un par un, ou par une campagne. Maëlle l'accepte.
- L'orbe flottante : choix de Marco.

**À décider par Marco**

- Les mots de l'écran de l'assistant : « modules », « Modèles d'IA », « Automatisations » à côté de « Automatismes ».
- La page tarifs parle d'« une entreprise à devis » et ne liste pas ce que comprend l'abonnement.
- La page de réservation : quatre questions avant la première heure, et un décor qui remplit le premier écran.
