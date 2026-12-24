// Présentation officielle de Veanio : une seule source pour la page « À propos », l'accueil, llms.txt et les données
// structurées. Uniquement des faits vérifiables sur le site. À relire quand l'offre change.
import { PRICE } from "@/lib/pricing";
import { typo } from "@/lib/typo";

/** Dernière relecture du contenu des pages publiques (plan du site). À avancer quand les textes changent vraiment. */
export const CONTENT_UPDATED = "2026-12-24";

export const DEFINITION =
  "Veanio est un logiciel français de prise de rendez-vous en ligne pour les indépendants et les petites entreprises. " +
  "Quand vous ne pouvez pas décrocher, il envoie votre lien de réservation par SMS, prend le rendez-vous, le confirme et le rappelle la veille.";

/** Comptes officiels (pied de page, page « À propos », données structurées). */
export const SOCIALS = [
  { href: "https://www.instagram.com/veanio35/", label: "Instagram", handle: "@veanio35" },
  { href: "https://www.tiktok.com/@veanio588", label: "TikTok", handle: "@veanio588" },
];

export const FACTS: [string, string][] = typo([
  ["Service", "Logiciel de prise de rendez-vous en ligne, dans le navigateur et en application Android"],
  ["Pour qui", "Indépendants et petites entreprises qui travaillent sur rendez-vous"],
  ["Métiers", "Coiffeurs, barbiers, prothésistes ongulaires, artisans du bâtiment, garages, déménageurs, agences immobilières, ménage à domicile, baby-sitters, crèches, pet sitters, bien-être, coachs"],
  ["Prix", `${PRICE.monthPerCompany}, ou ${PRICE.annual}`],
  ["Essai gratuit", "14 jours, sans carte bancaire"],
  ["Engagement", "Aucun au mois ; 12 mois avec la formule annuelle"],
  ["SMS", "100 inclus chaque mois, puis packs prépayés"],
  ["Commission", "Aucune, ni sur les rendez-vous ni sur les acomptes (hors frais de paiement Stripe)"],
  ["Données", "Hébergées dans l'Union européenne"],
]);

export const DOES = typo([
  "Envoyer un SMS avec votre lien de réservation après un appel manqué",
  "Afficher une page de réservation à votre nom, avec vos prestations, vos prix et vos vrais créneaux libres",
  "Poser les questions utiles avant le rendez-vous, photos comprises",
  "Confirmer, rappeler la veille, et laisser le client reporter ou annuler seul",
  "Garder une fiche par client, une liste d'attente et une carte de fidélité",
  "Gérer l'agenda, les congés et les absences de votre équipe",
  "Encaisser un acompte à la réservation, versé sur votre compte Stripe",
  "Recueillir des avis de clients réellement venus",
]);
export const DOES_NOT = typo([
  "Répondre au téléphone de vive voix : Veanio recontacte par SMS",
  "Rédiger vos devis et vos factures, ni tenir votre caisse",
  "Établir les fiches de paie",
]);
export const DIFFERENT: [string, string][] = typo([
  ["L'appel manqué devient un rendez-vous", "La plupart des agendas en ligne attendent que le client trouve votre lien. Veanio le lui envoie quand il vient d'appeler."],
  ["Votre page, pas une vitrine partagée", "Vos clients arrivent sur une page à votre nom, à vos couleurs, sans concurrents affichés à côté."],
  ["Un prix affiché", "Une seule offre, par entreprise et non par utilisateur, connue avant de parler à qui que ce soit."],
  ["Au-delà de la beauté", "Un parcours prêt à l'emploi par métier : un garage, un plombier et une crèche ne posent pas les mêmes questions."],
  ["Seul, ou avec Planity", "Vous pouvez garder Planity pour réserver et utiliser Veanio pour les appels manqués, la fidélité et les avis."],
]);
export const NAME_NOTE =
  "Veanio s'écrit V-E-A-N-I-O, en un mot. Le service n'a aucun lien avec Venio (organisation d'événements), Velanio (mode) " +
  "ni avec la commune italienne de Veniano.";
