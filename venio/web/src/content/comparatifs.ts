// Pages comparatives (référencement). Uniquement des faits publics et vérifiables sur les autres solutions,
import { PRICE } from "@/lib/pricing";
import { typo } from "@/lib/typo";
// datés, sans dénigrement ; à relire à chaque changement de leurs offres.
export type Comparatif = {
  slug: string;
  other: string;
  title: string;
  description: string;
  h1: string;
  intro: string;
  checkedOn: string;
  rows: { label: string; veanio: string; other: string }[];
  chooseVeanio: string[];
  chooseOther: string[];
  faq: { q: string; a: string }[];
};

export const COMPARATIFS: Comparatif[] = typo([
  {
    slug: "alternative-planity",
    other: "Planity",
    title: "Alternative à Planity : prix affiché, 39 € par mois",
    description: "Veanio ou Planity ? Prix, métiers, SMS après appel manqué, avis, acomptes : le comparatif point par point, et comment utiliser les deux ensemble.",
    h1: "Une alternative à Planity, avec un prix affiché.",
    intro: "Planity est une plateforme de réservation reconnue dans la beauté et le bien-être. Veanio s'adresse aux indépendants qui veulent leur propre page de réservation, un prix connu d'avance et la récupération des appels manqués, y compris hors beauté.",
    checkedOn: "décembre 2026",
    rows: [
      { label: "Prix", veanio: `${PRICE.month}, affiché publiquement`, other: "Sur devis, communiqué par un conseiller" },
      { label: "Commission sur les rendez-vous", veanio: "Aucune", other: "Aucune annoncée" },
      { label: "Engagement", veanio: "Sans engagement", other: "Selon l'offre souscrite" },
      { label: "Essai gratuit", veanio: "14 jours, sans carte bancaire", other: "Selon conditions commerciales" },
      { label: "Métiers", veanio: "Beauté, artisans, garages, immobilier, déménagement, ménage, garde d'enfants, crèches, pet sitting", other: "Beauté et bien-être" },
      { label: "SMS automatique après un appel manqué", veanio: "Inclus", other: "Non proposé à notre connaissance" },
      { label: "Questions avant le rendez-vous", veanio: "Parcours personnalisable (photos, besoins, adresse)", other: "Selon la configuration" },
      { label: "Avis clients", veanio: "Avis vérifiés après chaque rendez-vous", other: "Avis sur la plateforme" },
      { label: "Acompte en ligne", veanio: "Oui, versé directement sur votre compte Stripe", other: "Oui, selon l'offre" },
    ],
    chooseVeanio: [
      "Vous voulez connaître le prix avant de parler à un commercial.",
      "Vous ratez des appels pendant vos prestations et voulez que ces clients réservent quand même.",
      "Votre activité n'est pas dans la beauté : artisan, garage, ménage, garde d'enfants…",
      "Vous préférez une page à votre nom plutôt qu'une place dans une grande vitrine.",
    ],
    chooseOther: [
      "Vous comptez sur la notoriété d'une grande plateforme beauté pour attirer de nouveaux clients.",
      "Vous avez besoin d'une caisse et d'outils de gestion de salon intégrés.",
    ],
    faq: [
      { q: "Puis-je passer de Planity à Veanio ?", a: "Oui. Créez votre espace Veanio, ajoutez vos prestations et vos horaires, puis remplacez votre lien de réservation sur votre fiche Google et vos réseaux sociaux. L'essai de 14 jours permet de tester avant d'arrêter votre ancienne solution." },
      { q: "Veanio prend-il une commission sur les acomptes ?", a: "Non. Les acomptes sont versés directement sur votre compte bancaire via Stripe ; seuls les frais de paiement Stripe s'appliquent." },
      { q: "Ces informations sur Planity sont-elles à jour ?", a: "Elles reprennent les informations publiques consultées en décembre 2026. Les offres évoluent : vérifiez toujours auprès de chaque éditeur." },
    ],
  },
  {
    slug: "veanio-vs-calendly",
    other: "Calendly",
    title: "Veanio ou Calendly : le comparatif pour indépendants",
    description: "Calendly planifie des réunions, Veanio les rendez-vous clients d'un salon ou d'un artisan : prestations, prix, SMS après appel manqué. Comparatif.",
    h1: "Veanio ou Calendly ?",
    intro: "Calendly est excellent pour planifier des réunions entre professionnels. Veanio est pensé pour les rendez-vous clients d'un indépendant : prestations avec prix et durée, questions avant le rendez-vous, rappels SMS et récupération des appels manqués.",
    checkedOn: "décembre 2026",
    rows: [
      { label: "Conçu pour", veanio: "Les rendez-vous clients des indépendants et TPE", other: "La planification de réunions" },
      { label: "Prix", veanio: PRICE.monthPerCompany, other: "Formule gratuite, puis abonnement facturé par utilisateur" },
      { label: "Prestations avec prix et durée", veanio: "Oui, présentées sur votre page", other: "Types de réunion avec durée" },
      { label: "SMS automatique après un appel manqué", veanio: "Inclus", other: "Non proposé à notre connaissance" },
      { label: "Rappel SMS la veille", veanio: "Inclus (100 SMS par mois)", other: "Selon la formule" },
      { label: "Questions avant le rendez-vous", veanio: "Parcours métier prêt à l'emploi (photos, adresse, besoin)", other: "Questions personnalisables" },
      { label: "Avis clients vérifiés", veanio: "Oui, avec note affichée sur votre page", other: "Non" },
      { label: "Fiches clients et liste d'attente", veanio: "Oui", other: "Non" },
      { label: "Langue et support", veanio: "Français, hébergement dans l'Union européenne", other: "Interface multilingue, éditeur américain" },
    ],
    chooseVeanio: [
      "Vos clients sont des particuliers qui réservent une prestation.",
      "Vous voulez un SMS automatique quand vous ratez un appel.",
      "Vous voulez des avis, des fiches clients et des acomptes au même endroit.",
    ],
    chooseOther: [
      "Vous planifiez surtout des réunions avec d'autres professionnels.",
      "Vous avez besoin d'intégrations avancées avec des outils de vente.",
    ],
    faq: [
      { q: "Veanio a-t-il une formule gratuite comme Calendly ?", a: "Non, mais l'essai dure 14 jours, sans carte bancaire. Seul le numéro Veanio pour les appels manqués est réservé à l'abonnement. Ensuite, une seule offre à 39 € par mois, sans engagement." },
      { q: "Veanio se synchronise-t-il avec Google Agenda ?", a: "Oui, par lien d'agenda. Les créneaux occupés de votre agenda Google, Apple ou Outlook se bloquent dans Veanio (seuls les horaires sont lus, jamais le contenu), et vous pouvez afficher vos rendez-vous Veanio dans votre agenda habituel." },
      { q: "Ces informations sur Calendly sont-elles à jour ?", a: "Elles reprennent les informations publiques consultées en décembre 2026. Les offres évoluent : vérifiez toujours auprès de chaque éditeur." },
    ],
  },
]);

export const comparatifBySlug = (slug: string) => COMPARATIFS.find((c) => c.slug === slug);
