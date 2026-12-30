// Métiers couverts : page Métiers et sélecteur de l'accueil. `metier` = code du modèle, repris par l'inscription (?metier=).
// Les questions et prestations ci-dessous sont celles des modèles métier réellement livrés
// (backend : venio/flows/templates.py). Aucun secteur n'est présenté sans modèle existant.
export type Sector = { id: string; name: string; who: string; questions: string[]; appointments: string; example: string; metier: string; short: string };

export const SECTORS: Sector[] = [
  {
    id: "artisans", short: "Artisans du bâtiment", metier: "renovation", name: "Artisans du bâtiment et de la rénovation",
    who: "Salle de bain, cuisine, menuiseries, isolation, rénovation.",
    questions: ["Quel est votre projet ?", "Quels travaux envisagez-vous ?", "Quelle est la surface approximative concernée ?", "Il s'agit d'une maison, d'un appartement, d'un local ?", "Le bâtiment a-t-il plus de 2 ans ?", "Quand souhaitez-vous réaliser les travaux ?", "Avez-vous des photos ?"],
    appointments: "Visite technique et devis sur place ; appel découverte si le client « se renseigne ».",
    example: "Les visites techniques ne sont fixées qu'avec des projets décrits, photos à l'appui, dans votre zone d'intervention.",
  },
  {
    id: "garages", short: "Garages", metier: "garage", name: "Garages et ateliers automobiles",
    who: "Entretien, diagnostic de panne, pneus, freins, climatisation, carrosserie.",
    questions: ["De quoi votre véhicule a-t-il besoin ?", "Décrivez ce que vous constatez (en cas de panne)", "Le véhicule peut-il rouler jusqu'au garage ?", "Quel est votre véhicule ?", "Kilométrage approximatif", "Pour quand ?"],
    appointments: "Rendez-vous atelier ; diagnostic en cas de panne ; appel conseil si le véhicule ne roule pas.",
    example: "L'atelier sait avant l'arrivée du véhicule s'il faut prévoir un diagnostic, et les véhicules immobilisés sont traités par téléphone.",
  },
  {
    id: "coiffure", short: "Coiffeurs", metier: "coiffure", name: "Salons de coiffure",
    who: "Coiffure femme, homme et enfant, couleur, mèches, coiffures de soirée.",
    questions: ["Quelle prestation souhaitez-vous ? (avec la durée et le prix de chacune)", "Quelle est la longueur de vos cheveux ?", "Est-ce votre première visite au salon ?", "Une photo d'inspiration ? (facultatif)", "Une précision ? (allergie, coiffeur préféré…)"],
    appointments: "Le client choisit lui-même sa prestation : le créneau proposé dure exactement le temps de la prestation, par pas de 15 minutes.",
    example: "Vos tarifs et durées sont affichés sur votre page, à vos couleurs, avec votre logo et une photo du salon.",
  },
  {
    id: "ongles", short: "Prothésistes ongulaires", metier: "ongles", name: "Prothésistes ongulaires",
    who: "Pose gel ou capsules, remplissage, vernis semi-permanent, dépose, manucure.",
    questions: ["Quelle prestation souhaitez-vous ? (avec la durée et le prix de chacune)", "Qu'avez-vous actuellement sur les ongles ?", "Souhaitez-vous une décoration ? (french, nail art)", "Une photo d'inspiration ? (facultatif)"],
    appointments: "Chaque prestation a sa durée : une pose complète bloque 2 h, un semi-permanent 45 min.",
    example: "Vous savez avant le rendez-vous s'il faut prévoir une dépose ou du nail art, photo d'inspiration à l'appui.",
  },
  {
    id: "menage", short: "Ménage à domicile", metier: "menage", name: "Ménage à domicile",
    who: "Femmes de ménage, aides ménagères, entreprises de ménage et de repassage.",
    questions: ["Quelle prestation souhaitez-vous ? (avec la durée et le prix de chacune)", "À quelle fréquence ?", "Quelle est la surface du logement ?", "Produits sur place ou à apporter ?", "Y a-t-il des animaux ?"],
    appointments: "Ménage de 2 à 5 heures, repassage, fin de bail, première visite du logement : chaque prestation bloque sa durée, trajet compris.",
    example: "Vous savez avant de venir la surface, la fréquence souhaitée, s'il faut apporter vos produits et comment accéder au logement.",
  },
  {
    id: "garde-enfants", short: "Baby-sitters", metier: "garde_enfants", name: "Baby-sitters et garde d'enfants",
    who: "Baby-sitters, nounous à domicile, gardes ponctuelles ou régulières.",
    questions: ["De quel type de garde avez-vous besoin ? (avec la durée et le prix)", "Combien d'enfants ?", "Quel âge ont-ils ?", "Garde ponctuelle ou régulière ?", "Des informations utiles pour la garde ?"],
    appointments: "Garde de 3 heures, sortie d'école, soirée, journée complète, rencontre avec la famille. Réservable tous les jours, soirées comprises.",
    example: "Avant la garde, vous connaissez le nombre et l'âge des enfants, les animaux et les consignes de la famille.",
  },
  {
    id: "creche", short: "Crèches", metier: "creche", name: "Crèches et micro-crèches",
    who: "Micro-crèches, crèches privées et associatives, multi-accueils.",
    questions: ["Quel rendez-vous souhaitez-vous ? (visite, inscription, adaptation, accueil occasionnel)", "Quel âge a votre enfant ?", "À partir de quand souhaitez-vous un accueil ?", "Quels jours ?", "Accueil régulier ou occasionnel ?"],
    appointments: "Visites de 45 min, rendez-vous d'inscription, premiers temps d'adaptation et demi-journées d'accueil occasionnel, en semaine.",
    example: "Avant la visite, vous connaissez l'âge de l'enfant, la date d'entrée et les jours souhaités : vous savez tout de suite si une place peut convenir.",
  },
  {
    id: "pet-sitting", short: "Pet sitters", metier: "pet_sitting", name: "Pet sitters et garde d'animaux",
    who: "Pet sitters, promeneurs de chiens, gardes d'animaux à domicile.",
    questions: ["Quelle prestation souhaitez-vous ? (avec la durée et le prix)", "Quel(s) animal(aux) faut-il garder ?", "Combien d'animaux ?", "Une fois, pendant les vacances ou chaque semaine ?", "Comment accéder au logement ?"],
    appointments: "Visites de 30 min ou 1 h, promenades, gardes en soirée et rencontre avec l'animal, tous les jours de 7 h à 21 h.",
    example: "Vous connaissez les animaux, la période et la remise des clés avant même la rencontre.",
  },
  {
    id: "bien-etre", short: "Bien-être et massage", metier: "bien_etre", name: "Bien-être et massage",
    who: "Praticiens en massage bien-être, réflexologie, soins du visage.",
    questions: ["Quelle séance souhaitez-vous ? (avec la durée et le prix de chacune)", "C'est pour vous, un cadeau, ou pour deux ?", "Quelle pression préférez-vous ?", "Est-ce votre première séance ici ?"],
    appointments: "Séances de 30 min à 1 h 30, réservées à la bonne durée, du lundi au samedi.",
    example: "Le formulaire ne demande rien sur la santé : ces informations se partagent de vive voix, pas sur un site.",
  },
  {
    id: "sport", short: "Coachs sportifs", metier: "sport", name: "Coachs sportifs et cours particuliers",
    who: "Coachs en salle ou à domicile, professeurs de yoga et de Pilates en cours particulier.",
    questions: ["Quelle séance souhaitez-vous ? (avec la durée et le prix de chacune)", "Quel est votre objectif ?", "Aujourd'hui, vous bougez souvent ?", "Une précision ? (matériel, date d'une course…)"],
    appointments: "Séance d'essai, en salle, en duo ou à domicile avec le trajet compté, tôt le matin comme en soirée.",
    example: "Vous arrivez à la séance d'essai en connaissant l'objectif et le rythme de la personne. Les cours collectifs ne sont pas gérés pour l'instant.",
  },
  {
    id: "coaching", short: "Coachs et consultants", metier: "coaching", name: "Coaching et accompagnement",
    who: "Coachs professionnels, consultants, accompagnement de carrière.",
    questions: ["Quel rendez-vous souhaitez-vous ? (avec la durée et le prix)", "Sur quoi souhaitez-vous avancer ?", "Avez-vous déjà été accompagné par un coach ?", "Qu'aimeriez-vous avoir changé dans trois mois ?"],
    appointments: "Appel découverte de 30 min, séances d'une heure en visio ou au cabinet, bilan d'une heure et demie.",
    example: "L'appel découverte se réserve seul, et vous connaissez déjà le sujet en décrochant.",
  },
  {
    id: "immobilier", short: "Agences immobilières", metier: "immobilier", name: "Agences immobilières",
    who: "Vente, mise en location, recherche d'un bien.",
    questions: ["Quel est votre projet ? (vendre, louer, acheter…)", "De quel type de bien s'agit-il ?", "Quelle est sa surface ?", "Combien de pièces ?", "Décrivez le bien recherché (achat, location)", "Dans quel délai ?"],
    appointments: "Estimation sur place pour une vente ou une mise en location ; rendez-vous en agence pour un achat ; appel si le projet est lointain.",
    example: "Les demandes d'estimation arrivent avec le type de bien et sa surface : le conseiller prépare ses références avant la visite.",
  },
  {
    id: "demenagement", short: "Déménageurs", metier: "demenagement", name: "Déménagement et services à domicile",
    who: "Déménageurs, et plus largement les services qui interviennent chez le client.",
    questions: ["Vous déménagez votre logement ou des locaux ?", "Quel est le logement de départ ?", "Surface, étage, ascenseur", "Où déménagez-vous ?", "À quelle date ? Est-elle flexible ?", "Services complémentaires (emballage, garde-meuble, piano…)"],
    appointments: "Visite d'estimation du volume ; estimation en visio pour les petits logements.",
    example: "Les petits volumes sont estimés en visio, les grands en visite : chaque déplacement compte.",
  },
  {
    id: "independants", short: "Autres indépendants", metier: "generique", name: "Indépendants et entreprises de services",
    who: "Consultants, cabinets, prestataires : toute activité qui commence par un premier rendez-vous.",
    questions: ["Quel est l'objet de votre demande ?", "Décrivez votre besoin en quelques mots", "Dans quel délai ?", "Documents utiles (facultatif)"],
    appointments: "Premier rendez-vous ; appel pour le suivi d'une demande en cours.",
    example: "Un parcours simple, que vous adaptez à votre métier : questions, conditions et prestations sont modifiables.",
  },
];

export const LANDING: Record<string, string> = {
  coiffure: "logiciel-rendez-vous-coiffeur", ongles: "logiciel-rendez-vous-prothesiste-ongulaire", artisans: "logiciel-rendez-vous-artisan",
  menage: "logiciel-reservation-menage-domicile", "garde-enfants": "logiciel-reservation-baby-sitter",
  creche: "logiciel-reservation-creche", "pet-sitting": "logiciel-reservation-pet-sitting", sport: "logiciel-rendez-vous-coach-sportif", "bien-etre": "logiciel-rendez-vous-massage",
  garages: "logiciel-rendez-vous-garage", demenagement: "logiciel-rendez-vous-demenageur", immobilier: "logiciel-rendez-vous-agence-immobiliere",
};
