// Accueil au choix de chacun : chiffres affichés, blocs masqués et raccourcis. Enregistré par personne et par établissement.
export type Home = { stats: string[]; hidden: string[]; shortcuts: string[] };
export type StatKey = "new_requests" | "pending" | "to_answer" | "coming" | "bookings" | "new_clients" | "cancelled" | "no_show";
export const STATS: Record<StatKey, { label: string; href?: string; hot?: boolean; form?: boolean }> = {
  new_requests: { label: "Nouvelles demandes", href: "/app/dossiers?status=new", hot: true, form: true }, pending: { label: "Demandes en attente", href: "/app/dossiers", form: true },
  to_answer: { label: "Messages à traiter", href: "/app/messages", hot: true }, coming: { label: "Rendez-vous à venir", href: "/app/agenda" }, bookings: { label: "Réservations, 30 jours", href: "/app/agenda" },
  new_clients: { label: "Nouveaux clients, 30 jours", href: "/app/clients" }, cancelled: { label: "Annulations, 30 jours" }, no_show: { label: "Absences, 30 jours" },
};
export const DEFAULT_STATS: StatKey[] = ["new_requests", "pending", "bookings", "cancelled"];
export const SECTIONS = [["gain", "Ce que Veanio rapporte"], ["services", "État des services"], ["semaine", "Les sept prochains jours"], ["prochains", "Prochains rendez-vous"], ["demandes", "Nouvelles demandes"], ["activite", "Activité"], ["formulaire", "Votre formulaire"]] as const;
