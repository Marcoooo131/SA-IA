import { typo } from "@/lib/typo";
// Questions fréquentes : page FAQ et accueil.
export const FAQ: { group: string; items: [string, string][] }[] = typo([
  { group: "Fonctionnement", items: [
    ["Mes clients doivent-ils créer un compte ?", "Non. Ils répondent aux questions, choisissent un créneau et laissent leurs coordonnées. Un lien personnel leur permet ensuite de reporter ou d'annuler."],
    ["Puis-je modifier les questions du parcours ?", "Oui : textes, icônes et caractère obligatoire depuis votre espace, avec un brouillon et une publication versionnée. Les demandes en cours restent sur la version qu'elles ont commencée."],
    ["Comment sont calculés les créneaux ?", "À partir des horaires de chaque collaborateur, de vos pauses, absences et jours fériés, du délai minimum et du temps de trajet entre deux rendez-vous. Un créneau réservé n'est plus proposé à personne d'autre."],
    ["Ma page va-t-elle ressembler à celle des autres ?", "Non. Elle commence dans l'ambiance de nuit de Veanio, à votre couleur. Ensuite, décrivez ce que vous voulez en une phrase et Veanio compose votre page, ou réglez tout vous-même : douze modèles, couleurs, photos, police et animations. Vous voyez le résultat en direct avant de l'enregistrer."],
    ["Mes clients peuvent-ils choisir l'employé ?", "Oui, si vous l'activez. Le client choisit la personne juste avant l'horaire, parmi celles qui font la prestation demandée. Le choix peut être facultatif ou obligatoire."],
    ["Puis-je faire des promotions ?", "Oui : un pourcentage, un montant en moins ou un prix spécial, sur les prestations et les dates de votre choix. Le nouveau prix s'affiche tout seul sur votre page, dans le formulaire et dans les emails, avec l'ancien prix barré."],
    ["Puis-je gérer les congés et les heures de mon équipe ?", "Oui, dans la rubrique Employés : congés, absences, heures supplémentaires et récapitulatif du mois pour votre comptable. Vos salariés font leurs demandes depuis leur accès, vous validez, et l'agenda se bloque tout seul. Veanio ne fait pas la paie."],
    ["L'assistant, qu'est-ce qu'il sait faire ?", "Il répond aux questions courantes sur votre agenda et vos clients (rendez-vous du jour, créneaux libres, clients pas revenus, annulations) et il prépare des rendez-vous ou des messages. Vous confirmez toujours avant que quelque chose parte. Il est compris dans l'abonnement, et vos questions restent sur nos serveurs."],
    ["Puis-je ouvrir exceptionnellement un dimanche ?", "Oui, dans Paramètres, Horaires : choisissez le jour, les heures et la personne. Vos clients peuvent réserver aussitôt, et vos horaires habituels ne changent pas."],
    ["J'ai plusieurs établissements : comment ça marche ?", "Vous les ouvrez avec la même connexion et passez de l'un à l'autre. Chaque lieu garde sa page, son équipe, ses clients et son propre abonnement."],
  ] },
  { group: "Appels manqués et SMS", items: [
    ["Comment Veanio sait-il qu'un appel n'a pas été pris ?", "Avec l'application Veanio, sur votre téléphone Android : elle repère l'appel manqué et envoie le SMS depuis votre numéro, même fermée. Sur iPhone ou sur une ligne fixe, vos appels sans réponse sont renvoyés vers un numéro Veanio, qui envoie le SMS. Dans les deux cas, vous gardez votre numéro."],
    ["La fonction est-elle disponible ?", "Oui, dès l'essai gratuit avec l'application Android : Menu, puis Réponse automatique aux appels manqués. Le numéro Veanio, pour iPhone et ligne fixe, est inclus dans l'abonnement. Une ligne de test permet d'essayer sans envoyer de SMS."],
    ["Un prospect peut-il recevoir plusieurs SMS ?", "Non : un seul SMS pour des appels rapprochés, un plafond par numéro sur 30 jours, jamais la nuit, jamais vers un numéro masqué, exclu, de démarchage, ni vers un client qui a déjà un rendez-vous ou qui a demandé à ne plus en recevoir. Depuis le SMS, l'appelant peut aussi simplement demander à être rappelé."],
    ["Combien coûtent les SMS ?", "Envoyés par l'application Android, ils partent avec votre forfait et n'utilisent aucun crédit. Pour les autres envois, l'abonnement inclut 100 SMS par mois ; au-delà, des packs prépayés (100 SMS pour 10 €, 500 pour 40 €). Un SMS simulé ou qui ne part pas ne consomme aucun crédit."],
  ] },
  { group: "Avec Planity", items: [
    ["J'utilise déjà Planity : Veanio sert à quoi ?", "Vous gardez Planity pour vos réservations. Veanio ajoute ce qui manque : la carte de fidélité dans Google Wallet, les relances SMS des clients qui ne reviennent pas, le SMS après un appel manqué et les avis. Activez le mode complément dans Paramètres › Planity : votre page Veanio renvoie alors vers Planity."],
    ["Mes rendez-vous Planity apparaissent-ils dans Veanio ?", "Oui, si vous transférez automatiquement les emails de réservation de Planity vers votre adresse Veanio : les rendez-vous s'ajoutent à votre agenda et vos clients à votre fichier."],
  ] },
  { group: "Données et sécurité", items: [
    ["Où sont hébergées les données ?", "Dans l'Union européenne. Les données de chaque entreprise sont isolées au niveau de la base de données elle-même."],
    ["Qui est responsable des données de mes clients ?", "Vous êtes responsable du traitement des données de vos clients ; Veanio agit comme sous-traitant, pour votre compte uniquement. Vos clients ne sont jamais contactés par Veanio pour autre chose que leur rendez-vous avec vous."],
    ["Les photos envoyées par les clients sont-elles protégées ?", "Elles sont accessibles uniquement à votre entreprise, et les images sont ré-encodées pour supprimer les métadonnées, dont la position GPS."],
  ] },
  { group: "Abonnement", items: [
    ["Y a-t-il un engagement ?", "Pas avec la formule mensuelle : vous résiliez à tout moment, avec effet à la fin du mois payé. La formule annuelle vous engage 12 mois, en échange d'une remise de 15 % (397,80 € par an au lieu de 468 €)."],
    ["Que deviennent mes rendez-vous si mon abonnement s'arrête ?", "Les rendez-vous déjà confirmés sont maintenus, avec leurs rappels. Seules les nouvelles réservations sont suspendues."],
  ] },
]);
