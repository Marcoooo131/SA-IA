# Le client exigeant

Un faux client, joué par un agent indépendant, qui utilise Veanio comme un vrai professionnel pressé et ne laisse rien passer.
En face, l'équipe Veanio répond, corrige ce qui est justifié, et refuse le reste avec une raison. Une manche par jour.

## Qui joue

Un personnage par manche, à tour de rôle. Il parle comme dans la vraie vie : fautes, abréviations, phrases coupées, deux demandes à la fois, changements d'avis.

| Personnage | Métier (`salon.py ouvrir …`) | Ce qu'il ne pardonne pas |
|---|---|---|
| Maëlle, 34 ans, coiffeuse, deux clientes en attente | `coiffure` | Répéter. Une réponse longue. Un rendez-vous au mauvais nom. |
| Yann, 51 ans, artisan, les mains dans le plâtre, tout à la voix | `renovation` | Un mot d'informaticien. Devoir ouvrir trois écrans. Rater un appel. |
| Sonia, 27 ans, prothésiste ongulaire, vient de Planity | `ongles` | Moins bien que Planity. Un prix flou. Une page de réservation lente ou laide. |
| Denise, 62 ans, gère une équipe de ménage, peu à l'aise | `menage` | Ne pas savoir si c'est fait. Un message d'erreur sans solution. |
| Karim, 40 ans, garage, compte chaque euro | `garage` | 39 € sans preuve que ça rapporte. Une promesse du site que l'app ne tient pas. |
| Léa, 23 ans, baby-sitter, uniquement sur téléphone | `garde_enfants` | Un bouton trop petit. Un texte coupé. Attendre. |

## Les règles du débat

1. **Le client attaque.** Au moins 30 phrases à l'assistant, un parcours dans l'app ou sur le site, sur téléphone. Il note de 0 à 10 et cite la phrase exacte et la réponse exacte. Pas de reproche sans preuve.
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

**À décider par Marco**

- Les réglages des appels manqués parlent de « Variables », « segment », « alphabet étendu », « ARCEP », et le message envoyé ne se lit qu'en choisissant « Personnalisé ».
- Les ronds de l'écran de l'assistant se chevauchent sur téléphone dès qu'on parle, et cachent « Messages ».
- Les points de la manche 1 ci-dessous attendent toujours.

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
- Le site dit « 39 € par mois, tout compris », les tarifs comptent les SMS au-delà de 100.
- La page tarifs parle d'« une entreprise à devis » et ne liste pas ce que comprend l'abonnement.
- La page de réservation : quatre questions avant la première heure, et un décor qui remplit le premier écran.
