// Employés : types renvoyés par /api/hr et libellés d'affichage.
import { plusDays, spanLabel } from "./agenda";
import { abrege } from "./format";

export type AbsenceType = "cp" | "rtt" | "recup" | "unpaid" | "sick" | "family" | "training" | "other";
export type Absence = { id: string; resource_id: string; name: string | null; type: AbsenceType; label: string; start_date: string; end_date: string; start_noon: boolean; end_noon: boolean;
  days: number; minutes: number; status: "pending" | "approved" | "refused" | "cancelled"; note: string | null; answer: string | null; created_at: string; bookings?: number };
export type Entry = { id: string; resource_id: string; name: string | null; day: string; kind: "overtime" | "recovered" | "paid"; label: string; minutes: number;
  status: "pending" | "approved" | "refused"; note: string | null; created_at: string };
export type Balance = { leave_allowance: number; leave_auto?: boolean; leave_adjust: number; leave_taken: number; leave_pending: number; leave_left: number; overtime_minutes: number };
export type Profile = { phone: string | null; contract_type: string | null; start_date: string | null; end_date: string | null; weekly_minutes: number | null; note: string | null;
  agenda_scope: "own" | "team"; public_visible: boolean; public_name: string };
export type Member = { id: string; name: string; job_title: string | null; color: string; is_active: boolean; email: string | null; access: "responsable" | "actif" | "invité" | null;
  upcoming: number; service_ids: string[]; profile: Profile; balance: Balance; today: { key: "present" | "off" | "absent"; label: string } };
export type StaffChoice = "off" | "optional" | "required";
export type Overview = { month: string; members: Member[]; services: { id: string; name: string }[]; absences: Absence[]; entries: Entry[];
  pending: { absences: Absence[]; entries: Entry[] }; days_off: Record<string, string[]>; holidays: string[]; period: { start: string; end: string };
  settings: { staff_choice: StaffChoice; leave_period_month: number } };
export type RecapRow = { id: string; name: string; job_title: string | null; contract: string; planned_minutes: number; absent_minutes: number; overtime_minutes: number;
  recovered_minutes: number; paid_minutes: number; worked_minutes: number; absences: Partial<Record<AbsenceType, number>> };
export type MovedBooking = { id: string; starts_at: string; service_name: string; first_name: string | null; last_name: string | null };
export type MySpace = { name: string; balance: Balance; period: { start: string; end: string }; rules: { weekday: number; start: string; end: string }[]; absences: Absence[]; entries: Entry[] };

export const TYPES: Record<AbsenceType, { label: string; short: string }> = {
  cp: { label: "Congés payés", short: "CP" }, rtt: { label: "RTT", short: "RTT" }, recup: { label: "Récupération", short: "RC" }, unpaid: { label: "Congé sans solde", short: "SS" },
  sick: { label: "Arrêt maladie", short: "AM" }, family: { label: "Événement familial", short: "EF" }, training: { label: "Formation", short: "FO" }, other: { label: "Autre absence", short: "AB" },
};
export const KINDS: Record<Entry["kind"], { label: string; sign: string; help: string }> = {
  overtime: { label: "Heures supplémentaires", sign: "+", help: "S'ajoutent au compteur." },
  recovered: { label: "Heures récupérées", sign: "−", help: "Repos pris en échange : à retirer du compteur." },
  paid: { label: "Heures payées", sign: "−", help: "Réglées sur la paie : à retirer du compteur." },
};
export const CONTRACTS: Record<string, string> = { cdi: "CDI", cdd: "CDD", apprentissage: "Apprentissage", stage: "Stage", interim: "Intérim", independant: "Indépendant", gerant: "Gérant", autre: "Autre" };
export const STATUS: Record<string, { label: string; tone: "good" | "warning" | "bad" | "neutral" }> = {
  pending: { label: "En attente", tone: "warning" }, approved: { label: "Validé", tone: "good" }, refused: { label: "Refusé", tone: "bad" }, cancelled: { label: "Annulé", tone: "neutral" },
};
export const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

const fmt = (day: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { ...o, timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
export const dayLabel = (day: string) => abrege(fmt(day, { weekday: "short", day: "numeric", month: "short" }));
export const dateLabel = (day: string) => fmt(day, { day: "numeric", month: "long", year: "numeric" });
export const monthLabel = (month: string) => fmt(`${month}-01`, { month: "long", year: "numeric" });
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}
export function monthDays(month: string): string[] {
  const out: string[] = [];
  for (let d = `${month}-01`; d.slice(0, 7) === month; d = plusDays(d, 1)) out.push(d);
  return out;
}
/** « 2,5 jours », « 1 jour ». */
export const daysLabel = (n: number) => `${String(n).replace(".", ",").replace("-", "−")} jour${Math.abs(n) >= 2 ? "s" : ""}`;
/** Compteur signé : « + 2 h 30 », « 0 h ». */
export const counterLabel = (min: number) => (min === 0 ? "0 h" : `${min > 0 ? "+" : "−"} ${spanLabel(Math.abs(min))}`);
export function periodLabel(a: Pick<Absence, "start_date" | "end_date" | "start_noon" | "end_noon">): string {
  if (a.start_date === a.end_date) return `${dayLabel(a.start_date)}${a.start_noon ? ", après-midi" : a.end_noon ? ", matin" : ""}`;
  return `${dayLabel(a.start_date)}${a.start_noon ? " (après-midi)" : ""} au ${dayLabel(a.end_date)}${a.end_noon ? " (midi)" : ""}`;
}
export const initials = (name: string) => name.split(/\s+/).map((w) => w.charAt(0)).join("").slice(0, 2).toUpperCase();
