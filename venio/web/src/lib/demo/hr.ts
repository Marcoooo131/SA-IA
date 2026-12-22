// Employés en démonstration : mêmes règles que backend/venio/modules/employees.py, sans envoi d'e-mail.
import type { ApiError } from "../api";
import { type Absence, type Entry, KINDS, type Member, type Profile, TYPES, monthDays } from "../hr";
import type { Tenant } from "./server";
import { isHoliday, localDate, plusDays, zonedToUtc } from "./slots";

type StoredProfile = Profile & { leave_allowance: number | null; leave_adjust: number; leave_adjust_period: string | null };
type StoredAbsence = Omit<Absence, "name" | "label" | "bookings"> & { time_off_id: string | null };
export type HrStore = { profiles: Record<string, StoredProfile>; absences: StoredAbsence[]; entries: Omit<Entry, "name" | "label">[] };
type Req = { body: unknown; query: URLSearchParams };
type On<DB> = (method: string, path: string, h: (db: DB, req: Req & Record<string, never>, params: string[]) => unknown) => void;

const uuid = () => crypto.randomUUID();
const BLANK: StoredProfile = { phone: null, contract_type: null, start_date: null, end_date: null, weekly_minutes: null, note: null, agenda_scope: "own", public_visible: true, public_name: "",
  leave_allowance: null, leave_adjust: 0, leave_adjust_period: null };
