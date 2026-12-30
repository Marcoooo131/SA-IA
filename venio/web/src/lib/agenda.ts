// Agenda du pro : types renvoyés par /api/agenda et calculs d'affichage (heures locales, colonnes, remplissage).
import { abrege, type Priced } from "./format";
import type { Due, Extra } from "./extras";
import type { Promo } from "./promotions";

export type Client = { key: string | null; visits: number; no_shows: number; cancelled: number; last_visit: string | null; favorite: boolean };
export type Booking = {
  id: string; starts_at: string; ends_at: string; status: string; case_file_id: string | null; service_id?: string; resource_id?: string;
  resource_name: string; resource_color?: string | null; service_name: string; meeting_type: string | null; price_cents?: number | null; price_from?: boolean; promo?: Promo | null;
  first_name: string | null; last_name: string | null; phone: string | null; note?: string | null; location?: { line?: string; postal_code?: string; city?: string } | null;
  client?: Client | null; origin?: string | null; deposit?: { amount_cents: number; status: string } | null; external?: boolean; can_act?: boolean; staff_requested?: boolean; extras?: Extra[]; covered?: boolean; people?: { id: string; name: string }[];
};
export type Resource = { id: string; name: string; color: string | null; is_active: boolean; rules: { weekday: number; start: string; end: string }[]; special?: { day: string; start: string; end: string }[] };
/** Cette personne est sur ce rendez-vous, qu'elle le tienne ou qu'elle vienne en renfort. Sans personne : tout le monde. */
export const isOn = (b: Booking, who?: string | null) => !who || b.resource_id === who || !!b.people?.some((p) => p.id === who);
export type TimeOff = { id: string; resource_id: string | null; starts_at: string; ends_at: string; reason: string | null; booking_id?: string | null };
export type Agenda = { bookings: Booking[]; resources: Resource[]; time_off: TimeOff[]; holidays: string[] };
export type Detail = Booking & {
  email: string | null; client_note: string; spent_cents: number | null; answers: { question: string; display: string }[]; files: number;
  notes: { id: string; body: string; created_at: string; author: string | null }[];
  history: { id: string; starts_at: string; status: string; service_name: string; price_cents: number | null }[];
  reminder_at: string | null; manage_url: string | null; messages?: { id: string; label: string; channel: string; at: string; status: string; switch: boolean }[];
  offered?: Extra[]; pack?: { id: string; name: string; number: number; total: number; after: number } | null; missed?: { name: string; counted: boolean } | null; dues?: Due[]; client_id?: string | null;
};
export type Service = Priced & { id: string; name: string; meeting_type: string; is_active: boolean; resource_ids?: string[]; promo?: Promo | null; extras?: Extra[] | null };

const MIN = 60_000;
export const PALETTE = ["#2f6fed", "#e0663a", "#1f8a4c", "#9b51e0", "#d4a017", "#0e9aa7", "#c2185b", "#5d6d7e"];

// ----------------------------------------------------------------------------- heures locales de l'entreprise

