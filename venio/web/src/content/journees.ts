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
];
