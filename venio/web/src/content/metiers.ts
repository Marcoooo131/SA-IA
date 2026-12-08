// Pages d'atterrissage par métier (référencement) : une page = une recherche cible.
// Uniquement des fonctions réellement disponibles dans Veanio ; aucun avis ni chiffre inventé.
export type Metier = {
  slug: string;
  sector: string;            // ancre de /secteurs
  title: string;             // balise <title>
  description: string;       // meta description (≤ 160 caractères)
  keywords: string[];
  h1: string;
  intro: string;
  capture: { src: string; alt: string };
  benefits: { title: string; text: string }[];
  steps: string[];
  faq: { q: string; a: string }[];
};

const COMMON_FAQ = [
  { q: "Combien coûte Veanio ?", a: "Une seule offre à 39 € HT par mois et par entreprise, sans engagement, résiliable à tout moment. Les 14 premiers jours sont gratuits, sans carte bancaire." },
  { q: "Faut-il installer une application ?", a: "Non. Votre espace s'utilise depuis le navigateur de votre téléphone ou de votre ordinateur, et peut être ajouté à l'écran d'accueil comme une application. Vos clients réservent depuis un simple lien, sans compte à créer." },
  { q: "Où sont hébergées les données de mes clients ?", a: "Dans l'Union européenne. Chaque entreprise n'accède qu'à ses propres données, et vous pouvez les exporter ou les supprimer à tout moment." },
];

