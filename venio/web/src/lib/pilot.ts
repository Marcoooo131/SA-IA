// Pilotage de Veanio (back-office) : types et libellés de /api/crm/pilotage et /api/crm/social.
import type { BadgeTone } from "@/components/ui";
import { euros } from "./format";

export const CATEGORIES: Record<string, string> = { marketing: "Marketing", developpement: "Développement", outils: "Outils et hébergement", envois: "SMS et emails", deplacements: "Déplacements", administratif: "Administratif", autre: "Autre" };
export const CHANNELS: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook", google: "Google", bouche_a_oreille: "Bouche-à-oreille", terrain: "Terrain", parrainage: "Parrainage", vendeur: "Vendeurs", email: "E-mail", autre: "Autre" };
export const GOALS: Record<string, string> = { signups: "Nouveaux comptes", conversions: "Nouveaux abonnés", revenue: "CA encaissé (€)", posts: "Publications", followers_instagram: "Abonnés Instagram", followers_tiktok: "Abonnés TikTok" };
/** « Comment avez-vous connu Veanio ? » (inscription). */
export const SOURCES: [string, string][] = [["instagram", "Instagram"], ["tiktok", "TikTok"], ["facebook", "Facebook"], ["google", "Google"], ["bouche_a_oreille", "On m'en a parlé"], ["terrain", "Visite d'un commercial"], ["autre", "Autrement"]];

export type Member = { user_id: string; full_name: string };
export type Expense = { id: string; label: string; category: string; channel: string | null; amount_cents: number; recurrence: "once" | "monthly" | "yearly"; spent_on: string; ends_on: string | null; note: string | null };
export type Budget = {
  ready: boolean; month: string; today: string; charges_rate: number | null; mrr_cents: number; revenue_cents: number; spent_cents: number; charges_cents: number; result_cents: number;
  recurring_cents: number; marketing_cents: number; new_paying: number; cac_cents: number | null;
  categories: { key: string; label: string; spent_cents: number; budget_cents: number | null }[]; expenses: (Expense & { day: string })[];
  series: { month: string; forecast: boolean; revenue_cents: number; spent_cents: number; result_cents: number }[];
};
export type ContentStatus = "idee" | "a_faire" | "programme" | "publie";
export type Content = { id: string; title: string; channel: string; status: ContentStatus; planned_on: string | null; published_at: string | null; url: string | null; notes: string | null; assignee_id: string | null; assignee: string | null };
export type Acquisition = { channel: string | null; label: string; signups: number; paying: number; spent_cents: number; cost_cents: number | null };
export type TaskStatus = "idea" | "todo" | "doing" | "done";
export type Task = { id: string; area: "dev" | "action"; title: string; details: string | null; kind: "amelioration" | "nouveaute" | "bug"; status: TaskStatus; impact: number; effort: number; assignee_id: string | null; assignee: string | null; due_on: string | null; done_at: string | null; ticket_id: string | null; requested_by?: string | null };
export type Goal = { key: string; label: string; value: number; target: number; ratio: number; late: boolean; unit: "eur" | null };
export type Span = { followers: number | null; gained: number | null; views: number | null; reach: number | null; likes: number | null; comments: number | null; shares: number | null };
export type Network = {
  network: "instagram" | "tiktok"; configured: boolean; connected: boolean; can_publish: boolean; handle: string; url: string; synced_at: string | null; error: string | null; redirect_uri: string;
  current: Span & { posts: number }; previous: Span & { posts: number }; days: ({ day: string; source: string } & Omit<Span, "gained">)[];
  posts: { external_id: string; posted_at: string; kind: string | null; caption: string | null; url: string | null; views: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null; engagement: number | null }[];
  best: { day: string; slot: string; posts: number } | null;
};
type Brief = { id: string; name: string; city: string | null; vertical: string };
export type Week = {
  ready: boolean; week: string; end: string; label: string; current: boolean; today: string; text: string; history: { week: string; held_at: string | null }[];
  numbers: { key: string; label: string; unit: "eur" | null; value: number; previous: number }[];
  highlights: { tone: "good" | "bad" | "todo"; text: string; href: string }[];
  lists: { signups: Brief[]; conversions: Brief[]; cancellations: Brief[]; past_due: Brief[]; trials_ending: Brief[]; at_risk: (Brief & { reasons: string[] })[]; tickets: { id: string; name: string; subject: string }[]; tickets_received: number };
  social: { network: "instagram" | "tiktok"; current: Span; previous: Span; posts: number; top: { caption: string | null; url: string | null; views: number | null } | null }[];
  marketing: { published: number; done: Content[]; late: Content[]; next: Content[] };
  budget: { week_cents: number; month_cents: number; budget_cents: number | null; revenue_month_cents: number; over: { label: string; spent_cents: number; budget_cents: number }[]; lines: { label: string; category: string; amount_cents: number; day: string }[] };
  dev: { done: Task[]; doing: Task[]; bugs: Task[]; next: Task[] }; goals: Goal[]; actions: Task[]; meeting: { notes: string; held_at: string | null }; team: Member[];
};
export type Today = { ready: boolean; tickets: number; contents: number; actions: number; bugs: number; goals: Goal[]; goal_values: Record<string, number> };