function offset(tz: string, utc: number): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(utc)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utc;
}
/** Jour ISO + minutes depuis minuit (heure de l'entreprise) → instant. */
export function toInstant(day: string, minutes: number, tz: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  return new Date(guess - offset(tz, guess - offset(tz, guess)));
}
export const dayOf = (iso: string | Date, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));
export function minutesOf(iso: string | Date, tz: string): number {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso)).split(":").map(Number);
  return h * 60 + m;
}
export const hm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
export const fromHm = (s: string) => { const [h, m] = s.split(":").map(Number); return h * 60 + (m || 0); };
export const weekday = (day: string) => ((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
export function plusDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
export const monday = (day: string) => plusDays(day, 1 - weekday(day));
export function plusMonths(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}
const label = (day: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { ...o, timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
export const longDay = (day: string) => label(day, { weekday: "long", day: "numeric", month: "long" });
export const shortDay = (day: string) => abrege(label(day, { weekday: "short" })).replace(".", "");
export const monthName = (day: string) => label(day, { month: "long", year: "numeric" });
export function rangeLabel(a: string, b: string): string {
  if (a === b) return longDay(a);
  const same = a.slice(0, 7) === b.slice(0, 7), year = b.slice(0, 4) !== String(new Date().getFullYear());
  return `${label(a, same ? { day: "numeric" } : { day: "numeric", month: "short" })} – ${label(b, { day: "numeric", month: same ? "long" : "short", ...(year ? { year: "numeric" } : {}) })}`;
}
export function spanLabel(min: number): string {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return !h ? `${m} min` : m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

// ----------------------------------------------------------------------------- plages

export type Span = [number, number]; // minutes depuis minuit

/** Partie d'un intervalle qui tombe ce jour-là, en minutes. */
export function clip(startsAt: string, endsAt: string, day: string, tz: string): Span | null {
  const a = dayOf(startsAt, tz), b = dayOf(new Date(Date.parse(endsAt) - 1), tz);
  if (day < a || day > b) return null;
  const s = day === a ? minutesOf(startsAt, tz) : 0;
  const e = day === b ? minutesOf(new Date(Date.parse(endsAt) - MIN), tz) + 1 : 1440;
  return e > s ? [s, e] : null;
}
export function openSpans(r: Resource, day: string, holidays: string[]): Span[] {
  const special = (r.special ?? []).filter((x) => x.day === day);   // horaires exceptionnels : ils remplacent ceux du jour, même férié
  if (special.length) return special.map((x) => [fromHm(x.start), fromHm(x.end)] as Span);
  if (holidays.includes(day)) return [];
  const w = weekday(day);
  return r.rules.filter((x) => x.weekday === w).map((x) => [fromHm(x.start), fromHm(x.end)] as Span);
}
export function subtract(spans: Span[], cut: Span[]): Span[] {
  let out = spans;
  for (const [a, b] of cut) out = out.flatMap(([s, e]) => (b <= s || a >= e ? [[s, e] as Span] : ([[s, a], [b, e]] as Span[]).filter(([x, y]) => y > x)));
  return out;
}
const total = (spans: Span[]) => spans.reduce((n, [a, b]) => n + b - a, 0);
/** « Pose gel + Nail art » : ce qui est à faire, suppléments compris. */
export const serviceTitle = (b: Pick<Booking, "service_name" | "extras">) => [b.service_name, ...(b.extras ?? []).map((x) => x.name)].join(" + ");
export const LIVE = ["confirmed", "completed", "no_show"];

export type DayStats = { count: number; revenue: number; priced: boolean; open: number; booked: number; fill: number | null };
/** Chiffres d'un ou plusieurs jours pour les personnes affichées. */
export function stats(a: Agenda, days: string[], tz: string, who: string | null): DayStats {
  const people = a.resources.filter((r) => r.is_active && (!who || r.id === who));
  let open = 0, booked = 0, count = 0, revenue = 0, priced = false;
  for (const day of days) {
    const rows = a.bookings.filter((b) => ["confirmed", "completed"].includes(b.status) && dayOf(b.starts_at, tz) === day && (!who || b.resource_id === who));
    count += rows.length;
    for (const b of rows) if (b.price_cents != null && !b.covered) { revenue += b.price_cents; priced = true; }
    for (const r of people) {
      const off = a.time_off.filter((o) => !o.booking_id && (!o.resource_id || o.resource_id === r.id)).map((o) => clip(o.starts_at, o.ends_at, day, tz)).filter(Boolean) as Span[];
      const hours = subtract(openSpans(r, day, a.holidays), off);
      const mine = [...rows.filter((b) => b.resource_id === r.id), ...a.time_off.filter((o) => o.booking_id && o.resource_id === r.id)].map((b) => clip(b.starts_at, b.ends_at, day, tz)).filter(Boolean) as Span[];   // venir en renfort, c'est travailler
      open += total(hours);
      booked += total(hours) - total(subtract(hours, mine));
    }
  }
  return { count, revenue, priced, open, booked, fill: open ? Math.round((100 * booked) / open) : null };
}

/** Répartit les rendez-vous qui se chevauchent dans des couloirs côte à côte. */
export function lanes<T extends { span: Span }>(items: T[]): (T & { lane: number; of: number })[] {
  const sorted = [...items].sort((x, y) => x.span[0] - y.span[0] || y.span[1] - x.span[1]);
  const out: (T & { lane: number; of: number })[] = [];
  let group: (T & { lane: number; of: number })[] = [], ends: number[] = [], until = -1;
  const close = () => { for (const g of group) g.of = ends.length; out.push(...group); group = []; ends = []; };
  for (const it of sorted) {
    if (it.span[0] >= until) { close(); until = -1; }
    let lane = ends.findIndex((e) => e <= it.span[0]);
    if (lane < 0) { lane = ends.length; ends.push(0); }
    ends[lane] = it.span[1];
    until = Math.max(until, it.span[1]);
    group.push({ ...it, lane, of: 1 });
  }
  close();
  return out;
}

// ----------------------------------------------------------------------------- client et couleurs

export const clientName = (b: { first_name: string | null; last_name: string | null }) => [b.first_name, b.last_name].filter(Boolean).join(" ") || "Client";
export type Tag = { key: string; label: string; tone: "good" | "warning" | "accent" | "info" | "neutral" };
/** Ce qu'il faut savoir du client en un coup d'œil. */
export function clientTags(b: Booking): Tag[] {
  const out: Tag[] = [];
  const c = b.client;
  if (c) {
    if (c.favorite) out.push({ key: "favorite", label: "Favori", tone: "accent" });
    if (c.no_shows > 0) out.push({ key: "no_show", label: c.no_shows > 1 ? `${c.no_shows} absences` : "1 absence", tone: "warning" });
    if (c.visits === 0) out.push({ key: "new", label: "Nouveau client", tone: "info" });
    else if (c.visits >= 5) out.push({ key: "loyal", label: `Fidèle, ${c.visits} visites`, tone: "good" });
    else out.push({ key: "known", label: c.visits > 1 ? `${c.visits} visites` : "1 visite", tone: "neutral" });
  }
  if (b.deposit?.status === "paid" || b.deposit?.status === "kept") out.push({ key: "deposit", label: "Acompte payé", tone: "good" });
  if (b.staff_requested) out.push({ key: "asked", label: `Le client a choisi ${b.resource_name.split(" ")[0]}`, tone: "accent" });
  return out;
}
/** Chaque personne a toujours une couleur, même si aucune n'a été choisie. */
export function withColors(a: Agenda): Agenda {
  const color = new Map(a.resources.map((r, i) => [r.id, r.color ?? PALETTE[i % PALETTE.length]]));
  return { ...a, resources: a.resources.map((r) => ({ ...r, color: color.get(r.id)! })), bookings: a.bookings.map((b) => ({ ...b, resource_color: color.get(b.resource_id ?? "") ?? b.resource_color })) };
}
/** En équipe, la couleur dit « avec qui » ; seul, elle dit « quelle prestation ». */
export function colorOf(b: Booking, a: Agenda): string {
  if (b.external) return "#5d6d7e";
  if (a.resources.length > 1) return b.resource_color ?? "#5d6d7e";
  let h = 0;
  for (const ch of b.service_id ?? b.service_name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
export const ORIGIN: Record<string, string> = { manual: "Ajouté par vous", online: "Réservé en ligne", google: "Réservé depuis Google", instagram: "Réservé depuis Instagram", missed_call: "Récupéré après un appel manqué" };
export const smsHref = (phone: string, text: string) => `sms:${phone.replace(/[^\d+]/g, "")}?body=${encodeURIComponent(text)}`;
