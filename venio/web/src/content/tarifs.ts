import { PRICE } from "@/lib/pricing";

// Questions de la page Tarifs.
export const PRICING_FAQ: [string, string][] = [
  ["Le prix est-il par utilisateur ?", "Non : par entreprise, quelle que soit la taille de l'équipe. Chaque salarié peut avoir son propre accès à son agenda, sans supplément."],
  ["Faut-il une carte bancaire pour l'essai ?", "Non. Si vous vous abonnez pendant l'essai, la carte est enregistrée et le premier prélèvement a lieu à la fin de l'essai."],
  ["Tout est-il disponible pendant l'essai ?", "Votre page, l'agenda, les rappels, la fidélité et les avis, oui. Le numéro Veanio qui reçoit vos appels sans réponse vous est attribué à l'abonnement ; en attendant, une ligne de test permet de voir le résultat sans envoyer de SMS."],
  ["Que se passe-t-il si je ne m'abonne pas à la fin de l'essai ?", "Votre page cesse d'accepter de nouvelles réservations, vos données restent consultables. Vous pouvez souscrire à tout moment pour la réactiver."],
  ["Puis-je passer à l'annuel ou résilier ?", "Oui, depuis votre espace. L'annuel vous engage 12 mois avec 15 % de remise ; la formule mensuelle se résilie à tout moment. La résiliation prend effet à la fin de la période déjà payée, sans frais."],
  ["Combien coûtent les SMS ?", "100 SMS sont inclus chaque mois. Au-delà, des packs prépayés (100 SMS pour 10 €, 500 pour 40 €) : jamais de facturation surprise."],
  ["Les prix sont-ils TTC ?", PRICE.faqTtc],
  ["Combien coûte l'annuel ?", `${PRICE.annual} : 15 % de remise en échange d'un engagement de 12 mois.`],
];