const min = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const wd = (d: string) => ((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

export function registerHr<DB>(on: unknown, h: { auth: (db: DB) => { t: Tenant }; err: (s: number, c: string, m: string) => ApiError; teamView: (t: Tenant) => { members: unknown[]; services: { id: string; name: string }[] } }) {
  const add = on as On<DB>;
  const hr = (t: Tenant) => (t.hr ??= { profiles: {}, absences: [], entries: [] });
  const today = (t: Tenant) => localDate(Date.now(), t.timezone);
  const prof = (t: Tenant, id: string) => hr(t).profiles[id] ?? BLANK;
  const person = (t: Tenant, id: string) => { const r = t.resources.find((x) => x.id === id); if (!r) throw h.err(404, "not_found", "Employé introuvable."); return r; };
  const spans = (t: Tenant, id: string, d: string) => (isHoliday(t.holidays_country, d) ? [] : person(t, id).rules.filter((r) => r.weekday === wd(d)).map((r) => [min(r.start_time), min(r.end_time)]));
  const period = (t: Tenant) => {
    const m = t.settings.leave_period_month ?? 6, d = today(t), y = Number(d.slice(0, 4)) - (Number(d.slice(5, 7)) >= m ? 0 : 1), mm = String(m).padStart(2, "0");
    return { start: `${y}-${mm}-01`, end: plusDays(`${y + 1}-${mm}-01`, -1) };
  };
  type Range = Pick<Absence, "start_date" | "end_date" | "start_noon" | "end_noon">;
  const cut = (a: Range, d: string) => [d === a.start_date && a.start_noon ? 780 : 0, d === a.end_date && a.end_noon ? 780 : 1440];
  const measure = (t: Tenant, id: string, a: Range, first = a.start_date, last = a.end_date) => {
    let days = 0, minutes = 0;
    for (let d = a.start_date > first ? a.start_date : first; d <= a.end_date && d <= last; d = plusDays(d, 1)) {
      const s = spans(t, id, d), [x, y] = cut(a, d);
      if (!s.length) continue;
      const away = s.reduce((n, [p, q]) => n + Math.max(0, Math.min(q, y) - Math.max(p, x)), 0);
      if (!away) continue;
      days += x === 0 && y === 1440 ? 1 : 0.5;
      minutes += away;
    }
    return { days, minutes };
  };
  const bounds = (t: Tenant, a: Range) => [zonedToUtc(a.start_date, a.start_noon ? "13:00" : "00:00", t.timezone), a.end_noon ? zonedToUtc(a.end_date, "13:00", t.timezone) : zonedToUtc(plusDays(a.end_date, 1), "00:00", t.timezone)];
  const name = (t: Tenant, id: string) => t.resources.find((r) => r.id === id)?.name ?? null;
  const absence = (t: Tenant, a: StoredAbsence): Absence => ({ ...a, name: name(t, a.resource_id), label: TYPES[a.type].label });
  const entry = (t: Tenant, w: HrStore["entries"][number]): Entry => ({ ...w, name: name(t, w.resource_id), label: KINDS[w.kind].label });
  const affected = (t: Tenant, a: StoredAbsence) => {
    const [x, y] = bounds(t, a);
    return t.bookings.filter((b) => b.resource_id === a.resource_id && b.status === "confirmed" && b.starts_at < y && b.ends_at > x && b.ends_at > Date.now()).map((b) => {
      const c = t.contacts.find((k) => k.id === t.cases.find((f) => f.id === b.case_file_id)?.contact_id);
      return { id: b.id, starts_at: new Date(b.starts_at).toISOString(), service_name: t.services.find((s) => s.id === b.service_id)?.name ?? "", first_name: c?.first_name ?? null, last_name: c?.last_name ?? null };
    });
  };
  const balance = (t: Tenant, id: string) => {
    const p = prof(t, id), per = period(t), s = hr(t), mine = s.absences.filter((a) => a.resource_id === id), cp = mine.filter((a) => a.type === "cp" && a.start_date >= per.start && a.start_date <= per.end);
    const sum = (st: string) => cp.filter((a) => a.status === st).reduce((n, a) => n + a.days, 0), adjust = p.leave_adjust_period === per.start ? p.leave_adjust : 0;
    const rights = p.leave_allowance ?? 5 * (new Set(person(t, id).rules.map((r) => r.weekday)).size || 5);
    return { leave_allowance: rights, leave_auto: p.leave_allowance == null, leave_adjust: adjust, leave_taken: sum("approved"), leave_pending: sum("pending"), leave_left: rights + adjust - sum("approved"),
      overtime_minutes: s.entries.filter((w) => w.resource_id === id && w.status === "approved").reduce((n, w) => n + (w.kind === "overtime" ? w.minutes : -w.minutes), 0) - mine.filter((a) => a.type === "recup" && a.status === "approved").reduce((n, a) => n + a.minutes, 0) };
  };
  const approve = (t: Tenant, a: StoredAbsence) => {
    const [starts_at, ends_at] = bounds(t, a), id = uuid();
    t.time_off.push({ id, resource_id: a.resource_id, starts_at, ends_at, reason: ["cp", "rtt", "recup", "unpaid"].includes(a.type) ? "Congés" : "Absence" });
    a.status = "approved"; a.time_off_id = id;
  };
  const insert = (t: Tenant, resource_id: string, b: Range & { type: Absence["type"]; note: string | null }): StoredAbsence => {
    person(t, resource_id);
    if (b.end_date < b.start_date) throw h.err(422, "validation", "La fin doit suivre le début.");
    const [x, y] = bounds(t, b);
    if (hr(t).absences.some((a) => a.resource_id === resource_id && ["pending", "approved"].includes(a.status) && bounds(t, a)[0] < y && bounds(t, a)[1] > x)) throw h.err(409, "already_absent", "Une absence est déjà enregistrée sur cette période.");
    const m = measure(t, resource_id, b);
    if (!m.days) throw h.err(422, "no_working_day", "Aucun jour travaillé sur cette période, d'après les horaires de cette personne.");
    const a: StoredAbsence = { id: uuid(), resource_id, type: b.type, start_date: b.start_date, end_date: b.end_date, start_noon: b.start_noon, end_noon: b.end_noon, ...m, status: "pending", note: b.note, answer: null, created_at: new Date().toISOString(), time_off_id: null };
    hr(t).absences.push(a);
    return a;
  };

  add("GET", "/hr/overview", (db, req) => {
    const { t } = h.auth(db), s = hr(t), now = today(t), month = req.query.get("month") ?? now.slice(0, 7), days = monthDays(month), team = h.teamView(t);
    const members = (team.members as Omit<Member, "profile" | "balance" | "today">[]).map((m) => {
      const a = s.absences.find((x) => x.resource_id === m.id && x.status === "approved" && x.start_date <= now && x.end_date >= now), p = prof(t, m.id);
      return { ...m, profile: p, balance: balance(t, m.id), today: a ? { key: "absent", label: a.end_date > now ? `Absence jusqu'au ${a.end_date.slice(8)}/${a.end_date.slice(5, 7)}` : "Absence aujourd'hui" } : spans(t, m.id, now).length ? { key: "present", label: "Au travail aujourd'hui" } : { key: "off", label: "En repos aujourd'hui" } };
    });
    const live = s.absences.filter((a) => ["approved", "pending"].includes(a.status)).sort((a, b) => a.start_date.localeCompare(b.start_date));
    return { month, members, services: team.services, absences: live.filter((a) => a.start_date <= days[days.length - 1] && a.end_date >= days[0]).map((a) => absence(t, a)),
      entries: s.entries.filter((w) => w.day.startsWith(month)).sort((a, b) => b.day.localeCompare(a.day)).map((w) => entry(t, w)),
      pending: { absences: live.filter((a) => a.status === "pending").map((a) => ({ ...absence(t, a), bookings: affected(t, a).length })), entries: s.entries.filter((w) => w.status === "pending").map((w) => entry(t, w)) },
      days_off: Object.fromEntries(t.resources.map((r) => [r.id, days.filter((d) => !spans(t, r.id, d).length)])), holidays: days.filter((d) => isHoliday(t.holidays_country, d)), period: period(t),
      settings: { staff_choice: t.settings.staff_choice ?? "off", leave_period_month: t.settings.leave_period_month ?? 6 } };
  });
  const history = (t: Tenant, id: string) => ({ absences: hr(t).absences.filter((a) => a.resource_id === id && a.status !== "cancelled").sort((a, b) => b.start_date.localeCompare(a.start_date)).map((a) => absence(t, a)),
    entries: hr(t).entries.filter((w) => w.resource_id === id).sort((a, b) => b.day.localeCompare(a.day)).map((w) => entry(t, w)) });
  add("GET", "/hr/members/:id", (db, _r, [id]) => { const { t } = h.auth(db); person(t, id); return history(t, id); });
  add("PUT", "/hr/members/:id", (db, req, [id]) => {
    const { t } = h.auth(db); person(t, id);
    const b = req.body as Partial<StoredProfile>;
    if (b.start_date && b.end_date && b.end_date < b.start_date) throw h.err(422, "invalid_dates", "La date de sortie doit suivre la date d'entrée.");
    hr(t).profiles[id] = { ...prof(t, id), ...b, ...(b.leave_adjust !== undefined ? { leave_adjust_period: period(t).start } : {}) };
    return { profile: prof(t, id), balance: balance(t, id) };
  });
  add("DELETE", "/hr/members/:id/data", (db, _r, [id]) => {
    const { t } = h.auth(db), s = hr(t);
    if (person(t, id).is_active) throw h.err(409, "still_active", "Désactivez d'abord cette personne.");
    const offs = s.absences.filter((a) => a.resource_id === id).map((a) => a.time_off_id);
    t.time_off = t.time_off.filter((o) => !offs.includes(o.id)); s.absences = s.absences.filter((a) => a.resource_id !== id); s.entries = s.entries.filter((w) => w.resource_id !== id); delete s.profiles[id];
    return { ok: true };
  });
  add("GET", "/hr/settings", (db) => { const { t } = h.auth(db); return { staff_choice: t.settings.staff_choice ?? "off", leave_period_month: t.settings.leave_period_month ?? 6 }; });
  add("PUT", "/hr/settings", (db, req) => { const { t } = h.auth(db); Object.assign(t.settings, req.body); return { ok: true }; });
  add("POST", "/hr/absences", (db, req) => { const { t } = h.auth(db), b = req.body as Range & { resource_id: string; type: Absence["type"]; note: string | null }, a = insert(t, b.resource_id, b); approve(t, a); return { absence: absence(t, a), bookings: affected(t, a) }; });
  add("PATCH", "/hr/absences/:id", (db, req, [id]) => {
    const { t } = h.auth(db), a = hr(t).absences.find((x) => x.id === id), b = req.body as { status?: Absence["status"]; days?: number; answer?: string };
    if (!a) throw h.err(404, "not_found", "Absence introuvable.");
    if (b.days !== undefined) a.days = b.days;
    if (b.status) {
      if (b.status === "cancelled" ? !["pending", "approved"].includes(a.status) : a.status !== "pending") throw h.err(409, "already_decided", "Cette demande a déjà été traitée.");
      a.answer = b.answer?.trim() || null;
      if (b.status === "approved") approve(t, a); else { t.time_off = t.time_off.filter((o) => o.id !== a.time_off_id); a.status = b.status; }
    }
    return { absence: absence(t, a), bookings: a.status === "approved" ? affected(t, a) : [] };
  });
  add("POST", "/hr/entries", (db, req) => { const { t } = h.auth(db), b = req.body as Omit<Entry, "id">; person(t, b.resource_id); const w = { ...b, id: uuid(), status: "approved" as const, created_at: new Date().toISOString() }; hr(t).entries.push(w); return entry(t, w); });
  add("PATCH", "/hr/entries/:id", (db, req, [id]) => { const { t } = h.auth(db), w = hr(t).entries.find((x) => x.id === id && x.status === "pending"); if (!w) throw h.err(409, "already_decided", "Ces heures ont déjà été traitées."); w.status = (req.body as { status: Entry["status"] }).status; return entry(t, w); });
  add("DELETE", "/hr/entries/:id", (db, _r, [id]) => { const { t } = h.auth(db), s = hr(t); s.entries = s.entries.filter((w) => w.id !== id); return { ok: true }; });
  add("GET", "/hr/recap", (db, req) => {
    const { t } = h.auth(db), month = req.query.get("month")!, days = monthDays(month), last = days[days.length - 1], s = hr(t);
    return { month, types: {}, rows: t.resources.filter((r) => r.is_active).map((r) => {
      const planned = days.reduce((n, d) => n + spans(t, r.id, d).reduce((k, [a, b]) => k + b - a, 0), 0), absences: Record<string, number> = {};
      let absent = 0;
      for (const a of s.absences) if (a.resource_id === r.id && a.status === "approved" && a.start_date <= last && a.end_date >= days[0]) {
        const m = measure(t, r.id, a, days[0], last); absent += m.minutes;
        absences[a.type] = (absences[a.type] ?? 0) + (a.start_date >= days[0] && a.end_date <= last ? a.days : m.days);
      }
      const k = (kind: Entry["kind"]) => s.entries.filter((w) => w.resource_id === r.id && w.status === "approved" && w.kind === kind && w.day.startsWith(month)).reduce((n, w) => n + w.minutes, 0);
      return { id: r.id, name: r.name, job_title: r.job_title ?? null, contract: "", planned_minutes: planned, absent_minutes: absent, overtime_minutes: k("overtime"), recovered_minutes: k("recovered"), paid_minutes: k("paid"),
        worked_minutes: Math.max(0, planned - absent + k("overtime") - k("recovered")), absences };
    }) };
  });
  add("GET", "/hr/me", (db) => { const { t } = h.auth(db), r = t.resources[0]; return { name: r.name, balance: balance(t, r.id), period: period(t), rules: r.rules.map((x) => ({ weekday: x.weekday, start: x.start_time.slice(0, 5), end: x.end_time.slice(0, 5) })), ...history(t, r.id) }; });
}
