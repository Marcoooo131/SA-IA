// Journées d'exemple par métier, rejouées sur l'accueil. Noms et chiffres fictifs, annoncés comme tels à l'écran.
// Rendez-vous : [heure en minutes, client, prestation, minute à laquelle il a été pris (0 = déjà prévu)].
export type DayEvent = { at: number; kind: "missed" | "booked" | "review" | "cancelled" | "message" | "reminder"; title: string; text: string };
export type Day = { id: string; label: string; hello: string; stops: [number, string, string, number][]; events: DayEvent[]; gained: string };

export const DAYS: Day[] = [
  { id: "coiffure", label: "Coiffure", hello: "Bonjour Camille",
    stops: [[540, "Inès", "Coupe et brushing", 0], [660, "Hugo", "Coupe homme", 0], [750, "Manon", "Couleur", 610], [900, "Karim", "Coupe homme", 0], [1020, "Emma", "Balayage", 0], [1110, "Léa", "Coupe femme", 845]],
    events: [
      { at: 598, kind: "missed", title: "Appel manqué", text: "Vous coupez. Le SMS part avec le lien de réservation" }, { at: 610, kind: "booked", title: "Nouveau rendez-vous", text: "Manon, Couleur à 12:30" },
      { at: 735, kind: "review", title: "Avis 5 sur 5", text: "Inès : « Réservé en deux minutes. »" }, { at: 820, kind: "cancelled", title: "Rendez-vous annulé", text: "18:30 se libère, la liste d'attente est prévenue" },
      { at: 845, kind: "booked", title: "Nouveau rendez-vous", text: "Léa prend la place, Coupe femme à 18:30" }, { at: 985, kind: "message", title: "Message de Paul", text: "« Vous faites les cartes cadeaux ? »" }],
    gained: "Un appel manqué devenu une couleur, une annulation remplacée." },
  { id: "ongles", label: "Ongles", hello: "Bonjour Jade",
    stops: [[570, "Sofia", "Semi-permanent", 0], [660, "Clara", "Pose complète", 0], [840, "Nina", "Remplissage", 640], [930, "Lucie", "Nail art", 0], [1050, "Aya", "Dépose et soin", 905]],
    events: [
      { at: 622, kind: "missed", title: "Appel manqué", text: "Vous limez. Le SMS part avec le lien de réservation" }, { at: 640, kind: "booked", title: "Nouveau rendez-vous", text: "Nina, Remplissage à 14:00, photo d'inspiration jointe" },
      { at: 760, kind: "reminder", title: "Rappels envoyés", text: "Vos 4 clientes de demain sont prévenues" }, { at: 880, kind: "message", title: "Message d'Aya", text: "« Je peux venir pour une dépose ? »" },
      { at: 905, kind: "booked", title: "Nouveau rendez-vous", text: "Aya a réservé avec votre lien, 17:30" }, { at: 1000, kind: "review", title: "Avis 5 sur 5", text: "Clara : « Exactement la photo. »" }],
    gained: "Un appel et un message devenus deux rendez-vous." },
  { id: "artisans", label: "Artisan", hello: "Bonjour Marc",
    stops: [[540, "M. Royer", "Visite technique", 0], [660, "Mme Petit", "Appel découverte", 0], [840, "Famille Diaz", "Visite salle de bain", 0], [990, "Mme Morel", "Visite cuisine", 615]],
    events: [
      { at: 592, kind: "missed", title: "Appel manqué", text: "Vous êtes sur le chantier. Le SMS part avec le lien" }, { at: 615, kind: "booked", title: "Nouvelle demande", text: "Mme Morel, cuisine de 12 m², 3 photos, visite à 16:30" },
      { at: 720, kind: "missed", title: "Appel manqué", text: "Un numéro inconnu, le SMS part" }, { at: 742, kind: "message", title: "À rappeler", text: "« Fuite sous l'évier, plutôt en fin de journée »" },
      { at: 900, kind: "reminder", title: "Rappel envoyé", text: "M. Garnier confirme sa visite de demain" }],
    gained: "Deux appels manqués : une visite prise et une personne à rappeler." },
  { id: "garages", label: "Garage", hello: "Bonjour Sébastien",
    stops: [[540, "Mme Blanc", "Vidange", 0], [630, "M. Faure", "Diagnostic", 0], [720, "Julie", "Pneus hiver", 585], [840, "M. Leroy", "Freins", 0], [1020, "Amir", "Révision", 800]],
    events: [
      { at: 566, kind: "missed", title: "Appel manqué", text: "Vous êtes sous une voiture. Le SMS part avec le lien" }, { at: 585, kind: "booked", title: "Nouveau rendez-vous", text: "Julie, Pneus hiver à 12:00, modèle et kilométrage notés" },
      { at: 775, kind: "cancelled", title: "Rendez-vous annulé", text: "17:00 se libère, la liste d'attente est prévenue" }, { at: 800, kind: "booked", title: "Nouveau rendez-vous", text: "Amir prend la place, Révision à 17:00" },
      { at: 930, kind: "review", title: "Avis 5 sur 5", text: "Mme Blanc : « À l'heure et clair. »" }],
    gained: "Un appel manqué devenu un rendez-vous, une annulation remplacée." },
  { id: "menage", label: "Ménage", hello: "Bonjour Fatou",
    stops: [[540, "Mme Roy", "Ménage, 3 h", 0], [780, "M. Lopez", "Repassage", 0], [900, "Élodie", "Première visite", 655], [1020, "Mme Henry", "Ménage, 2 h", 0]],
    events: [
      { at: 630, kind: "missed", title: "Appel manqué", text: "Vous êtes chez Mme Roy. Le SMS part avec le lien" }, { at: 655, kind: "booked", title: "Nouveau rendez-vous", text: "Élodie, 65 m², un chat, première visite à 15:00" },
      { at: 765, kind: "message", title: "Message de Mme Henry", text: "« Les clés sont chez la gardienne. »" }, { at: 870, kind: "reminder", title: "Rappels envoyés", text: "Vos clients de demain sont prévenus" }],
    gained: "Un appel manqué devenu une première visite." },
  { id: "pet-sitting", label: "Pet sitting", hello: "Bonjour Tom",
    stops: [[540, "Oslo", "Promenade, 1 h", 0], [645, "Mimi et Plume", "Visite, 30 min", 0], [750, "Nala", "Rencontre", 640], [960, "Oslo", "Promenade, 1 h", 0], [1080, "Rex", "Garde du soir", 0]],
    events: [
      { at: 618, kind: "missed", title: "Appel manqué", text: "Vous promenez Oslo. Le SMS part avec le lien" }, { at: 640, kind: "booked", title: "Nouveau rendez-vous", text: "Nala, labrador de 2 ans, rencontre à 12:30" },
      { at: 800, kind: "review", title: "Avis 5 sur 5", text: "« Mes chats l'adorent. »" }, { at: 900, kind: "reminder", title: "Rappel envoyé", text: "La famille de Rex confirme pour ce soir" }],
    gained: "Un appel manqué devenu une rencontre." },
  { id: "bien-etre", label: "Bien-être", hello: "Bonjour Élise",
    stops: [[600, "Anne", "Massage, 1 h", 0], [720, "Yasmina", "Réflexologie", 0], [840, "Paul", "Massage, 1 h", 650], [960, "Claire et Zoé", "Massage en duo", 0], [1080, "Julien", "Dos et nuque", 875]],
    events: [
      { at: 628, kind: "missed", title: "Appel manqué", text: "Vous êtes en séance, téléphone coupé. Le SMS part avec le lien" }, { at: 650, kind: "booked", title: "Nouveau rendez-vous", text: "Paul, Massage à 14:00, un cadeau de sa sœur" },
      { at: 790, kind: "cancelled", title: "Rendez-vous annulé", text: "18:00 se libère, la liste d'attente est prévenue" }, { at: 875, kind: "booked", title: "Nouveau rendez-vous", text: "Julien prend la place, 18:00" }, { at: 1040, kind: "review", title: "Avis 5 sur 5", text: "Anne : « Une vraie parenthèse. »" }],
    gained: "Aucune séance interrompue, une place reprise." },
  { id: "sport", label: "Coach sportif", hello: "Bonjour Mehdi",
    stops: [[510, "Laura", "Séance en salle", 0], [630, "Damien", "À domicile", 0], [750, "Sarah", "Séance d'essai", 605], [1020, "Léo et Max", "Séance en duo", 0], [1110, "Nadia", "Pilates", 0]],
    events: [
      { at: 585, kind: "missed", title: "Appel manqué", text: "Vous comptez les répétitions. Le SMS part avec le lien" }, { at: 605, kind: "booked", title: "Nouveau rendez-vous", text: "Sarah, Séance d'essai à 12:30, veut préparer un 10 km" },
      { at: 860, kind: "message", title: "Message de Damien", text: "« On garde le même créneau mardi ? »" }, { at: 960, kind: "reminder", title: "Rappels envoyés", text: "Vos séances de demain sont confirmées" }],
    gained: "Un appel manqué devenu une séance d'essai." },
  { id: "coaching", label: "Coaching", hello: "Bonjour Hélène",
    stops: [[570, "Thomas", "Séance en visio", 0], [690, "Inès", "Appel découverte", 625], [840, "Marc", "Séance au cabinet", 0], [960, "Sophie", "Bilan", 0]],
    events: [
      { at: 602, kind: "missed", title: "Appel manqué", text: "Vous êtes en séance. Le SMS part avec le lien" }, { at: 625, kind: "booked", title: "Nouveau rendez-vous", text: "Inès, Appel découverte à 11:30, sujet : reconversion" },
      { at: 780, kind: "reminder", title: "Rappel envoyé", text: "Marc confirme sa séance de 14:00" }, { at: 930, kind: "review", title: "Avis 5 sur 5", text: "Thomas : « J'y vois clair. »" }],
    gained: "Un appel manqué devenu un appel découverte." },
  { id: "immobilier", label: "Agence immobilière", hello: "Bonjour Claire",
    stops: [[570, "Mme Vidal", "Rendez-vous en agence", 0], [690, "M. et Mme Duval", "Estimation", 0], [840, "M. Garnier", "Estimation", 625], [960, "Lina", "Appel avec un conseiller", 0], [1050, "M. Perrin", "Rendez-vous en agence", 0]],
    events: [
      { at: 602, kind: "missed", title: "Appel manqué", text: "Vous êtes en visite. Le SMS part avec le lien" }, { at: 625, kind: "booked", title: "Nouvelle demande", text: "M. Garnier vend un T3 de 68 m², estimation à 14:00" },
      { at: 780, kind: "reminder", title: "Rappel envoyé", text: "M. Perrin confirme son rendez-vous de 17:30" }, { at: 930, kind: "message", title: "Message de Lina", text: "« Je cherche un deux-pièces à louer. »" }],
    gained: "Un appel manqué devenu une estimation." },
];

