// Rubriques de l'espace pro, rangées par usage. Une seule liste pour le menu, la barre du téléphone et la recherche.
import { CalendarDays, CreditCard, Gift, Headset, HeartHandshake, IdCard, Inbox, LayoutDashboard, MessageSquare, Palmtree, PhoneMissed, Send, Settings, Star, Store, Tag, UserRound, Users, Workflow, type LucideIcon } from "lucide-react";
import type { Me } from "@/components/AppShell";

export type NavItem = { href: string; label: string; Icon: LucideIcon; hint?: string };
export const NAV: { title: string | null; items: NavItem[] }[] = [
  { title: null, items: [
    { href: "/app", label: "Accueil", Icon: LayoutDashboard, hint: "tableau de bord aujourd'hui" }, { href: "/app/agenda", label: "Agenda", Icon: CalendarDays, hint: "rendez-vous planning" },
    { href: "/app/dossiers", label: "Demandes", Icon: Inbox, hint: "dossiers" }, { href: "/app/clients", label: "Clients", Icon: Users, hint: "fiches liste d'attente" }] },
  { title: "Échanges", items: [
    { href: "/app/appels", label: "Appels manqués", Icon: PhoneMissed, hint: "téléphone sms" }, { href: "/app/messages", label: "Messages", Icon: MessageSquare, hint: "sav" },
    { href: "/app/envois", label: "Envois", Icon: Send, hint: "sms emails rappels" }] },
  { title: "Ma vitrine", items: [
    { href: "/app/ma-page", label: "Ma page", Icon: Store, hint: "site photos couleurs studio" }, { href: "/app/promotions", label: "Promotions", Icon: Tag, hint: "remise offre" },
    { href: "/app/avis", label: "Avis", Icon: Star, hint: "notes" }, { href: "/app/fidelite", label: "Fidélité", Icon: Gift, hint: "cartes tampons" }, { href: "/app/parrainage", label: "Parrainage", Icon: HeartHandshake, hint: "code mois offert" }] },
  { title: "Entreprise", items: [
    { href: "/app/employes", label: "Employés", Icon: IdCard, hint: "équipe congés heures" }, { href: "/app/parcours", label: "Parcours", Icon: Workflow, hint: "questions formulaire" },
    { href: "/app/parametres", label: "Paramètres", Icon: Settings, hint: "horaires prestations" }] },
];
/** Hors menu principal : compte, abonnement et aide. */
export const ACCOUNT: NavItem[] = [
  { href: "/app/profil", label: "Mon profil", Icon: UserRound, hint: "nom mot de passe sécurité mouvement compte" }, { href: "/app/abonnement", label: "Abonnement", Icon: CreditCard, hint: "facture paiement carte" },
  { href: "/app/contact", label: "Contacter Veanio", Icon: Headset, hint: "aide support question" },
];
/** Raccourcis vers un réglage précis (recherche). */
export const DEEP: NavItem[] = [
  { href: "/app/agenda?nouveau=1", label: "Ajouter un rendez-vous", Icon: CalendarDays, hint: "nouveau créer" }, { href: "/app/parametres?onglet=horaires", label: "Mes horaires", Icon: Settings, hint: "ouverture" },
  { href: "/app/parametres?onglet=prestations", label: "Mes prestations et prix", Icon: Settings, hint: "tarifs services durée" }, { href: "/app/parametres?onglet=absences", label: "Bloquer une période", Icon: Palmtree, hint: "vacances absence fermeture" },
  { href: "/app/parametres?onglet=appels", label: "Régler les appels manqués", Icon: PhoneMissed, hint: "sms automatique" }, { href: "/app/parametres?onglet=acomptes", label: "Acomptes", Icon: CreditCard, hint: "stripe paiement" },
  { href: "/app/ma-page/studio", label: "Studio de ma page", Icon: Store, hint: "modèle couleurs photos" },
];
const EMPLOYEE: NavItem[] = [{ href: "/app/agenda", label: "Agenda", Icon: CalendarDays }, { href: "/app/mon-espace", label: "Congés et heures", Icon: Palmtree }];
// Complément Planity : la prise de rendez-vous se fait sur Planity, ces rubriques ne servent pas.
const PLANITY_HIDDEN = ["/app/dossiers", "/app/parcours"];

/** Rubriques ouvertes à cette personne. */
export function navFor(me: Me) {
  if (me.role === "employee") return [{ title: null, items: EMPLOYEE }];
  const planity = !!me.tenant.complement?.enabled;
  return NAV.map((g) => ({ ...g, items: g.items.filter((n) => !(planity && PLANITY_HIDDEN.includes(n.href)) && !(n.href === "/app/employes" && me.role === "member")) }));
}
/** Barre du bas, sur téléphone : quatre rubriques au plus, le reste dans Menu. */
export function tabsFor(me: Me): NavItem[] {
  if (me.role === "employee") return EMPLOYEE;
  const all = NAV.flatMap((g) => g.items), keep = me.tenant.complement?.enabled ? ["/app", "/app/agenda", "/app/fidelite", "/app/clients"] : ["/app", "/app/agenda", "/app/dossiers", "/app/clients"];
  return keep.map((h) => all.find((n) => n.href === h)!);
}
export const isOn = (href: string, path: string) => (href === "/app" ? path === "/app" : path === href || path.startsWith(`${href}/`) || (href === "/app/dossiers" && path === "/app/dossier"));