export const CONTENT_STATUS: Record<ContentStatus, { label: string; tone: BadgeTone }> = { idee: { label: "Idée", tone: "neutral" }, a_faire: { label: "À faire", tone: "warning" }, programme: { label: "Programmé", tone: "info" }, publie: { label: "Publié", tone: "good" } };
export const TASK_STATUS: Record<TaskStatus, string> = { idea: "Idées", todo: "À faire", doing: "En cours", done: "En ligne" };
export const TASK_KIND: Record<Task["kind"], { label: string; tone: BadgeTone }> = { bug: { label: "Bug", tone: "bad" }, nouveaute: { label: "Nouveauté", tone: "accent" }, amelioration: { label: "Amélioration", tone: "info" } };

export const amount = (v: number, unit?: "eur" | null) => (unit === "eur" ? euros(v) : v.toLocaleString("fr-FR"));
export const signed = (v: number, unit?: "eur" | null) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${amount(Math.abs(v), unit)}`;
/** « 23 déc. » */
export const dayShort = (d: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d.slice(0, 10)}T12:00:00Z`));
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const weekday = (d: string) => (new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7;   // 0 = lundi

/** Idées de publications : sujets réels du produit, à tourner avec un téléphone. */
export const IDEAS: [string, string][] = [
  ["tiktok", "Combien d'appels manques-tu en une journée ? Compteur en direct chez un artisan"],
  ["instagram", "Avant, après : la page de réservation d'un salon refaite en 5 minutes"],
  ["tiktok", "POV : tu coupes des cheveux et le téléphone sonne pour la 4e fois"],
  ["instagram", "Carrousel : 5 phrases à mettre dans ta bio pour recevoir des rendez-vous"],
  ["tiktok", "Je laisse sonner un appel : regarde le SMS que reçoit le client"],
  ["instagram", "Interview d'un client : ce qui a changé depuis la réservation en ligne"],
  ["tiktok", "3 excuses entendues chez les pros pour ne pas passer à la réservation en ligne"],
  ["instagram", "Story sondage : tu réserves plutôt par téléphone ou en ligne ?"],
  ["tiktok", "Une journée à démarcher les commerces de la ville, sans filtre"],
  ["instagram", "Le QR code en vitrine : où le coller pour qu'il soit vraiment scanné"],
  ["tiktok", "On répond au commentaire le plus dur sur Veanio"],
  ["instagram", "Reel : les 10 modèles de page, une seconde chacun"],
  ["tiktok", "Combien coûte un rendez-vous oublié ? Le calcul en 20 secondes"],
  ["instagram", "Coulisses : comment on choisit la prochaine fonctionnalité"],
  ["tiktok", "Tuto 30 secondes : créer une promotion et la voir sur sa page"],
  ["instagram", "Carrousel : préparer son agenda avant les vacances scolaires"],
  ["facebook", "Question dans un groupe d'artisans : comment gérez-vous les appels pendant un chantier ?"],
  ["google", "Demander un avis Google à trois clients contents"],
  ["terrain", "Tournée : 10 salons du même quartier, une carte de visite à chacun"],
  ["email", "Message aux essais terminés : une question, pas une relance commerciale"],
];