// Journée à jouer (page Démo) : le visiteur agit à chaque heure. `lost` est la place qui se libère à 11 h.
export type Play = {
  id: string; pro: string; busy: string; caller: string; need: string; says: string; slots: [number, number, number]; qa: [string, string][]; notes: [string, string];
  stops: [number, string, string][]; lost: number; fill: [string, string, string]; back: [string, string][]; loyal: { name: string; line: string; gift: string };
};
export const PLAYS: Play[] = [
  { id: "coiffure", pro: "Camille", busy: "Vous êtes en pleine coupe, les mains prises.", caller: "Manon", need: "Couleur racines", says: "« Il vous reste une place aujourd'hui ? »", slots: [750, 840, 1080],
    qa: [["Longueur des cheveux", "Mi-longs"], ["Première visite", "Oui"], ["Photo d'inspiration", "1 photo"]], notes: ["Café sans sucre", "Préfère venir le mardi"],
    stops: [[540, "Inès", "Coupe et brushing"], [660, "Hugo", "Coupe homme"], [930, "Karim", "Coupe homme"], [1020, "Emma", "Balayage"]], lost: 930, fill: ["Léa", "Coupe femme", "Elle est sur la liste d'attente pour cet après-midi."],
    back: [["Sofia", "venue il y a 4 mois"], ["Marc", "venu il y a 5 mois"], ["Alice", "venue il y a 7 mois"]], loyal: { name: "Emma", line: "10e visite", gift: "Un soin offert" } },
  { id: "ongles", pro: "Jade", busy: "Vous êtes en pleine pose, limes en main.", caller: "Nina", need: "Remplissage gel", says: "« C'est pour un remplissage, vous avez quoi ? »", slots: [780, 840, 1080],
    qa: [["Sur les ongles", "Du gel"], ["Décoration", "French"], ["Photo d'inspiration", "2 photos"]], notes: ["Ongles courts, forme amande", "Aime les teintes nude"],
    stops: [[570, "Sofia", "Semi-permanent"], [660, "Clara", "Pose complète"], [930, "Lucie", "Nail art"], [1020, "Aya", "Dépose"]], lost: 930, fill: ["Mila", "Semi-permanent", "Elle attend une place cette semaine."],
    back: [["Jeanne", "venue il y a 9 semaines"], ["Fatou", "venue il y a 3 mois"], ["Lou", "venue il y a 4 mois"]], loyal: { name: "Aya", line: "10e visite", gift: "Une déco offerte" } },
  { id: "bien-etre", pro: "Élise", busy: "Vous êtes en séance, le téléphone est coupé.", caller: "Paul", need: "Massage relaxant, 1 h", says: "« Ma sœur m'a offert une séance… »", slots: [780, 840, 1110],
    qa: [["Pour qui", "Un cadeau"], ["Pression", "Moyenne"], ["Première séance", "Oui"]], notes: ["Aime le silence", "Bon cadeau de sa sœur"],
    stops: [[600, "Anne", "Massage, 1 h"], [690, "Yasmina", "Réflexologie"], [930, "Rémi", "Dos et nuque"], [1020, "Claire et Zoé", "Massage en duo"]], lost: 930, fill: ["Julien", "Dos et nuque", "Il est sur la liste d'attente depuis lundi."],
    back: [["Chloé", "venue il y a 3 mois"], ["Bruno", "venu il y a 5 mois"], ["Maud", "venue il y a 6 mois"]], loyal: { name: "Claire", line: "10e séance", gift: "30 minutes offertes" } },
  { id: "sport", pro: "Mehdi", busy: "Vous comptez les répétitions de Laura.", caller: "Sarah", need: "Séance d'essai", says: "« J'aimerais courir un 10 km au printemps. »", slots: [750, 840, 1125],
    qa: [["Objectif", "Préparer une course"], ["Aujourd'hui, elle bouge", "Une fois par semaine"], ["Précision", "10 km en avril"]], notes: ["Préfère l'extérieur", "Disponible tôt le matin"],
    stops: [[510, "Laura", "Séance en salle"], [630, "Damien", "À domicile"], [930, "Inès", "Yoga"], [1050, "Léo et Max", "Séance en duo"]], lost: 930, fill: ["Nadia", "Pilates", "Elle cherchait un créneau l'après-midi."],
    back: [["Victor", "venu il y a 6 semaines"], ["Élodie", "venue il y a 2 mois"], ["Sami", "venu il y a 3 mois"]], loyal: { name: "Léo", line: "10e séance", gift: "Une séance offerte" } },
  { id: "coaching", pro: "Hélène", busy: "Vous êtes en séance avec Thomas.", caller: "Inès", need: "Appel découverte", says: "« Je pense à changer de métier. »", slots: [690, 780, 1050],
    qa: [["Sujet", "Carrière, reconversion"], ["Déjà accompagnée", "Non"], ["Dans trois mois", "Avoir choisi ma voie"]], notes: ["Rappeler plutôt à midi", "Vient de la part de Marc"],
    stops: [[540, "Thomas", "Séance en visio"], [840, "Marc", "Séance au cabinet"], [930, "Olivier", "Séance en visio"], [1020, "Sophie", "Bilan"]], lost: 930, fill: ["Karine", "Séance en visio", "Elle voulait avancer sa séance."],
    back: [["Yann", "vu il y a 3 mois"], ["Laure", "vue il y a 4 mois"], ["Simon", "vu il y a 6 mois"]], loyal: { name: "Sophie", line: "10e séance", gift: "Un bilan offert" } },
  { id: "artisans", pro: "Marc", busy: "Vous êtes sur le chantier, perceuse en main.", caller: "Mme Morel", need: "Visite technique, cuisine", says: "« C'est pour refaire ma cuisine. »", slots: [750, 840, 1050],
    qa: [["Surface", "12 m²"], ["Logement", "Appartement de 1978"], ["Photos", "3 photos"]], notes: ["Se garer dans la cour", "Budget déjà validé"],
    stops: [[540, "M. Royer", "Visite technique"], [660, "Mme Petit", "Appel découverte"], [930, "M. Garnier", "Visite"], [1020, "Famille Diaz", "Visite salle de bain"]], lost: 930, fill: ["M. Colin", "Visite technique", "Il habite à dix minutes de votre visite de 17:00."],
    back: [["Mme Henry", "devis il y a 2 mois"], ["M. Bastien", "chantier il y a 1 an"], ["Mme Roche", "chantier il y a 2 ans"]], loyal: { name: "M. Royer", line: "10e point", gift: "50 € de remise" } },
  { id: "garages", pro: "Sébastien", busy: "Vous êtes sous une voiture.", caller: "Julie", need: "Pneus hiver", says: "« Je pars à la montagne samedi. »", slots: [720, 840, 1080],
    qa: [["Véhicule", "Clio 4, 2016"], ["Kilométrage", "86 000 km"], ["Le véhicule roule", "Oui"]], notes: ["Dépose les clés la veille", "Prévenir par SMS"],
    stops: [[540, "Mme Blanc", "Vidange"], [630, "M. Faure", "Diagnostic"], [930, "M. Leroy", "Freins"], [1020, "Mme Simon", "Climatisation"]], lost: 930, fill: ["Amir", "Révision", "Il peut déposer sa voiture dès midi."],
    back: [["Mme Lopez", "révision il y a 13 mois"], ["M. Morin", "vidange il y a 14 mois"], ["Mme Diallo", "pneus il y a 1 an"]], loyal: { name: "Mme Simon", line: "10e passage", gift: "Un lavage offert" } },
  { id: "menage", pro: "Fatou", busy: "Vous êtes chez Mme Roy, aspirateur en marche.", caller: "Élodie", need: "Première visite", says: "« Il me faudrait quelqu'un chaque semaine. »", slots: [750, 840, 1110],
    qa: [["Surface", "65 m²"], ["Fréquence", "Chaque semaine"], ["Animaux", "Un chat"]], notes: ["Clés chez la gardienne", "Produits écologiques"],
    stops: [[540, "Mme Roy", "Ménage, 3 h"], [780, "M. Lopez", "Repassage"], [930, "M. Klein", "Ménage, 2 h"], [1050, "Mme Henry", "Ménage, 2 h"]], lost: 930, fill: ["Mme Caron", "Ménage, 2 h", "Elle voulait un passage de plus cette semaine."],
    back: [["M. Weber", "dernière visite il y a 2 mois"], ["Mme Lang", "dernière visite il y a 3 mois"], ["M. Ortiz", "dernière visite il y a 5 mois"]], loyal: { name: "Mme Henry", line: "10e ménage", gift: "Une heure offerte" } },
  { id: "pet-sitting", pro: "Tom", busy: "Vous promenez Oslo, laisse en main.", caller: "Nala", need: "Rencontre", says: "« C'est pour une labrador de deux ans, pendant les vacances. »", slots: [750, 840, 1110],
    qa: [["Animal", "Labrador, 2 ans"], ["Période", "Plusieurs jours"], ["Clés", "Boîte à clés"]], notes: ["Tire en laisse", "Friandises autorisées"],
    stops: [[540, "Oslo", "Promenade, 1 h"], [645, "Mimi et Plume", "Visite, 30 min"], [930, "Filou", "Promenade"], [1020, "Rex", "Garde du soir"]], lost: 930, fill: ["Praline", "Visite, 30 min", "Sa famille cherchait une visite aujourd'hui."],
    back: [["Moka", "gardé il y a 3 mois"], ["Félix", "gardé il y a 5 mois"], ["Ruby", "gardée l'été dernier"]], loyal: { name: "Rex", line: "10e garde", gift: "Une promenade offerte" } },
  { id: "immobilier", pro: "Claire", busy: "Vous êtes en visite avec des acheteurs.", caller: "M. Garnier", need: "Estimation d'un T3", says: "« Je pense à vendre mon appartement. »", slots: [780, 840, 1080],
    qa: [["Projet", "Vendre un bien"], ["Le bien", "Appartement, 68 m²"], ["Délai", "Dans les 3 mois"]], notes: ["Interphone au nom de Vidal", "Joignable après 18 h"],
    stops: [[570, "Mme Vidal", "Rendez-vous en agence"], [690, "M. et Mme Duval", "Estimation"], [930, "Lina", "Appel avec un conseiller"], [1020, "M. Perrin", "Rendez-vous en agence"]], lost: 930, fill: ["Mme Costa", "Appel avec un conseiller", "Elle voulait un rendez-vous cette semaine."],
    back: [["M. Aubry", "estimation il y a 3 mois"], ["Mme Kaya", "estimation il y a 5 mois"], ["M. Lenoir", "rencontré il y a 7 mois"]], loyal: { name: "M. Perrin", line: "10e passage", gift: "Un diagnostic offert" } },
];
