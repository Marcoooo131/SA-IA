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

**Reste à faire**

- Après une carte : « non l'autre », « non Rose », « et Karim à 16h », « oui et préviens-la », « les deux », « aucun ».
- Une nouvelle cliente dictée en plusieurs fois : le nom, puis le numéro, puis le jour.
- « Je peux prendre quelqu'un à 10h demain ? », « combien de temps dure une couleur », « mets-moi une pause jeudi à 12h ».
- La fiche compte « 1 annulation » contre la cliente même quand c'est le salon qui annule.
- « Durée et prix indiqués par le salon » s'affiche quand aucun prix n'est rempli.
- Un prénom mal entendu (« Norra ») : proposer le plus proche.
- Annuler sans prévenir : aucun écran ne le permet.