export const METIERS: Metier[] = [
  {
    slug: "logiciel-rendez-vous-coiffeur",
    sector: "coiffure",
    title: "Logiciel de prise de rendez-vous pour coiffeur : réservation en ligne",
    description: "Agenda et réservation en ligne pour salon de coiffure : vos clients choisissent la prestation, voient le prix et la durée, et réservent seuls. Essai gratuit 14 jours.",
    keywords: ["logiciel rendez-vous coiffeur", "réservation en ligne salon de coiffure", "agenda en ligne coiffure", "prise de rendez-vous coiffeur"],
    h1: "La réservation en ligne pour votre salon de coiffure.",
    intro: "Vos clients choisissent leur prestation, voient le prix et la durée, puis prennent un créneau libre. Vous coupez, Veanio répond.",
    capture: { src: "mobile-coiffure-prestations.jpg", alt: "Réservation en ligne d'un salon de coiffure sur téléphone : choix de la prestation avec durée et prix (données de démonstration)" },
    benefits: [
      { title: "Prestations, prix et durées", text: "Coupe, couleur, mèches, brushing : chaque prestation affiche sa durée et son prix, « à partir de » si besoin. Vous ajoutez les vôtres en quelques secondes." },
      { title: "Des créneaux de la bonne durée", text: "Une couleur bloque 1 h 30, une coupe homme 30 min : l'agenda ne propose que des créneaux où la prestation tient, tous les quarts d'heure." },
      { title: "Moins d'appels pendant les coupes", text: "Un appel manqué ? Le client reçoit un SMS avec votre lien de réservation et réserve seul, même le soir." },
      { title: "Votre page à votre image", text: "Logo, photo du salon, couleurs, horaires : votre page de réservation ressemble à votre salon, et se partage sur Instagram, Google ou par SMS." },
      { title: "Les bonnes infos avant le rendez-vous", text: "Longueur des cheveux, première visite, photo d'inspiration : vous savez quoi préparer avant que le client s'installe." },
      { title: "Confirmations et rappels", text: "Confirmation immédiate, rappel la veille et lien pour reporter : moins de rendez-vous oubliés." },
    ],
    steps: ["Choisissez « Salon de coiffure » à l'inscription : les prestations courantes sont déjà prêtes.", "Ajoutez vos prix, votre logo et une photo du salon.", "Partagez votre lien : bio Instagram, fiche Google, SMS."],
    faq: [
      { q: "Mes clients peuvent-ils choisir eux-mêmes la prestation ?", a: "Oui. La première question de la réservation liste vos prestations actives avec leur durée et leur prix. Le créneau proposé dure exactement le temps de la prestation choisie." },
      { q: "Puis-je masquer mes prix ?", a: "Oui, une case dans les réglages de votre page masque tous les prix. Les durées restent affichées." },
      ...COMMON_FAQ,
    ],
  },
  {
    slug: "logiciel-rendez-vous-prothesiste-ongulaire",
    sector: "ongles",
    title: "Logiciel de rendez-vous pour prothésiste ongulaire : réservation en ligne",
    description: "Réservation en ligne pour prothésiste ongulaire : pose gel, remplissage, semi-permanent avec prix et durée, photo d'inspiration, rappels. Essai gratuit 14 jours.",
    keywords: ["logiciel rendez-vous prothésiste ongulaire", "réservation en ligne onglerie", "prise de rendez-vous ongles", "agenda prothésiste ongulaire"],
    h1: "Vos rendez-vous ongles réservés en ligne, sans répondre aux messages.",
    intro: "Pose complète, remplissage, semi-permanent : vos clientes choisissent, voient le prix et la durée, et réservent le créneau qui tient vraiment.",
    capture: { src: "mobile-ongles-prestations.jpg", alt: "Réservation en ligne d'une prothésiste ongulaire sur téléphone : prestations avec durée et prix (données de démonstration)" },
    benefits: [
      { title: "Chaque prestation a sa durée", text: "Une pose complète bloque 2 h, un semi-permanent 45 min : plus de créneau trop court ni de journée qui déborde." },
      { title: "Dépose à prévoir ? Vous le savez", text: "Avant de réserver, la cliente indique ce qu'elle a sur les ongles : rien, du semi-permanent, du gel ou des capsules." },
      { title: "Photo d'inspiration", text: "Forme, couleur, nail art : la cliente joint sa photo d'inspiration à la réservation." },
      { title: "Fini les DM pour un créneau", text: "Votre lien dans la bio Instagram ou TikTok suffit : la cliente voit vos disponibilités et réserve seule." },
      { title: "Votre page, votre style", text: "Logo, photo, couleurs et tarifs : une page de réservation à votre image, prête en quelques minutes." },
      { title: "Rappels automatiques", text: "Confirmation, rappel la veille et lien pour reporter : moins de rendez-vous manqués." },
    ],
    steps: ["Choisissez « Prothésiste ongulaire » à l'inscription : pose, remplissage, semi-permanent et dépose sont déjà prêts.", "Ajoutez vos tarifs, votre logo et une photo.", "Mettez votre lien dans votre bio Instagram ou TikTok."],
    faq: [
      { q: "La cliente peut-elle envoyer une photo d'inspiration ?", a: "Oui, la réservation propose de joindre jusqu'à 3 photos. Vous les retrouvez dans le dossier du rendez-vous." },
      { q: "Puis-je ajouter mes propres prestations ?", a: "Oui : nom, durée et prix, depuis les paramètres. La nouvelle prestation est proposée tout de suite à vos clientes." },
      ...COMMON_FAQ,
    ],
  },
  {
    slug: "logiciel-rendez-vous-artisan",
    sector: "artisans",
    title: "Logiciel de prise de rendez-vous pour artisan : devis et visites techniques",
    description: "Prise de rendez-vous en ligne pour artisans du bâtiment : le client décrit son projet, ajoute ses photos et réserve une visite. SMS après appel manqué. Essai gratuit.",
    keywords: ["logiciel rendez-vous artisan", "prise de rendez-vous artisan bâtiment", "agenda en ligne artisan", "rendez-vous devis en ligne"],
    h1: "Des rendez-vous de devis qualifiés, même quand vous êtes sur le chantier.",
    intro: "Le client décrit son projet, ajoute ses photos et choisit un créneau libre. Vous arrivez au rendez-vous en sachant déjà ce qu'il veut.",
    capture: { src: "mobile-photos.jpg", alt: "Parcours de réservation d'un artisan sur téléphone : le client ajoute des photos de son projet (données de démonstration)" },
    benefits: [
      { title: "Un dossier avant le déplacement", text: "Type de travaux, surface, délai, budget indicatif, photos : tout arrive dans un dossier clair avant la visite." },
      { title: "Les appels manqués rattrapés", text: "Sur le chantier, vous ne pouvez pas décrocher. Le client reçoit un SMS avec votre lien et réserve sa visite seul." },
      { title: "Des créneaux réellement libres", text: "Vos horaires, vos absences et le temps de trajet sont pris en compte : pas de double réservation." },
      { title: "Questions adaptées à votre métier", text: "Rénovation, salle de bain, cuisine, électricité : vous modifiez les questions sans rien coder." },
      { title: "Confirmations et rappels", text: "Le client reçoit une confirmation et un rappel la veille, avec un lien pour reporter." },
      { title: "Sur votre téléphone", text: "Agenda, dossiers et demandes : tout se gère depuis le téléphone, entre deux chantiers." },
    ],
    steps: ["Choisissez votre métier à l'inscription : le parcours de questions est prêt.", "Réglez vos horaires et vos zones d'intervention.", "Partagez votre lien et activez le SMS après appel manqué."],
    faq: [
      { q: "Le client peut-il envoyer des photos de son chantier ?", a: "Oui, le parcours propose de joindre des photos ou documents. Ils sont rangés dans le dossier du rendez-vous." },
      { q: "Puis-je modifier les questions posées ?", a: "Oui. Le modèle livré est un point de départ : vous changez les questions, les choix proposés et les conditions depuis votre espace." },
      ...COMMON_FAQ,
    ],
  },
  {
    slug: "sms-appel-manque",
    sector: "artisans",
    title: "SMS automatique après un appel manqué : ne perdez plus de clients",
    description: "Un appel sans réponse ? Veanio envoie un SMS avec votre lien de réservation : le client choisit un nouveau projet, un rendez-vous ou un rappel. Essai gratuit 14 jours.",
    keywords: ["SMS appel manqué", "réponse automatique appel manqué", "SMS automatique appel en absence", "appel manqué client perdu"],
    h1: "Un appel manqué n'est plus un client perdu.",
    intro: "Quand vous ne pouvez pas décrocher, l'appelant reçoit un SMS avec votre lien. Il réserve seul, ou demande à être rappelé.",
    capture: { src: "mobile-lien-sms.jpg", alt: "Page ouverte depuis le SMS après un appel manqué : nouveau projet, rendez-vous existant ou être rappelé (données de démonstration)" },
    benefits: [
      { title: "Un SMS dans la minute", text: "L'appelant reçoit un message court avec votre lien de réservation, pendant qu'il pense encore à vous." },
      { title: "Trois choix simples", text: "Nouveau projet, question sur un rendez-vous existant, ou demande de rappel : chaque demande arrive au bon endroit." },
      { title: "Filtrage des appels", text: "Démarchage, appels raccrochés aussitôt, clients ayant déjà un rendez-vous : les règles évitent les SMS inutiles." },
      { title: "Vos horaires respectés", text: "Hors de vos horaires, aucun SMS n'est envoyé : vous choisissez quand Veanio répond pour vous." },
      { title: "Suivi des appels récupérés", text: "Appels manqués, SMS envoyés, rendez-vous obtenus : vous voyez ce que la fonction vous rapporte." },
      { title: "Avec votre numéro actuel", text: "Vous gardez votre numéro : un renvoi d'appel sur non-réponse ou une application sur votre téléphone Android suffit." },
    ],
    steps: ["Créez votre espace et votre page de réservation.", "Activez le renvoi des appels sans réponse, ou l'application sur votre téléphone Android.", "Personnalisez le SMS et vos horaires."],
    faq: [
      { q: "Est-ce que je garde mon numéro de téléphone ?", a: "Oui. Vos clients appellent toujours votre numéro habituel. Seuls les appels sans réponse déclenchent le SMS." },
      { q: "Le SMS part-il pour chaque appel ?", a: "Non. Des règles évitent les envois inutiles : numéros de démarchage, appels raccrochés aussitôt, clients ayant déjà un rendez-vous à venir, appels hors de vos horaires." },
      ...COMMON_FAQ,
    ],
  },
];

export const metierBySlug = (slug: string) => METIERS.find((m) => m.slug === slug);
