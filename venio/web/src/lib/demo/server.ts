// API de démonstration exécutée dans le navigateur (données dans localStorage).
// Elle reproduit les réponses de l'API réelle (backend/venio/modules/*.py) pour que l'interface soit identique.
// Limites assumées : un seul navigateur, aucun email envoyé, aucune donnée partagée entre appareils.
import { ApiError } from "@/lib/api";
import { priceLabel, serviceLine } from "@/lib/format";
import type { Answers, FlowDefinition } from "@/lib/flow";
import { AnswerError, checkDefinition, isAnswered, resolveService, state, summarize, summaryText, validateAnswer, walk } from "./engine";
import { type HrStore, registerHr } from "./hr";
import { type StockStore, registerStock } from "./stock";
import type { StaffChoice } from "../hr";
import type { PageDesign } from "../page-design";
import { type Promo, type Promotion, bestPromo, promoLabel, statusOf } from "../promotions";
import { computeSlots, isHoliday, localDate, localTime, plusDays, zonedToUtc, type Rule } from "./slots";
import data from "./templates.json";

const KEY = "venio-demo-v1";
const HOLD_MIN = 10;
const MIN = 60_000;
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

type Service = { id: string; key: string; name: string; description: string | null; meeting_type: string; duration_min: number;
  buffer_before_min: number; buffer_after_min: number; slot_interval_min: number; min_notice_min: number; max_horizon_days: number;
  price_display: string | null; price_cents: number | null; price_from: boolean; is_active: boolean; resource_ids: string[] };
type Booking = { id: string; session_id: string | null; case_file_id: string | null; service_id: string; resource_id: string;
  starts_at: number; ends_at: number; block: [number, number]; status: string; hold_expires_at: number | null;
  location: unknown; token: string; events: { at: number; actor: string; action: string }[]; staff_requested?: boolean; promo?: Promo | null };
type DemoTicket = { id: string; topic: string; subject: string; status: string; unread_by_client: boolean; created_at: number; updated_at: number; messages: { id: string; author: string; body: string; created_at: number; name: string }[] };
export type Tenant = {
  id: string; slug: string; name: string; vertical: string; timezone: string; holidays_country: string | null;
  branding: Record<string, unknown>; public_profile: Record<string, unknown>; settings: { postal_prefixes: string[]; cancel_notice_min: number; show_alternatives?: boolean; staff_choice?: StaffChoice; leave_period_month?: number;
    complement?: { enabled: boolean; provider: string; booking_url: string | null } };
  notification_email: string; trial_ends_at: number; owner_id: string;
  resources: { id: string; name: string; is_active: boolean; rules: Rule[]; color?: string; job_title?: string | null; email?: string | null }[];
  services: Service[];
  flow: { name: string; versions: { id: string; version: number; definition: FlowDefinition; published_at: number | null }[]; published_version_id: string };
  sessions: { id: string; token: string; flow_version_id: string; answers: Answers; status: string; source: Record<string, string>; case_file_id: string | null }[];
  bookings: Booking[];
  contacts: { id: string; first_name: string; last_name: string | null; email: string; phone: string | null; address: unknown }[];
  cases: { id: string; contact_id: string; service_id: string; status: string; summary: string; answers: unknown[]; completeness: number;
    source: Record<string, string>; created_at: number; notes: { id: string; body: string; created_at: number; author: string }[];
    consents: { channel: string; purpose: string; granted: boolean }[] }[];
  files: { id: string; session_id: string; case_file_id: string | null; original_name: string; mime_type: string; data_url: string }[];
  notifications: { id: string; booking_id: string; template_key: string; channel: string; to_address: string; status: string;
    provider: string; scheduled_for: number; sent_at: number | null; attempts: number; last_error: string | null }[];
  analytics: { type: string; session_id: string | null; step: string | null; at: number }[];
  time_off: { id: string; resource_id: string | null; starts_at: number; ends_at: number; reason: string | null }[];
  directory_listed?: boolean; city?: string | null; postal_code?: string | null;
  hr?: HrStore; stock?: StockStore; promos?: Promotion[]; tickets?: DemoTicket[];
  requests?: { id: string; kind: string; name: string; email: string | null; phone: string | null; message: string;
    status: string; created_at: number; handled_at: number | null }[];
};
type DB = { users: { id: string; email: string; full_name: string; password_hash: string }[]; session: { user_id: string; tenant_id: string } | null; tenants: Tenant[] };

const uuid = () => crypto.randomUUID();
const now = () => Date.now();
const isoOf = (ms: number) => new Date(ms).toISOString();
const err = (status: number, code: string, message: string, extra: Record<string, unknown> = {}) => new ApiError(status, code, message, extra);

function load(): DB {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "") as DB; } catch { return { users: [], session: null, tenants: [] }; }
}
function save(db: DB) {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {
    throw err(507, "storage_full", "Le stockage de la démonstration est plein (photos). Réinitialisez la démo depuis l'espace entreprise.");
  }
}
export function resetDemo() { localStorage.removeItem(KEY); }

async function sha(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function slugify(name: string) {
  const s = name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);
  return s.length >= 3 ? s : `${s || "entreprise"}-rdv`;
}

// ------------------------------------------------------------------------------------------- création d'un espace
function createTenant(db: DB, owner: { id: string; full_name: string; email: string }, name: string, vertical: string): Tenant {
  const tpl = (data.templates as Record<string, { label: string; services: Record<string, unknown>[]; flow: unknown; hours?: unknown[] }>)[vertical] ?? data.templates.generique;
  let slug = slugify(name);
  for (let i = 2; db.tenants.some((t) => t.slug === slug); i++) slug = `${slugify(name)}-${i}`;
  const resource = { id: uuid(), name: owner.full_name, is_active: true,
    rules: ((tpl.hours ?? data.default_hours) as [number, string, string][]).map(([weekday, start_time, end_time]) => ({ weekday, start_time, end_time })) };
  const services: Service[] = tpl.services.map((s) => ({
    id: uuid(), key: s.key as string, name: s.name as string, description: (s.description as string) ?? null, meeting_type: s.meeting_type as string,
    duration_min: s.duration_min as number, buffer_before_min: (s.buffer_before_min as number) ?? 0, buffer_after_min: (s.buffer_after_min as number) ?? 0,
    slot_interval_min: (s.slot_interval_min as number) ?? 30, min_notice_min: (s.min_notice_min as number) ?? 120, max_horizon_days: (s.max_horizon_days as number) ?? 60,
    price_display: null, price_cents: null, price_from: false, is_active: true, resource_ids: [resource.id],
  }));
  const v1 = { id: uuid(), version: 1, definition: tpl.flow as FlowDefinition, published_at: now() };
  const t: Tenant = {
    id: uuid(), slug, name, vertical, timezone: "Europe/Paris", holidays_country: "FR",
    branding: { primary_color: "#14213D", accent_color: "#F28C28", logo_url: null, cover_url: null, show_prices: true, page: { auto: true, seed: Math.floor(Math.random() * 2_000_000_000) + 1 } },
    public_profile: { tagline: "", description: "", phone: "", email: "", address: "", service_area: "", opening_hours: "", reassurance: [] },
    settings: { postal_prefixes: [], cancel_notice_min: 120 }, notification_email: owner.email,
    trial_ends_at: now() + 14 * 1440 * MIN, owner_id: owner.id, resources: [resource], services,
    flow: { name: `Parcours ${tpl.label.toLowerCase()}`, versions: [v1], published_version_id: v1.id },
    sessions: [], bookings: [], contacts: [], cases: [], files: [], notifications: [], analytics: [], time_off: [],
  };
  db.tenants.push(t);
  return t;
}

// ------------------------------------------------------------------------------------------- utilitaires métier
const promoOf = (t: Tenant, s: Service) => bestPromo(s, t.promos ?? [], localDate(now(), t.timezone));
/** Prestation au prix du jour (promotion comprise), comme promotions.apply côté serveur. */
const priced = (t: Tenant, s: Service) => { const promo = promoOf(t, s); return { ...s, promo, price_cents: promo ? promo.price_cents ?? null : s.price_cents ?? null }; };
const svcPublic = (s: Service & { promo?: Promo | null }) => ({ promo: s.promo ?? null, key: s.key, name: s.name, description: s.description, meeting_type: s.meeting_type, duration_min: s.duration_min,
  price_display: s.price_display, price_cents: s.price_cents ?? null, price_from: !!s.price_from, price_label: priceLabel(s) });
// Comme with_service_choices côté serveur : la question « choix de la prestation » reçoit les prestations actives.
const defOf = (t: Tenant, versionId: string): FlowDefinition => {
  const d = t.flow.versions.find((v) => v.id === versionId)!.definition;
  if (!d.steps.some((x) => x.type === "service")) return d;
  const withPrice = t.branding.show_prices !== false;
  const options = t.services.filter((x) => x.is_active).map((x) => ({ value: x.key, label: x.name.slice(0, 80), description: serviceLine(priced(t, x), withPrice) }));
  return { ...d, steps: d.steps.map((x) => (x.type === "service" ? { ...x, options } : x)) };
};
const published = (t: Tenant) => t.flow.versions.find((v) => v.id === t.flow.published_version_id)!;
export const manageUrl = (t: Tenant, b: Booking) => `${location.origin}${BASE_PATH}/rdv/?slug=${encodeURIComponent(t.slug)}&token=${b.token}`;
const blocking = (b: Booking, ignore?: string) =>
  b.id !== ignore && (b.status === "confirmed" || (b.status === "held" && (b.hold_expires_at ?? 0) > now()));

function slotsFor(t: Tenant, s: Service, from: string, to: string, ignoreBooking?: string, only?: string | null) {
  const resources = t.resources.filter((r) => r.is_active && (!only || r.id === only) && s.resource_ids.includes(r.id)).map((r) => ({
    id: r.id, rules: r.rules,
    busy: [
      ...t.bookings.filter((b) => b.resource_id === r.id && blocking(b, ignoreBooking)).map((b) => b.block),
      ...t.time_off.filter((o) => !o.resource_id || o.resource_id === r.id).map((o) => [o.starts_at, o.ends_at] as [number, number]),
    ],
  }));
  return computeSlots(s, resources, from, to, t.timezone, now(), t.holidays_country);
}
function slotsResponse(t: Tenant, s: Service, fromParam: string | null, days: number, ignore?: string, only?: string | null) {
  const today = localDate(now(), t.timezone);
  const from = fromParam && fromParam > today ? fromParam : today;
  const to = plusDays(from, Math.min(Math.max(days, 1), 31) - 1);
  const found = slotsFor(t, s, from, to, ignore, only);
  const grouped = new Map<string, { start: string; time: string }[]>();
  for (const x of found) {
    const d = localDate(x.start, t.timezone);
    grouped.set(d, [...(grouped.get(d) ?? []), { start: isoOf(x.start), time: localTime(x.start, t.timezone) }]);
  }
  return { service: svcPublic(priced(t, s)), from, to, has_more: to < plusDays(today, s.max_horizon_days),
    days: [...grouped.entries()].map(([date, slots]) => ({ date, slots })) };
}
function takeSlot(t: Tenant, s: Service, startIso: string, ignore?: string, only?: string | null) {
  const start = Date.parse(startIso);
  const day = localDate(start, t.timezone);
  const slot = slotsFor(t, s, day, day, ignore, only).find((x) => x.start === start);
  if (!slot) throw err(409, "slot_taken", "Ce créneau n'est plus disponible. Choisissez-en un autre.");
  return { start, end: slot.end, resource_id: slot.resource_ids[0],
    block: [start - s.buffer_before_min * MIN, slot.end + s.buffer_after_min * MIN] as [number, number] };
}
function notify(t: Tenant, b: Booking, key: string, to: string | null | undefined, when = now()) {
  if (!to) return;
  const logged = when <= now();
  t.notifications.push({ id: uuid(), booking_id: b.id, template_key: key, channel: "email", to_address: to,
    status: logged ? "logged" : "scheduled", provider: "démo", scheduled_for: when, sent_at: logged ? when : null, attempts: logged ? 1 : 0, last_error: null });
}
function cancelReminders(t: Tenant, b: Booking) {
  for (const n of t.notifications) if (n.booking_id === b.id && n.status === "scheduled") n.status = "cancelled";
}
function scheduleReminder(t: Tenant, b: Booking, email: string) {
  const when = b.starts_at - 1440 * MIN;
  if (when > now() + 30 * MIN) notify(t, b, "client_reminder", email, when);
}
function contactOf(t: Tenant, b: Booking) {
  const c = t.cases.find((x) => x.id === b.case_file_id);
  return c ? t.contacts.find((x) => x.id === c.contact_id) ?? null : null;
}
function bookingView(t: Tenant, b: Booking, withLink = false) {
  const s = t.services.find((x) => x.id === b.service_id)!;
  const c = contactOf(t, b);
  const view = {
    booking: { id: b.id, starts_at: isoOf(b.starts_at), ends_at: isoOf(b.ends_at), status: b.status, location: b.location,
      promo: b.promo ?? null, service_name: s.name, meeting_type: s.meeting_type, duration_min: s.duration_min, first_name: c?.first_name ?? null, staff_name: b.staff_requested ? staffName(t, b.resource_id) : null },
    tenant: { name: t.name, slug: t.slug, timezone: t.timezone, phone: (t.public_profile.phone as string) || null },
    can_modify: b.status === "confirmed" && now() < b.starts_at - t.settings.cancel_notice_min * MIN,
  };
  return withLink ? { ...view, manage_url: manageUrl(t, b), manage_token: b.token } : view;
}
function row(t: Tenant, b: Booking) {
  const s = t.services.find((x) => x.id === b.service_id)!;
  const c = contactOf(t, b);
  const cf = t.cases.find((x) => x.id === b.case_file_id);
  return { id: b.id, starts_at: isoOf(b.starts_at), ends_at: isoOf(b.ends_at), status: b.status, case_file_id: b.case_file_id,
    resource_id: b.resource_id, resource_name: t.resources.find((r) => r.id === b.resource_id)?.name ?? "",
    resource_color: t.resources.find((r) => r.id === b.resource_id)?.color ?? null, service_name: s.name,
    meeting_type: s.meeting_type, first_name: c?.first_name ?? null, last_name: c?.last_name ?? null, phone: c?.phone ?? null,
    summary: cf?.summary ?? null, location: b.location };
}
async function readImage(file: File): Promise<string> {
  if (file.type === "application/pdf") {
    if (file.size > 300_000) throw err(422, "invalid_file", "Dans la démonstration, les PDF sont limités à 300 Ko.");
    return await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(file); });
  }
  const bmp = await createImageBitmap(file).catch(() => { throw err(422, "invalid_file", "Image illisible."); });
  const scale = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.7); // ré-encodage : métadonnées (EXIF, GPS) supprimées
}
export function demoFileUrl(id: string): string {
  for (const t of load().tenants) { const f = t.files.find((x) => x.id === id); if (f) return f.data_url; }
  return "";
}

// ------------------------------------------------------------------------------------------- routeur
type Req = { method: string; path: string; query: URLSearchParams; body: unknown; form?: FormData; headers: Record<string, string> };
type Handler = (db: DB, req: Req, m: string[]) => unknown | Promise<unknown>;
const routes: [string, RegExp, Handler][] = [];
const on = (method: string, pattern: string, h: Handler) =>
  routes.push([method, new RegExp(`^${pattern.replace(/:[a-z]+/g, "([^/]+)")}$`), h]);

function auth(db: DB) {
  if (!db.session) throw err(401, "unauthenticated", "Connexion requise.");
  const t = db.tenants.find((x) => x.id === db.session!.tenant_id);
  const u = db.users.find((x) => x.id === db.session!.user_id);
  if (!t || !u) throw err(401, "unauthenticated", "Session expirée, reconnectez-vous.");
  return { t, u };
}
function publicTenant(db: DB, slug: string) {
  const t = db.tenants.find((x) => x.slug === decodeURIComponent(slug));
  if (!t) throw err(404, "not_found", "Cette page n'existe pas (démonstration : créez d'abord votre espace dans ce navigateur).");
  return t;
}
function sessionOf(t: Tenant, id: string, req: Req) {
  const s = t.sessions.find((x) => x.id === id && x.token === req.headers["X-Resume-Token"]);
  if (!s) throw err(404, "not_found", "Demande introuvable.");
  return s;
}
const activeHold = (t: Tenant, sid: string) => t.bookings.find((b) => b.session_id === sid && b.status === "held" && (b.hold_expires_at ?? 0) > now());
const holdView = (b?: Booking) => (b ? { id: b.id, starts_at: isoOf(b.starts_at), ends_at: isoOf(b.ends_at), hold_expires_at: isoOf(b.hold_expires_at!), service_id: b.service_id } : null);
export const staffName = (t: Tenant, id: string) => t.hr?.profiles[id]?.public_name || t.resources.find((r) => r.id === id)?.name.split(" ")[0] || "";
function staffChoices(t: Tenant, s: Service) {
  const team = t.resources.filter((r) => r.is_active && s.resource_ids.includes(r.id)), shown = team.filter((r) => t.hr?.profiles[r.id]?.public_visible !== false);
  const mode = team.length > 1 && shown.length ? t.settings.staff_choice ?? "off" : "off";
  return { mode, members: mode === "off" ? [] : shown.map((r) => ({ id: r.id, name: staffName(t, r.id), job_title: r.job_title ?? null, color: r.color ?? null, photo: (t.branding.page as PageDesign | undefined)?.team?.[r.id]?.photo ?? null })) };
}
const track = (t: Tenant, type: string, session_id: string | null = null, step: string | null = null) => t.analytics.push({ type, session_id, step, at: now() });
function qualified(t: Tenant, s: Tenant["sessions"][number]) {
  const st = state(defOf(t, s.flow_version_id), s.answers);
  if (!st.qualification_done) throw err(409, "qualification_incomplete", "Merci de répondre d'abord aux questions.");
  const svc = t.services.find((x) => x.key === st.service_key && x.is_active);
  if (!svc) throw err(409, "service_unavailable", "Cette prestation n'est plus proposée en ligne.");
  return svc;
}

// Authentification
on("POST", "/auth/signup", async (db, req) => {
  const b = req.body as { email: string; password: string; full_name: string; company_name: string; vertical: string };
  if ((b.password ?? "").length < 10) throw err(422, "validation", "Le mot de passe doit contenir au moins 10 caractères.");
  if (db.users.some((u) => u.email.toLowerCase() === b.email.toLowerCase())) throw err(409, "email_taken", "Un compte existe déjà avec cet email.");
  const user = { id: uuid(), email: b.email, full_name: b.full_name.trim(), password_hash: await sha(b.password) };
  db.users.push(user);
  const t = createTenant(db, user, b.company_name.trim(), b.vertical);
  seedShowcase(t);
  db.session = { user_id: user.id, tenant_id: t.id };
  return { user_id: user.id, tenant_id: t.id, slug: t.slug };
});
on("POST", "/auth/login", async (db, req) => {
  const b = req.body as { email: string; password: string };
  const u = db.users.find((x) => x.email.toLowerCase() === b.email.toLowerCase());
  if (!u || u.password_hash !== (await sha(b.password))) throw err(401, "invalid_credentials", "Email ou mot de passe incorrect.");
  const t = db.tenants.find((x) => x.owner_id === u.id);
  if (!t) throw err(403, "no_workspace", "Ce compte n'est rattaché à aucun espace.");
  db.session = { user_id: u.id, tenant_id: t.id };
  return { ok: true };
});
on("POST", "/auth/logout", (db) => { db.session = null; return { ok: true }; });
on("GET", "/auth/me", (db) => {
  const { t, u } = auth(db);
  return { user: { id: u.id, email: u.email, full_name: u.full_name }, role: "owner",
    tenant: { id: t.id, slug: t.slug, name: t.name, vertical: t.vertical, timezone: t.timezone,
      complement: t.settings.complement ?? { enabled: false, provider: "Planity", booking_url: null } },
    subscription: { status: "trialing", trial_ends_at: isoOf(t.trial_ends_at), plan_name: "Offre unique", plan_code: "unique" },
    workspaces: [{ id: t.id, name: t.name, slug: t.slug, role: "owner" }],
    public_url: `${location.origin}${BASE_PATH}/r/?slug=${encodeURIComponent(t.slug)}` };
});

/** Clients fictifs avec rendez-vous passés : fiches clients et historique visibles dès l'inscription. */
function seedShowcase(t: Tenant) {
  const svc = t.services.find((x) => x.is_active);
  const res = t.resources[0];
  if (!svc || !res) return;
  DEMO_REVIEWS.forEach((r, i) => {
    const [first, last] = r.author.replace(".", "").split(" ");
    const contact = { id: uuid(), first_name: first, last_name: `${last}${["oux", "enali", "artin", "emoine", "errin"][i] ?? ""}`,
      email: `${first.toLowerCase()}@exemple.fr`, phone: `06 12 34 56 7${i}`, address: null };
    t.contacts.push(contact);
    const c = { id: uuid(), contact_id: contact.id, service_id: svc.id, status: "done", summary: `${svc.name} (démonstration)`, answers: [],
      completeness: 1, source: {}, created_at: now() - (r.days + 2) * 1440 * MIN, notes: [], consents: [] };
    t.cases.push(c);
    const start = now() - (r.days + 1) * 1440 * MIN;
    t.bookings.push({ id: uuid(), session_id: null, case_file_id: c.id, service_id: svc.id, resource_id: res.id, starts_at: start,
      ends_at: start + svc.duration_min * MIN, block: [start, start + svc.duration_min * MIN], status: "completed", hold_expires_at: null,
      location: null, token: uuid(), events: [] });
  });
  // Journée d'exemple : l'accueil montre un fil déjà rempli.
  const [hh, mm] = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: t.timezone }).format(now()).split(":").map(Number);
  const midnight = Math.floor(now() / MIN) * MIN - (hh * 60 + mm) * MIN;
  [["Inès", "Moreau", 570], ["Hugo", "Petit", 690], ["Manon", "Girard", 870], ["Karim", "Haddad", 975], ["Emma", "Faure", 1050]].forEach(([first, last, at], i) => {
    const contact = { id: uuid(), first_name: String(first), last_name: String(last), email: `${String(first).normalize("NFD").replace(/[^a-z]/gi, "").toLowerCase()}@exemple.fr`, phone: `06 12 34 57 0${i}`, address: null };
    const c = { id: uuid(), contact_id: contact.id, service_id: svc.id, status: "confirmed", summary: `${svc.name} (démonstration)`, answers: [], completeness: 1, source: {}, created_at: now() - (i + 1) * 5 * 60 * MIN, notes: [], consents: [] };
    const start = midnight + Number(at) * MIN, end = start + svc.duration_min * MIN;
    t.contacts.push(contact); t.cases.push(c);
    t.bookings.push({ id: uuid(), session_id: null, case_file_id: c.id, service_id: svc.id, resource_id: res.id, starts_at: start, ends_at: end, block: [start, end], status: end < now() ? "completed" : "confirmed", hold_expires_at: null, location: null, token: uuid(), events: [] });
  });
}

/** Fil d'activité et état des services, comme modules/activity.py. */
on("GET", "/activity", (db) => {
  const { t } = auth(db), svc = (id: string) => t.services.find((s) => s.id === id)?.name ?? "", since = now() - 30 * 1440 * MIN;
  const name = (cid: string | null) => { const c = t.cases.find((x) => x.id === cid), p = t.contacts.find((x) => x.id === c?.contact_id); return { who: [p?.first_name, p?.last_name].filter(Boolean).join(" ") || "Un client", at: c?.created_at ?? now() }; };
  const row = (id: string, kind: string, title: string, text: string, at: number, href: string, todo = false) => ({ id, kind, title, text, at: isoOf(at), href, todo, starts_at: null });
  const items = [
    ...t.bookings.filter((b) => ["confirmed", "completed", "cancelled"].includes(b.status)).map((b) => { const n = name(b.case_file_id), off = b.status === "cancelled"; return row(`booking-${b.id}-${off}`, off ? "cancelled" : "confirmed", off ? "Rendez-vous annulé" : "Nouveau rendez-vous", `${n.who}, ${svc(b.service_id)}`, off ? now() : n.at, `/app/agenda?rdv=${b.id}`); }),
    ...(t.requests ?? []).map((r) => row(`message-${r.id}`, "message", `Message de ${r.name}`, r.message.slice(0, 140), r.created_at, "/app/messages", r.status === "new")),
    ...demoReviews(t).map((r) => row(`review-${r.id}`, "review", `Avis ${r.rating} sur 5`, `${r.author}${r.comment ? ` : ${r.comment}` : ""}`, Date.parse(r.submitted_at), "/app/avis")),
    ...(t.tickets ?? []).filter((x) => x.unread_by_client).map((x) => row(`support-${x.id}`, "support", "Veanio vous a répondu", x.subject, x.updated_at, "/app/contact", true)),
  ];
  return { items: items.filter((i) => Date.parse(i.at) > since).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40) };
});
on("GET", "/activity/status", (db) => {
  const { t } = auth(db), week: Record<string, number> = {};
  for (const b of t.bookings) if (["confirmed", "completed"].includes(b.status) && b.starts_at > now() - 1440 * MIN && b.starts_at < now() + 8 * 1440 * MIN) { const d = localDate(b.starts_at, t.timezone); week[d] = (week[d] ?? 0) + 1; }
  return { services: [{ key: "page", label: "Page de réservation", state: "on", text: "En ligne", href: "/app/ma-page" }, { key: "calls", label: "Appels manqués", state: "off", text: "À activer", href: "/app/parametres?onglet=appels" }, { key: "push", label: "Notifications", state: "off", text: "À activer", href: "/app/profil" }],
    week: Object.entries(week).map(([day, count]) => ({ day, count })) };
});
on("PUT", "/auth/me", (db, req) => { const { u } = auth(db); u.full_name = String((req.body as { full_name: string }).full_name).trim().replace(/\s+/g, " "); return { full_name: u.full_name }; });

// Nouveautés (démonstration) : avis vérifiés, fiches clients, liste d'attente, acomptes, notifications.
const DEMO_REVIEWS = [
  { author: "Camille R.", rating: 5, comment: "Réservé en deux minutes après un appel manqué, rendez-vous parfait. Je recommande !", days: 2, reply: "Merci Camille, à très vite !" },
  { author: "Nadia B.", rating: 5, comment: "Très ponctuelle et à l'écoute. Le rappel la veille est pratique.", days: 6, reply: null },
  { author: "Julien M.", rating: 4, comment: "Prestation soignée, prix clair dès la réservation.", days: 11, reply: null },
  { author: "Sarah L.", rating: 5, comment: null, days: 17, reply: null },
  { author: "Thomas P.", rating: 4, comment: "Bon accueil, un peu d'attente mais résultat au top.", days: 24, reply: "Merci Thomas, désolée pour l'attente ce jour-là." },
];
function demoRating() {
  const sum = DEMO_REVIEWS.reduce((a, r) => a + r.rating, 0);
  return { average: Math.round((sum / DEMO_REVIEWS.length) * 10) / 10, count: DEMO_REVIEWS.length };
}
function demoReviews(t: Tenant) {
  const svc = t.services.find((x) => x.is_active)?.name ?? "Prestation";
  return DEMO_REVIEWS.map((r, i) => ({ id: `rv${i}`, author: r.author, rating: r.rating, comment: r.comment, service: svc,
    visit_at: isoOf(now() - (r.days + 1) * 1440 * MIN), submitted_at: isoOf(now() - r.days * 1440 * MIN), reply: r.reply,
    replied_at: r.reply ? isoOf(now() - r.days * 1440 * MIN) : null, status: "published", reported: false }));
}
on("GET", "/public/:slug/reviews", (db, _req, [slug]) => ({ summary: demoRating(), reviews: demoReviews(publicTenant(db, slug)) }));
on("POST", "/public/:slug/waitlist", (db, req, [slug]) => {
  const t = publicTenant(db, slug) as Tenant & { waitlist?: unknown[] };
  const b = req.body as { first_name: string; email: string; phone?: string | null; note?: string | null };
  (t.waitlist ??= []).push({ id: uuid(), first_name: b.first_name, email: b.email, phone: b.phone ?? null, note: b.note ?? null,
    service: null, created_at: isoOf(now()), notified_count: 0 });
  return { ok: true };
});
on("GET", "/reviews", (db) => ({ summary: demoRating(), reviews: demoReviews(auth(db).t) }));
on("PUT", "/reviews/:id/reply", (db, req, [id]) => ({ ...demoReviews(auth(db).t).find((r) => r.id === id), reply: (req.body as { reply: string }).reply }));
on("POST", "/reviews/:id/report", (db, _req, [id]) => ({ ...demoReviews(auth(db).t).find((r) => r.id === id), reported: true }));
const demoKey = (c: { id: string; email: string; phone: string | null }) => (c.email ? `e:${c.email.toLowerCase()}` : c.phone ? `p:${c.phone.replace(/[^0-9+]/g, "")}` : `c:${c.id}`);
function demoClients(t: Tenant) {
  type Row = { key: string; first_name: string; last_name: string | null; email: string; phone: string | null; bookings: Booking[] };
  const out = new Map<string, Row>();
  const visible = t.bookings.filter((b) => !["held", "expired"].includes(b.status));
  for (const c of t.contacts) {
    const key = demoKey(c);
    const cases = t.cases.filter((x) => x.contact_id === c.id).map((x) => x.id);
    const bk = visible.filter((b) => b.case_file_id && cases.includes(b.case_file_id));
    const prev = out.get(key);
    out.set(key, { key, first_name: c.first_name, last_name: c.last_name, email: c.email, phone: c.phone, bookings: [...(prev?.bookings ?? []), ...bk] });
  }
  return [...out.values()].map((c, i) => {
    const { bookings: bk, ...base } = c;
    const past = bk.filter((b) => ["confirmed", "completed"].includes(b.status) && b.starts_at < now());
    const next = bk.filter((b) => b.status === "confirmed" && b.starts_at >= now()).sort((a, b) => a.starts_at - b.starts_at)[0];
    return { ...base, _bookings: bk, visits: past.length, no_shows: bk.filter((b) => b.status === "no_show").length,
      last_visit: past.length ? isoOf(Math.max(...past.map((b) => b.starts_at))) : null, next_visit: next ? isoOf(next.starts_at) : null,
      favorite: i === 0, has_note: i === 0 };
  });
}
// Fiches clients (mêmes réponses que backend/venio/modules/clients.py) : ce que le visiteur change est gardé dans ce navigateur.
type DemoCard = { note?: string; favorite?: boolean; tags?: string[]; sms_stop?: boolean };
const cardsOf = (t: Tenant) => ((t as Tenant & { cards?: Record<string, DemoCard> }).cards ??= {});
const DEMO_NOTE = "Préfère les rendez-vous du matin. Couleur : châtain 6.3.";
function demoCards(t: Tenant) {
  return demoClients(t).map((c) => {
    const k = cardsOf(t)[c.key] ?? {}, seen = t.contacts.find((x) => demoKey(x) === c.key), created = t.cases.filter((x) => x.contact_id === seen?.id).map((x) => x.created_at);
    return { ...c, favorite: k.favorite ?? c.favorite, note: k.note ?? (c.favorite ? DEMO_NOTE : ""), has_note: !!(k.note ?? (c.favorite ? DEMO_NOTE : "")), tags: k.tags ?? (c.favorite ? ["Couleur"] : []),
      sms_stop: !!k.sms_stop, cancelled: c._bookings.filter((b) => b.status === "cancelled").length, created_at: isoOf(created.length ? Math.min(...created) : now()),
      to_call: (t.requests ?? []).some((r) => r.status === "new" && ((r.email && r.email === c.email) || (r.phone && r.phone === c.phone))) };
  });
}
type DemoClient = ReturnType<typeof demoCards>[number];
const DEMO_SEGMENTS: Record<string, (c: DemoClient) => boolean> = {
  tous: () => true, a_rappeler: (c) => c.to_call, nouveaux: (c) => Date.parse(c.created_at) > now() - 30 * 1440 * MIN, fideles: (c) => c.visits >= 3,
  inactifs: (c) => !!c.last_visit && !c.next_visit && Date.parse(c.last_visit) < now() - 90 * 1440 * MIN, annules: (c) => c.cancelled > 0, absents: (c) => c.no_shows > 0 };
const plainText = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
on("GET", "/clients", (db, req) => {
  const { t } = auth(db), all = demoCards(t), q = plainText(req.query.get("q") ?? "").trim(), digits = q.replace(/\D/g, "").replace(/^0/, ""), pick = DEMO_SEGMENTS[req.query.get("segment") ?? "tous"] ?? DEMO_SEGMENTS.tous;
  const hit = all.filter((c) => pick(c) && (!q || plainText(`${c.first_name} ${c.last_name ?? ""} ${c.first_name} ${c.email}`).includes(q) || (digits.length >= 3 && (c.phone ?? "").replace(/\D/g, "").includes(digits))));
  const from = Number(req.query.get("offset") ?? 0), size = Number(req.query.get("limit") ?? 300);
  hit.sort((a, b) => Number(b.favorite) - Number(a.favorite));
  return { clients: hit.slice(from, from + size).map(({ _bookings, note, ...c }) => c), total: hit.length,
    counts: req.query.get("totaux") ? { ...Object.fromEntries(Object.entries(DEMO_SEGMENTS).map(([k, f]) => [k, all.filter(f).length])), doublons: 0 } : null };
});
on("GET", "/clients/duplicates", () => ({ pairs: [] }));
on("GET", "/clients/detail", (db, req) => {
  const { t } = auth(db), key = req.query.get("key"), c = demoCards(t).find((x) => x.key === key);
  if (!c) throw err(404, "not_found", "Client introuvable.");
  const { _bookings, ...rest } = c, svc = (b: Booking) => t.services.find((x) => x.id === b.service_id), list = [..._bookings].sort((a, b) => b.starts_at - a.starts_at);
  const label: Record<string, string> = { completed: "Rendez-vous honoré", cancelled: "Rendez-vous annulé", no_show: "Absence au rendez-vous" };
  const events = [
    ...list.map((b) => ({ kind: "booking", at: isoOf(b.starts_at), title: label[b.status] ?? "Rendez-vous", text: svc(b)?.name ?? "", href: b.case_file_id ? `/app/dossiers/${b.case_file_id}` : null, state: b.status === "completed" ? "good" : ["cancelled", "no_show"].includes(b.status) ? "bad" : "neutral" })),
    ...t.notifications.filter((n) => n.status !== "cancelled" && n.to_address === c.email).map((n) => ({ kind: "email", at: isoOf(n.sent_at ?? n.scheduled_for), title: n.template_key === "client_reminder" ? "Rappel du rendez-vous" : n.template_key === "client_confirmation" ? "Confirmation du rendez-vous" : "Message", text: "E-mail simulé, rien n'est envoyé", href: null, state: "neutral" })),
    ...(t.requests ?? []).filter((r) => (r.email && r.email === c.email) || (r.phone && r.phone === c.phone)).map((r) => ({ kind: "message", at: isoOf(r.created_at), title: "Message", text: r.message, href: "/app/messages", state: r.status === "new" ? "warn" : "neutral" })),
    ...demoReviews(t).filter((r) => r.author.startsWith(`${c.first_name} ${(c.last_name ?? "").charAt(0)}`)).map((r) => ({ kind: "review", at: r.submitted_at, title: `Avis ${r.rating} sur 5`, text: r.comment ?? "", href: "/app/avis", state: "good" })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return { ...rest, spent_cents: list.filter((b) => ["confirmed", "completed"].includes(b.status) && b.starts_at < now()).reduce((n, b) => n + (b.promo?.price_cents ?? svc(b)?.price_cents ?? 0), 0),
    events, loyalty: [], identities: [], merges: [], duplicates: [],
    bookings: list.map((b) => ({ id: b.id, starts_at: isoOf(b.starts_at), status: b.status, service: svc(b)?.name ?? "", case_file_id: b.case_file_id })) };
});
on("POST", "/clients", (db, req) => {
  const { t } = auth(db), b = req.body as { first_name: string; last_name?: string; email?: string; phone?: string };
  const known = t.contacts.find((x) => plainText(x.first_name) === plainText(b.first_name.trim()) && ((b.email && x.email.toLowerCase() === b.email.toLowerCase()) || (b.phone && (x.phone ?? "").replace(/\D/g, "") === b.phone.replace(/\D/g, ""))));
  if (known) return { key: demoKey(known), existing: true };
  const contact = { id: uuid(), first_name: b.first_name.trim(), last_name: b.last_name?.trim() || null, email: b.email?.trim() ?? "", phone: b.phone?.trim() || null, address: null };
  t.contacts.push(contact);
  return { key: demoKey(contact), existing: false };
});
on("PATCH", "/clients/:id", (db, req, [id]) => {
  const { t } = auth(db), key = decodeURIComponent(id), { first_name, last_name, email, phone, ...card } = req.body as DemoCard & { first_name?: string; last_name?: string; email?: string; phone?: string };
  const mine = t.contacts.filter((x) => demoKey(x) === key);
  if (!mine.length) throw err(404, "not_found", "Client introuvable.");
  if (email !== undefined && email.toLowerCase() !== mine[0].email.toLowerCase()) throw err(422, "demo", "Dans la démonstration, l'adresse e-mail ne se modifie pas.");
  const kept = { ...cardsOf(t)[key], ...card };
  for (const c of mine) {
    if (first_name !== undefined) c.first_name = first_name;
    if (last_name !== undefined) c.last_name = last_name || null;
    if (phone !== undefined) c.phone = phone || null;
  }
  delete cardsOf(t)[key]; cardsOf(t)[demoKey(mine[0])] = kept; cardsOf(t)[key] = kept;
  return { ok: true };
});
on("PUT", "/clients/note", (db, req) => { const b = req.body as { key: string; note: string; favorite: boolean }, c = cardsOf(auth(db).t); c[b.key] = { ...c[b.key], note: b.note, favorite: b.favorite }; return { ok: true }; });
on("GET", "/waitlist", (db) => {
  const t = auth(db).t as Tenant & { waitlist?: unknown[] };
  const seed = [
    { id: "wl1", first_name: "Inès", email: "ines@exemple.fr", phone: "06 12 34 56 78", note: "Le samedi matin", service: t.services[0]?.name ?? null, created_at: isoOf(now() - 3 * 1440 * MIN), notified_count: 1 },
    { id: "wl2", first_name: "Hugo", email: "hugo@exemple.fr", phone: null, note: "Après 18 h", service: null, created_at: isoOf(now() - 1440 * MIN), notified_count: 0 },
  ];
  return { entries: [...seed, ...((t.waitlist ?? []) as typeof seed)] };
});
on("DELETE", "/waitlist/:id", () => ({ ok: true }));
on("GET", "/deposits", () => ({ connected: true, charges_enabled: true, enabled: true, mode: "percent", value: 30,
  fee_note: "Frais Stripe prélevés par Stripe sur chaque acompte (environ 1,5 % + 0,25 € par carte européenne)." }));
on("PUT", "/deposits", (_db, req) => ({ connected: true, charges_enabled: true, fee_note: "", ...(req.body as object) }));
on("GET", "/push/key", () => ({ key: null }));

// Fidélité (démonstration) : programme et cartes gardés dans ce navigateur.
type LCard = { id: string; token: string; number: string; balance_cents: number; stamps: number; visits: number; last_visit_at: string | null;
  sms_consent: boolean; first_name: string; last_name: string | null; email: string | null; phone: string | null; entries: LEntry[]; requests?: string[] };
type LEntry = { id: string; kind: "earn" | "redeem" | "adjust"; amount_cents: number; stamps: number; note: string; created_at: string; cancels?: string };
type Loy = { program: { enabled: boolean; mode: "cagnotte" | "tampons"; percent: number; stamps_goal: number; reward_label: string; winback_enabled: boolean; winback_days: number;
  card_title?: string; card_finish?: string; card_color?: string; card_pattern?: string; terms?: string }; cards: LCard[] };
function loy(t: Tenant): Loy {
  const x = t as Tenant & { loyalty?: Loy };
  if (!x.loyalty) {
    const mk = (first: string, last: string, bal: number, st: number, v: number): LCard => ({ id: uuid(), token: uuid().replace(/-/g, ""), number: String(10000000 + Math.floor(Math.random() * 89999999)),
      balance_cents: bal, stamps: st, visits: v, last_visit_at: isoOf(now() - v * 7 * 1440 * MIN), sms_consent: true, first_name: first, last_name: last,
      email: `${first.toLowerCase()}@exemple.fr`, phone: "06 12 34 56 78", entries: [{ id: uuid(), kind: "earn", amount_cents: bal, stamps: st, note: "Achat", created_at: isoOf(now() - 7 * 1440 * MIN) }] });
    x.loyalty = { program: { enabled: true, mode: "tampons", percent: 5, stamps_goal: 10, reward_label: "Une coupe offerte", winback_enabled: true, winback_days: 45 },
      cards: [mk("Camille", "Roux", 0, 7, 7), mk("Nadia", "Benali", 0, 3, 3), mk("Julien", "Martin", 0, 10, 10)] };
  }
  return x.loyalty;
}
const outEntries = (c: LCard) => c.entries.map((e) => { const cancelled = c.entries.some((x) => x.cancels === e.id);
  return { ...e, author: "Vous", cancelled, cancellable: !e.cancels && !cancelled && Date.now() - Date.parse(e.created_at) < 24 * 3600_000 }; });
const pubEntries = (c: LCard) => outEntries(c).map(({ id, kind, amount_cents, stamps, created_at, cancelled }) => ({ id, kind, amount_cents, stamps, created_at, cancelled }));
const cardOut = (c: LCard) => ({ ...c, entries: outEntries(c), url: `${location.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/fidelite/?c=${c.token}` });
const findCard = (t: Tenant, id: string) => { const c = loy(t).cards.find((x) => x.id === id || x.token === id || x.number === id); if (!c) throw err(404, "not_found", "Carte introuvable."); return c; };
on("GET", "/loyalty/program", (db) => { const t = auth(db).t; const l = loy(t); return { ...l.program, business: { name: t.name, logo_url: (t.branding.logo_url as string) ?? null, color: (t.branding.primary_color as string) ?? null }, slug: t.slug,
  join_url: `${location.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/fidelite/inscription/?slug=${t.slug}`, stats: { cards: l.cards.length, balance: l.cards.reduce((a, c) => a + c.balance_cents, 0), sms: l.cards.length }, wallet: { google: false, apple: false } }; });
on("PUT", "/loyalty/program", (db, req) => { const l = loy(auth(db).t); l.program = { ...l.program, ...(req.body as object) }; return l.program; });
on("GET", "/loyalty/cards", (db, req) => { const q = (req.query.get("q") ?? "").toLowerCase(); return { cards: loy(auth(db).t).cards.filter((c) => !q || `${c.first_name} ${c.last_name} ${c.number}`.toLowerCase().includes(q)).map(cardOut) }; });
on("POST", "/loyalty/cards", (db, req) => {
  const b = req.body as { first_name?: string; last_name?: string; phone?: string | null; email?: string | null; sms_consent?: boolean };
  if (!b.first_name?.trim()) throw err(422, "first_name_required", "Le prénom du client est requis.");
  const c: LCard = { id: uuid(), token: uuid().replace(/-/g, ""), number: String(10000000 + Math.floor(Math.random() * 89999999)), balance_cents: 0, stamps: 0, visits: 0,
    last_visit_at: null, sms_consent: !!b.sms_consent, first_name: b.first_name.trim(), last_name: b.last_name || null, email: b.email || null, phone: b.phone || null, entries: [] };
  loy(auth(db).t).cards.unshift(c); return cardOut(c);
});
on("GET", "/loyalty/cards/:id", (db, _req, [id]) => cardOut(findCard(auth(db).t, id)));
on("GET", "/loyalty/scan", (db, req) => { const v = req.query.get("c") ?? ""; const m = v.match(/[?&]c=([A-Za-z0-9_-]+)/); return cardOut(findCard(auth(db).t, m ? m[1] : v.replace(/\s/g, ""))); });
on("POST", "/loyalty/cards/:id/earn", (db, req, [pid]) => {
  const t = auth(db).t; const l = loy(t); const c = findCard(t, pid); const a = (req.body as { amount_cents?: number }).amount_cents ?? 0;
  if (!l.program.enabled) throw err(409, "disabled", "Activez d'abord le programme de fidélité.");
  if (l.program.mode === "cagnotte" && !a) throw err(422, "amount_required", "Indiquez le montant de l'achat.");
  const { request_id, confirm } = req.body as { request_id?: string; confirm?: boolean };
  if (request_id && c.requests?.includes(request_id)) return { ...cardOut(c), credited_cents: 0, credited_stamps: 0 };
  if (!confirm && c.entries.some((e) => e.kind === "earn" && Date.now() - Date.parse(e.created_at) < 60_000 && !c.entries.some((x) => x.cancels === e.id)))
    throw err(409, "recent_credit", "Cette carte vient d'être créditée il y a moins d'une minute.");
  if (request_id) c.requests = [...(c.requests ?? []), request_id].slice(-20);
  const credit = l.program.mode === "cagnotte" ? Math.floor(a * l.program.percent / 100) : 0; const st = l.program.mode === "tampons" ? 1 : 0;
  c.balance_cents += credit; c.stamps += st; c.visits += 1; c.last_visit_at = isoOf(now());
  c.entries.unshift({ id: uuid(), kind: "earn", amount_cents: credit, stamps: st, note: a ? `Achat de ${(a / 100).toFixed(2).replace(".", ",")} €` : "Passage", created_at: isoOf(now()) });
  return { ...cardOut(c), credited_cents: credit, credited_stamps: st };
});
on("POST", "/loyalty/cards/:id/redeem", (db, _req, [pid]) => {
  const t = auth(db).t; const l = loy(t); const c = findCard(t, pid);
  if (l.program.mode === "cagnotte") { if (!c.balance_cents) throw err(409, "insufficient", "Cagnotte vide."); c.entries.unshift({ id: uuid(), kind: "redeem", amount_cents: -c.balance_cents, stamps: 0, note: "Cagnotte utilisée", created_at: isoOf(now()) }); c.balance_cents = 0; }
  else { if (c.stamps < l.program.stamps_goal) throw err(409, "insufficient", `Il faut ${l.program.stamps_goal} tampons pour la récompense.`); c.stamps -= l.program.stamps_goal; c.entries.unshift({ id: uuid(), kind: "redeem", amount_cents: 0, stamps: -l.program.stamps_goal, note: `Récompense : ${l.program.reward_label}`, created_at: isoOf(now()) }); }
  return cardOut(c);
});
on("POST", "/loyalty/cards/:id/entries/:entry/cancel", (db, _req, [pid, eid]) => {
  const c = findCard(auth(db).t, pid), e = c.entries.find((x) => x.id === eid);
  if (!e) throw err(404, "not_found", "Opération introuvable.");
  if (e.cancels || c.entries.some((x) => x.cancels === eid)) throw err(409, "already_cancelled", "Cette opération est déjà annulée.");
  if (c.balance_cents < e.amount_cents || c.stamps < e.stamps) throw err(409, "already_used", "Impossible d'annuler : ce crédit a déjà été utilisé.");
  c.balance_cents -= e.amount_cents; c.stamps -= e.stamps; if (e.kind === "earn") c.visits = Math.max(0, c.visits - 1);
  c.entries.unshift({ id: uuid(), kind: "adjust", amount_cents: -e.amount_cents, stamps: -e.stamps, note: `Annulation : ${e.note}`, created_at: isoOf(now()), cancels: eid });
  return cardOut(c);
});
on("GET", "/public/loyalty/:token/state", (db, _req, [tok]) => {
  for (const t of db.tenants) { const c = loy(t).cards.find((x) => x.token === tok); if (c) return { balance_cents: c.balance_cents, stamps: c.stamps, visits: c.visits, last_visit_at: c.last_visit_at, entries: pubEntries(c) }; }
  throw err(404, "not_found", "Carte introuvable.");
});
on("PATCH", "/loyalty/cards/:id", (db, req, [pid]) => { const c = findCard(auth(db).t, pid); c.sms_consent = !!(req.body as { sms_consent?: boolean }).sms_consent; return cardOut(c); });
on("GET", "/public/loyalty/:token", (db, _req, [tok]) => {
  for (const t of db.tenants) { const l = loy(t); const c = l.cards.find((x) => x.token === tok);
    if (c) return { business: { name: t.name, slug: t.slug, logo_url: (t.branding.logo_url as string) ?? null, color: (t.branding.primary_color as string) ?? null,
      booking_url: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/r/?slug=${t.slug}` }, program: l.program,
      card: { number: c.number, first_name: c.first_name, balance_cents: c.balance_cents, stamps: c.stamps, visits: c.visits, last_visit_at: c.last_visit_at, sms_consent: c.sms_consent, url: cardOut(c).url }, entries: pubEntries(c),
      wallet: { google: false, apple: false } }; }
  throw err(404, "not_found", "Carte introuvable.");
});
on("POST", "/public/loyalty/:token/sms-optout", () => ({ ok: true }));
on("GET", "/public/loyalty/join/:slug", (db, _req, [slug]) => { const t = publicTenant(db, slug); const l = loy(t);
  return { business: { name: t.name, slug: t.slug, logo_url: null, color: (t.branding.primary_color as string) ?? null }, program: l.program }; });
on("POST", "/public/loyalty/join/:slug", (db, req, [slug]) => {
  const t = publicTenant(db, slug); const b = req.body as { first_name: string; last_name?: string; phone?: string | null; email?: string | null; sms_consent?: boolean };
  const c: LCard = { id: uuid(), token: uuid().replace(/-/g, ""), number: String(10000000 + Math.floor(Math.random() * 89999999)), balance_cents: 0, stamps: 0, visits: 0,
    last_visit_at: null, sms_consent: !!b.sms_consent, first_name: b.first_name, last_name: b.last_name || null, email: b.email || null, phone: b.phone || null, entries: [] };
  loy(t).cards.unshift(c); return { ok: true, created: true, token: c.token };
});

// Espace entreprise
on("GET", "/dashboard", (db) => {
  const { t } = auth(db);
  const today = localDate(now(), t.timezone);
  const since = now() - 30 * 1440 * MIN;
  const visible = t.bookings.filter((b) => !["held", "expired"].includes(b.status));
  const count = (type: string) => t.analytics.filter((a) => a.type === type && a.at >= since).length;
  const starts = count("flow_start"), bookings = count("booking");
  const past = visible.filter((b) => ["completed", "no_show"].includes(b.status) && b.starts_at >= since);
  const noShow = past.filter((b) => b.status === "no_show").length;
  return {
    today: visible.filter((b) => ["confirmed", "completed", "no_show"].includes(b.status) && localDate(b.starts_at, t.timezone) === today)
      .sort((a, b) => a.starts_at - b.starts_at).map((b) => row(t, b)),
    upcoming: visible.filter((b) => b.status === "confirmed" && localDate(b.starts_at, t.timezone) > today)
      .sort((a, b) => a.starts_at - b.starts_at).slice(0, 10).map((b) => row(t, b)),
    new_cases: t.cases.filter((c) => c.status === "new").sort((a, b) => b.created_at - a.created_at).slice(0, 10).map((c) => {
      const ct = t.contacts.find((x) => x.id === c.contact_id)!;
      return { id: c.id, created_at: isoOf(c.created_at), summary: c.summary, completeness: c.completeness, first_name: ct.first_name,
        last_name: ct.last_name, service_name: t.services.find((s) => s.id === c.service_id)?.name ?? "" };
    }),
    counts: { visits: count("page_view"), starts, bookings: Math.max(bookings, visible.filter((b) => b.status !== "cancelled" && b.starts_at >= since).length), cancelled: visible.filter((b) => b.status === "cancelled").length,
      no_show: noShow, past: past.length, new_requests: t.cases.filter((c) => c.status === "new").length,
      pending: t.cases.filter((c) => ["to_process", "waiting", "to_recontact"].includes(c.status)).length },
    rates_30d: { conversion: starts ? bookings / starts : null, abandon: starts ? 1 - bookings / starts : null,
      no_show: past.length ? noShow / past.length : null, sample_size: starts, reliable: starts >= 30 },
  };
});
on("GET", "/funnel", (db) => {
  const { t } = auth(db);
  const sessions = (type: string, step?: string) => new Set(t.analytics.filter((a) => a.type === type && a.session_id && (!step || a.step === step)).map((a) => a.session_id)).size;
  const totals = { starts: sessions("flow_start"), slots: sessions("slots_view"), bookings: sessions("booking") };
  return { days: 30, totals, reliable: totals.starts >= 30, note: "Les taux sont indicatifs tant que le volume reste faible ; une corrélation n'est pas une cause.",
    steps: published(t).definition.steps.map((s) => {
      const viewed = sessions("step_view", s.id), answered = sessions("step_answer", s.id);
      return { step: s.id, title: s.title, viewed, answered, drop_rate: viewed ? 1 - answered / viewed : null };
    }) };
});
on("GET", "/bookings", (db, req) => {
  const { t } = auth(db);
  const from = req.query.get("from")!, to = req.query.get("to")!;
  return t.bookings.filter((b) => !["held", "expired"].includes(b.status))
    .filter((b) => { const d = localDate(b.starts_at, t.timezone); return d >= from && d <= to; })
    .sort((a, b) => a.starts_at - b.starts_at).map((b) => row(t, b));
});
on("PATCH", "/bookings/:id", (db, req, [id]) => {
  const { t, u } = auth(db);
  const b = t.bookings.find((x) => x.id === id && !["held", "expired"].includes(x.status));
  if (!b) throw err(404, "not_found", "Rendez-vous introuvable.");
  const body = req.body as { status?: string; start?: string; resource_id?: string };
  const c = contactOf(t, b);
  if (body.resource_id && body.resource_id !== b.resource_id) {
    if (!t.resources.some((r) => r.id === body.resource_id && r.is_active)) throw err(404, "not_found", "Collaborateur introuvable.");
    if (t.bookings.some((x) => x.id !== b.id && x.resource_id === body.resource_id && x.status === "confirmed" && x.starts_at < b.ends_at && b.starts_at < x.ends_at))
      throw err(409, "resource_busy", "Ce collaborateur a déjà un rendez-vous sur ce créneau.");
    b.resource_id = body.resource_id;
    b.events.push({ at: now(), actor: `user:${u.id}`, action: "reassigned" });
  }
  if (body.start) {
    const s = t.services.find((x) => x.id === b.service_id)!;
    const slot = takeSlot(t, s, body.start, b.id);
    Object.assign(b, { starts_at: slot.start, ends_at: slot.end, block: slot.block, resource_id: slot.resource_id });
    b.events.push({ at: now(), actor: `user:${u.id}`, action: "rescheduled" });
    cancelReminders(t, b);
    if (c) { notify(t, b, "client_rescheduled", c.email); scheduleReminder(t, b, c.email); }
  }
  if (body.status && body.status !== b.status) {
    b.status = body.status;
    b.events.push({ at: now(), actor: `user:${u.id}`, action: body.status });
    const cf = t.cases.find((x) => x.id === b.case_file_id);
    if (cf) cf.status = ({ cancelled: "cancelled", completed: "done", no_show: "no_show" } as Record<string, string>)[body.status] ?? cf.status;
    if (body.status === "cancelled") { cancelReminders(t, b); if (c) notify(t, b, "client_cancellation", c.email); }
  }
  return { id: b.id, starts_at: isoOf(b.starts_at), ends_at: isoOf(b.ends_at), status: b.status, resource_id: b.resource_id,
    resource_name: t.resources.find((r) => r.id === b.resource_id)?.name ?? "" };
});
on("GET", "/case-files", (db, req) => {
  const { t } = auth(db);
  const status = req.query.get("status"), q = (req.query.get("q") ?? "").toLowerCase();
  return t.cases.filter((c) => !status || c.status === status).map((c) => {
    const ct = t.contacts.find((x) => x.id === c.contact_id)!;
    const next = t.bookings.filter((b) => b.case_file_id === c.id && b.status === "confirmed").map((b) => b.starts_at).sort()[0];
    return { id: c.id, created_at: isoOf(c.created_at), status: c.status, summary: c.summary, completeness: c.completeness,
      first_name: ct.first_name, last_name: ct.last_name, email: ct.email, phone: ct.phone,
      service_name: t.services.find((s) => s.id === c.service_id)?.name ?? "", next_booking: next ? isoOf(next) : null };
  }).filter((r) => !q || [r.first_name, r.last_name, r.email, r.phone, r.summary].some((v) => (v ?? "").toLowerCase().includes(q)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
});
on("GET", "/case-files/:id", (db, _req, [id]) => {
  const { t } = auth(db);
  const c = t.cases.find((x) => x.id === id);
  if (!c) throw err(404, "not_found", "Dossier introuvable.");
  const s = t.services.find((x) => x.id === c.service_id);
  const bookings = t.bookings.filter((b) => b.case_file_id === c.id);
  return {
    case: { id: c.id, status: c.status, summary: c.summary, completeness: c.completeness, created_at: isoOf(c.created_at),
      service_name: s?.name ?? "", meeting_type: s?.meeting_type ?? "", source: c.source, answers: c.answers },
    contact: t.contacts.find((x) => x.id === c.contact_id),
    bookings: bookings.map((b) => ({ id: b.id, starts_at: isoOf(b.starts_at), status: b.status, resource_name: t.resources.find((r) => r.id === b.resource_id)?.name })),
    notes: [...c.notes].reverse().map((n) => ({ ...n, created_at: isoOf(n.created_at) })),
    files: t.files.filter((f) => f.case_file_id === c.id).map((f) => ({ id: f.id, original_name: f.original_name, mime_type: f.mime_type })),
    history: bookings.flatMap((b) => b.events).sort((a, b) => a.at - b.at).map((e) => ({ created_at: isoOf(e.at), actor: e.actor, action: e.action })),
    notifications: t.notifications.filter((n) => bookings.some((b) => b.id === n.booking_id)).sort((a, b) => a.scheduled_for - b.scheduled_for)
      .map((n) => ({ ...n, scheduled_for: isoOf(n.scheduled_for) })),
    consents: c.consents,
  };
});
on("PATCH", "/case-files/:id", (db, req, [id]) => {
  const { t } = auth(db);
  const c = t.cases.find((x) => x.id === id);
  if (!c) throw err(404, "not_found", "Dossier introuvable.");
  c.status = (req.body as { status: string }).status;
  return { id: c.id, status: c.status };
});
on("POST", "/case-files/:id/notes", (db, req, [id]) => {
  const { t, u } = auth(db);
  const c = t.cases.find((x) => x.id === id);
  if (!c) throw err(404, "not_found", "Dossier introuvable.");
  const n = { id: uuid(), body: String((req.body as { body: string }).body).trim(), created_at: now(), author: u.full_name };
  if (!n.body) throw err(422, "validation", "La note est vide.");
  c.notes.push(n);
  return { id: n.id, created_at: isoOf(n.created_at) };
});
on("GET", "/notifications", (db) => {
  const { t } = auth(db);
  return [...t.notifications].sort((a, b) => b.scheduled_for - a.scheduled_for).map((n) => ({ ...n, scheduled_for: isoOf(n.scheduled_for), sent_at: n.sent_at ? isoOf(n.sent_at) : null }));
});

// Paramètres
on("GET", "/settings/profile", (db) => {
  const { t } = auth(db);
  return { name: t.name, slug: t.slug, vertical: t.vertical, notification_email: t.notification_email, timezone: t.timezone,
    holidays_country: t.holidays_country, branding: t.branding, public_profile: t.public_profile, settings: t.settings,
    directory_listed: !!t.directory_listed, city: t.city ?? null, postal_code: t.postal_code ?? null };
});
on("PUT", "/settings/profile", (db, req) => {
  const { t } = auth(db);
  const b = req.body as Tenant & { name: string };
  if (!b.name || b.name.trim().length < 2) throw err(422, "validation", "Le nom est trop court.");
  const listed = b.directory_listed ?? t.directory_listed ?? false;
  const city = b.city === undefined || b.city === null ? t.city ?? null : b.city.trim() || null;
  if (listed && !city) throw err(422, "city_required", "Indiquez votre ville pour apparaître dans l'annuaire.");
  Object.assign(t, { name: b.name.trim(), notification_email: b.notification_email, timezone: b.timezone, holidays_country: b.holidays_country,
    branding: { ...b.branding, page: t.branding.page }, public_profile: b.public_profile, settings: { ...t.settings, ...b.settings },
    directory_listed: listed, city, postal_code: b.postal_code === undefined || b.postal_code === null ? t.postal_code ?? null : b.postal_code.trim() || null });
  return { ok: true };
});
// Personnalisation : en démonstration, les photos restent dans le navigateur.
const pageTeam = (t: Tenant) => t.resources.filter((r) => r.is_active).map((r) => ({ id: r.id, name: staffName(t, r.id), job_title: r.job_title ?? null, color: r.color ?? null, visible: t.hr?.profiles[r.id]?.public_visible !== false }));
on("GET", "/settings/page", (db) => { const { t } = auth(db); return { slug: t.slug, design: t.branding.page ?? null, team: pageTeam(t), max_photos: 60 }; });
on("PUT", "/settings/page", (db, req) => {
  const { t } = auth(db), b = req.body as { design: PageDesign; primary_color: string; accent_color: string; tagline?: string; description?: string };
  const handle = (v: string, host: string) => v.trim().replace(new RegExp(`^(https?://)?(www\\.|m\\.)?${host.replace(".", "\\.")}/`), "").split("?")[0].replace(/^@|\/$/g, "").replace(/^@/, "");
  const url = (v: string) => (v.trim() && !v.includes("://") ? `https://${v.trim()}` : v.trim());
  const l = b.design.links, design = { ...b.design, links: { instagram: handle(l.instagram, "instagram.com"), tiktok: handle(l.tiktok, "tiktok.com"), facebook: url(l.facebook), site: url(l.site) } };
  t.branding = { ...t.branding, page: design, primary_color: b.primary_color, accent_color: b.accent_color, cover_url: design.covers[0]?.id ?? null };
  t.public_profile = { ...t.public_profile, ...(b.tagline !== undefined ? { tagline: b.tagline } : {}), ...(b.description !== undefined ? { description: b.description } : {}) };
  return { design, cover_url: t.branding.cover_url };
});
on("POST", "/settings/page/create", (db) => { auth(db); return { design: null, ai: null, why: "absente" }; });   // aucune IA dans la démonstration : le studio compose avec ses règles
on("GET", "/settings/services", (db) => { const { t } = auth(db); return t.services.map((s) => ({ ...s, promo: promoOf(t, s) })); });

// Promotions
const checkPromo = (b: Promotion) => {
  if (!b.name?.trim()) throw err(422, "validation", "Donnez un nom à la promotion.");
  if (b.starts_on && b.ends_on && b.ends_on < b.starts_on) throw err(422, "validation", "La date de fin doit suivre la date de début.");
  if (!b.all_services && !b.service_ids.length) throw err(422, "validation", "Choisissez au moins une prestation.");
};
on("GET", "/promotions", (db) => {
  const { t } = auth(db), today = localDate(now(), t.timezone);
  return { ready: true, promotions: (t.promos ?? []).map((p) => ({ ...p, status: statusOf(p, today), label: promoLabel(p.kind, p.value), bookings: t.bookings.filter((b) => b.promo?.id === p.id && ["confirmed", "completed"].includes(b.status)).length })) };
});
on("POST", "/promotions", (db, req) => { const { t } = auth(db), b = req.body as Promotion; checkPromo(b); const id = uuid(); t.promos = [{ ...b, id }, ...(t.promos ?? [])]; return { id }; });
on("PUT", "/promotions/:id", (db, req, [id]) => { const { t } = auth(db), b = req.body as Promotion; checkPromo(b); t.promos = (t.promos ?? []).map((p) => (p.id === id ? { ...b, id } : p)); return { ok: true }; });
on("DELETE", "/promotions/:id", (db, _req, [id]) => { const { t } = auth(db); t.promos = (t.promos ?? []).filter((p) => p.id !== id); return { ok: true }; });

// Contact avec Veanio (démonstration : rien n'est envoyé)
const ticketOut = ({ messages, ...k }: DemoTicket) => ({ ...k, created_at: isoOf(k.created_at), updated_at: isoOf(k.updated_at) });
const ticketOf = (t: Tenant, id: string) => { const k = t.tickets?.find((x) => x.id === id); if (!k) throw err(404, "not_found", "Demande introuvable."); return k; };
on("GET", "/support", (db) => ({ ready: true, tickets: [...(auth(db).t.tickets ?? [])].sort((a, b) => b.updated_at - a.updated_at).map(ticketOut) }));
on("POST", "/support", (db, req) => {
  const { t, u } = auth(db), b = req.body as { topic: string; subject: string; body: string }, id = uuid(), at = now();
  t.tickets = [{ id, topic: b.topic, subject: b.subject.trim(), status: "open", unread_by_client: false, created_at: at, updated_at: at, messages: [
    { id: uuid(), author: "client", body: b.body.trim(), created_at: at, name: u.full_name },
    { id: uuid(), author: "veanio", body: "Démonstration : votre message n'est pas envoyé. Dans votre vrai espace, l'équipe Veanio vous répond ici et par e-mail.", created_at: at + 1, name: "Veanio" }] }, ...(t.tickets ?? [])];
  return { id };
});
on("GET", "/support/:id", (db, _req, [id]) => { const k = ticketOf(auth(db).t, id); k.unread_by_client = false; return { ...ticketOut(k), messages: k.messages.map((m) => ({ ...m, created_at: isoOf(m.created_at) })) }; });
on("POST", "/support/:id/messages", (db, req, [id]) => { const { t, u } = auth(db), k = ticketOf(t, id); k.messages.push({ id: uuid(), author: "client", body: (req.body as { body: string }).body.trim(), created_at: now(), name: u.full_name }); k.status = "open"; k.updated_at = now(); return { ok: true }; });
on("PUT", "/settings/services/:id", (db, req, [id]) => {
  const { t } = auth(db);
  const s = t.services.find((x) => x.id === id);
  if (!s) throw err(404, "not_found", "Prestation introuvable.");
  const b = req.body as Service;
  checkService(b);
  Object.assign(s, { ...b, id: s.id, key: s.key });
  return { ok: true };
});
on("POST", "/settings/services", (db, req) => {
  const { t } = auth(db);
  const b = req.body as Partial<Service> & { key: string; name: string; duration_min: number; meeting_type: string };
  if (!/^[a-z][a-z0-9_]{0,39}$/.test(b.key ?? "")) throw err(422, "validation", "Identifiant de prestation invalide.");
  if (t.services.some((x) => x.key === b.key)) throw err(409, "key_taken", "Cet identifiant de prestation existe déjà.");
  checkService(b as Service);
  const id = uuid();
  t.services.push({ buffer_before_min: 0, buffer_after_min: 0, slot_interval_min: 30, min_notice_min: 120, max_horizon_days: 60,
    price_display: null, price_cents: null, price_from: false, description: null, ...b, id, is_active: b.is_active ?? true,
    resource_ids: b.resource_ids?.length ? b.resource_ids : t.resources.map((r) => r.id) });
  return { id };
});
function checkService(b: Service) {
  if (!b.name || b.name.trim().length < 2) throw err(422, "validation", "Le nom de la prestation est trop court.");
  if (b.duration_min < 5 || b.duration_min > 600) throw err(422, "validation", "Durée entre 5 et 600 minutes.");
  if (b.price_cents !== null && b.price_cents !== undefined && (b.price_cents < 0 || !Number.isInteger(b.price_cents)))
    throw err(422, "validation", "Prix invalide.");
}
on("GET", "/settings/resources", (db) => auth(db).t.resources.map((r, i) => ({ ...r, color: r.color ?? TEAM_COLORS[i % TEAM_COLORS.length], user_id: null })));

// Équipe (démo : l'invitation n'envoie rien, l'accès apparaît comme « invité »).
const TEAM_COLORS = ["#2f6fed", "#e0663a", "#1f8a4c", "#9b51e0", "#d4a017", "#0e9aa7", "#c2185b", "#5d6d7e"];
function teamView(t: Tenant) {
  return {
    members: t.resources.map((r, i) => ({ id: r.id, name: r.name, job_title: r.job_title ?? null, color: r.color ?? TEAM_COLORS[i % TEAM_COLORS.length],
      is_active: r.is_active, email: i === 0 ? null : r.email ?? null, access: i === 0 ? "responsable" : r.email ? "invité" : null,
      upcoming: t.bookings.filter((b) => b.resource_id === r.id && b.status === "confirmed" && b.starts_at >= now()).length,
      service_ids: t.services.filter((s) => s.resource_ids.includes(r.id)).map((s) => s.id) })),
    services: t.services.filter((s) => s.is_active).map((s) => ({ id: s.id, name: s.name })),
  };
}
on("GET", "/team", (db) => teamView(auth(db).t));
on("GET", "/google-business", (db) => ({ link: `https://veanio.fr/r/${auth(db).t.slug}?utm_source=google&utm_medium=fiche`,
  available: false, connected: false, location_title: null, published_at: null, bookings: 0 }));
on("GET", "/instagram/muse", (db) => { auth(db); return { linked: false, created_at: null, last_at: null, url: "https://veanio.fr/api/mcp" }; });
on("POST", "/instagram/muse", () => { throw err(409, "demo", "La liaison avec Muse n'existe pas dans la démonstration. Créez votre compte pour l'utiliser."); });
on("GET", "/instagram", async (db) => {
  const { t } = auth(db), { demoTrends } = await import("./trends"), promo = (t.promos ?? []).find((p) => statusOf(p, localDate(now(), t.timezone)) === "running");
  const none = { followers: null, gained: null, views: null, reach: null, likes: null, comments: null, shares: null, posts: 0 };
  return { ready: true, available: false, connected: false, account: null, link: `https://veanio.fr/r/${t.slug}?utm_source=instagram&utm_medium=bio`,
    results: { today: isoOf(now()).slice(0, 10), bookings: { current: 6, previous: 4 }, current: none, previous: none, days: [], posts: [], best: null }, trends: (demoTrends("GET", "/crm/tendances", null) as { items: unknown[] }).items,
    facts: { name: t.name, vertical: t.vertical, city: t.city ?? null, services: t.services.filter((s) => s.is_active).map((s) => ({ name: s.name, price_display: s.price_display })), rating: demoRating(), promo: promo ? { name: promo.name, label: promoLabel(promo.kind, promo.value), ends_on: promo.ends_on } : null } };
});
on("GET", "/referral", (db) => {
  const code = auth(db).t.name.normalize("NFD").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6) + "7K2";
  return { code, link: `https://veanio.fr/inscription?parrain=${code}`, months_earned: 0, referrals: [], gifts: [] };
});
on("POST", "/team", (db, req) => {
  const { t } = auth(db);
  const b = req.body as { name: string; job_title?: string | null; email?: string | null };
  const r = { id: uuid(), name: b.name, is_active: true, rules: t.resources[0]?.rules.map((x) => ({ ...x })) ?? [],
    color: TEAM_COLORS[t.resources.length % TEAM_COLORS.length], job_title: b.job_title ?? null, email: b.email ?? null };
  t.resources.push(r);
  t.services.forEach((s) => s.resource_ids.push(r.id));
  return { id: r.id };
});
on("PATCH", "/team/:id", (db, req, [id]) => {
  const { t } = auth(db);
  const r = t.resources.find((x) => x.id === id);
  if (!r) throw err(404, "not_found", "Collaborateur introuvable.");
  const b = req.body as { name?: string; color?: string; is_active?: boolean; service_ids?: string[] };
  if (b.is_active === false && !t.resources.some((x) => x.id !== id && x.is_active)) throw err(409, "last_member", "Il faut garder au moins un collaborateur actif.");
  if (b.name) r.name = b.name;
  if (b.color) r.color = b.color;
  if (b.is_active !== undefined) r.is_active = b.is_active;
  if (b.service_ids) t.services.forEach((s) => { s.resource_ids = s.resource_ids.filter((x) => x !== id); if (b.service_ids!.includes(s.id)) s.resource_ids.push(id); });
  return teamView(t).members.find((m) => m.id === id);
});
on("POST", "/team/:id/access", (db, req, [id]) => {
  const { t } = auth(db);
  const r = t.resources.find((x) => x.id === id);
  if (!r) throw err(404, "not_found", "Collaborateur introuvable.");
  r.email = (req.body as { email: string }).email;
  return teamView(t).members.find((m) => m.id === id);
});
on("DELETE", "/team/:id/access", (db, _req, [id]) => {
  const r = auth(db).t.resources.find((x) => x.id === id);
  if (r) r.email = null;
  return { ok: true };
});
on("PUT", "/settings/resources/:id/availability", (db, req, [id]) => {
  const { t } = auth(db);
  const r = t.resources.find((x) => x.id === id);
  if (!r) throw err(404, "not_found", "Collaborateur introuvable.");
  const rules = (req.body as { rules: Rule[] }).rules;
  for (const x of rules) if (x.end_time <= x.start_time) throw err(422, "validation", "L'heure de fin doit suivre l'heure de début.");
  for (let d = 1; d <= 7; d++) {
    const day = rules.filter((x) => x.weekday === d).sort((a, b) => a.start_time.localeCompare(b.start_time));
    for (let i = 1; i < day.length; i++) if (day[i].start_time < day[i - 1].end_time) throw err(422, "validation", "Plages horaires qui se chevauchent.");
  }
  r.rules = rules;
  return { ok: true };
});
on("GET", "/settings/time-off", (db) => auth(db).t.time_off.filter((o) => o.ends_at > now()).sort((a, b) => a.starts_at - b.starts_at)
  .map((o) => ({ ...o, starts_at: isoOf(o.starts_at), ends_at: isoOf(o.ends_at) })));
on("POST", "/settings/time-off", (db, req) => {
  const { t } = auth(db);
  const b = req.body as { resource_id: string | null; starts_at: string; ends_at: string; reason: string | null };
  const o = { id: uuid(), resource_id: b.resource_id ?? null, starts_at: Date.parse(b.starts_at), ends_at: Date.parse(b.ends_at), reason: b.reason };
  if (!(o.ends_at > o.starts_at)) throw err(422, "validation", "La fin doit suivre le début.");
  t.time_off.push(o);
  return { id: o.id };
});
on("DELETE", "/settings/time-off/:id", (db, _req, [id]) => { const { t } = auth(db); if (t.hr?.absences.some((a) => a.time_off_id === id)) throw err(409, "hr_absence", "Cette absence se gère dans la rubrique Employés."); t.time_off = t.time_off.filter((o) => o.id !== id); });
on("GET", "/settings/flow", (db) => {
  const { t } = auth(db);
  const pub = published(t);
  const draft = t.flow.versions.find((v) => v.published_at === null);
  return { name: t.flow.name, published: { ...pub, published_at: isoOf(pub.published_at!) }, draft: draft ?? null,
    history: t.flow.versions.map((v) => ({ version: v.version, published_at: v.published_at ? isoOf(v.published_at) : null })) };
});
on("PUT", "/settings/flow/draft", (db, req) => {
  const { t } = auth(db);
  const def = (req.body as { definition: FlowDefinition }).definition;
  const problem = checkDefinition(def);
  if (problem) throw err(422, "invalid_flow", "Le parcours contient des erreurs.", { errors: [{ loc: "parcours", message: problem }] });
  let draft = t.flow.versions.find((v) => v.published_at === null);
  if (!draft) {
    draft = { id: uuid(), version: Math.max(...t.flow.versions.map((v) => v.version)) + 1, definition: def, published_at: null };
    t.flow.versions.push(draft);
  } else draft.definition = def;
  return { draft_id: draft.id };
});
on("POST", "/settings/flow/publish", (db) => {
  const { t } = auth(db);
  const draft = t.flow.versions.find((v) => v.published_at === null);
  if (!draft) throw err(409, "no_draft", "Aucun brouillon à publier.");
  draft.published_at = now();
  t.flow.published_version_id = draft.id;
  return { published_version: draft.version };
});

// Complément Planity (démo : pas de réception d'emails, l'adresse n'est pas créée).
const complementOf = (t: Tenant) => ({ ...(t.settings.complement ?? { enabled: false, provider: "Planity", booking_url: null }),
  inbound_address: null, inbound_ready: false, counts: { upcoming: 0, total: 0 }, recent: [] });
on("GET", "/complement", (db) => complementOf(auth(db).t));
on("PUT", "/complement", (db, req) => {
  const { t } = auth(db);
  const b = req.body as { enabled: boolean; booking_url?: string | null };
  let url = (b.booking_url ?? "").trim() || null;
  if (url && !url.startsWith("http")) url = `https://${url}`;
  t.settings.complement = { enabled: !!b.enabled, provider: "Planity", booking_url: url };
  return complementOf(t);
});

// Page publique et parcours
on("GET", "/public/:slug", (db, _req, [slug]) => {
  const t = publicTenant(db, slug);
  const pub = published(t);
  track(t, "page_view");
  return { slug: t.slug, name: t.name, vertical: t.vertical, timezone: t.timezone, branding: t.branding, profile: t.public_profile,
    team: (t.branding.page as PageDesign | undefined)?.sections?.some((s) => s.key === "equipe" && s.on) ? pageTeam(t).filter((m) => m.visible).map((m) => ({ ...m, ...(t.branding.page as PageDesign).team[m.id] })) : [],
    directory: t.directory_listed ? { listed: true, postal_code: t.postal_code ?? null, city: t.city ?? null, alternatives: !!t.settings.show_alternatives } : null,
    rating: demoRating(), cancel_notice_min: t.settings.cancel_notice_min,
    accepting_bookings: !t.settings.complement?.enabled,
    external_booking: t.settings.complement?.enabled && t.settings.complement.booking_url ? { provider: "Planity", url: t.settings.complement.booking_url } : null,
    services: t.services.filter((s) => s.is_active).map((s) => svcPublic(priced(t, s)))
      .map((s) => (t.branding.show_prices === false ? { ...s, price_label: null, price_cents: null, price_display: null, promo: s.promo && { ...s.promo, price_cents: null, old_price_cents: null, old_price_label: null } } : s)), flow: { version_id: pub.id, intro: pub.definition.intro } };
});
on("POST", "/public/:slug/sessions", (db, req, [slug]) => {
  const t = publicTenant(db, slug);
  const pub = published(t);
  const s = { id: uuid(), token: uuid(), flow_version_id: pub.id, answers: {}, status: "in_progress",
    source: ((req.body as { source?: Record<string, string> })?.source) ?? {}, case_file_id: null };
  t.sessions.push(s);
  track(t, "flow_start", s.id);
  const def = defOf(t, pub.id);
  return { session_id: s.id, resume_token: s.token, definition: def, state: state(def, {}), answers: {} };
});
on("GET", "/public/:slug/sessions/:id", (db, req, [slug, id]) => {
  const t = publicTenant(db, slug);
  const s = sessionOf(t, id, req);
  const def = defOf(t, s.flow_version_id);
  return { session_id: s.id, status: s.status, definition: def, answers: s.answers, state: state(def, s.answers),
    hold: holdView(activeHold(t, s.id)), files: t.files.filter((f) => f.session_id === s.id).map((f) => ({ id: f.id, original_name: f.original_name })) };
});
on("PUT", "/public/:slug/sessions/:id/answers", (db, req, [slug, id]) => {
  const t = publicTenant(db, slug);
  const s = sessionOf(t, id, req);
  if (s.status !== "in_progress") throw err(409, "already_completed", "Cette demande est déjà envoyée.");
  const def = defOf(t, s.flow_version_id);
  const body = req.body as { step: string; value: unknown };
  const w = walk(def, s.answers);
  if (body.step !== w.current && !w.visited.includes(body.step)) throw err(409, "step_not_reachable", "Cette question n'est pas encore accessible.");
  const step = def.steps.find((x) => x.id === body.step);
  if (!step) throw err(404, "unknown_step", "Question inconnue.");
  try { s.answers = { ...s.answers, [step.id]: validateAnswer(step, body.value) }; } catch (e) {
    if (e instanceof AnswerError) throw err(422, "invalid_answer", e.message, { step: e.step });
    throw e;
  }
  track(t, "step_answer", s.id, step.id);
  const st = state(def, s.answers);
  let hold = activeHold(t, s.id);
  if (hold && st.service_key && t.services.find((x) => x.key === st.service_key)?.id !== hold.service_id) { hold.status = "expired"; hold = undefined; }
  return { answers: s.answers, state: st, hold: holdView(hold) };
});
on("POST", "/public/:slug/sessions/:id/files", async (db, req, [slug, id]) => {
  const t = publicTenant(db, slug);
  const s = sessionOf(t, id, req);
  const file = req.form?.get("file") as File | null;
  if (!file) throw err(422, "invalid_file", "Fichier manquant.");
  if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type)) throw err(422, "invalid_file", "Format accepté : JPEG, PNG, WebP ou PDF.");
  if (file.size > 10 * 1024 * 1024) throw err(422, "invalid_file", "Fichier trop volumineux (10 Mo maximum).");
  const f = { id: uuid(), session_id: s.id, case_file_id: null, original_name: file.name.slice(0, 120),
    mime_type: file.type === "application/pdf" ? file.type : "image/jpeg", data_url: await readImage(file) };
  t.files.push(f);
  return { id: f.id, name: file.name };
});
on("GET", "/public/:slug/sessions/:id/slots", (db, req, [slug, id]) => {
  const t = publicTenant(db, slug);
  const s = sessionOf(t, id, req);
  const svc = qualified(t, s);
  // Les créneaux bloqués par ce même parcours restent visibles pour pouvoir être re-choisis.
  const own = activeHold(t, s.id);
  track(t, "slots_view", s.id);
  const staff = staffChoices(t, svc), who = req.query.get("staff");
  if (who && staff.mode !== "off" && !staff.members.some((m) => m.id === who)) throw err(409, "staff_unavailable", "Cette personne n'est plus proposée. Choisissez-en une autre.");
  const r = slotsResponse(t, svc, req.query.get("from"), Number(req.query.get("days") ?? 7), own?.id, staff.mode === "off" ? null : who);
  return { ...r, staff, days: staff.mode === "required" && !who ? [] : r.days };
});
on("POST", "/public/:slug/sessions/:id/hold", (db, req, [slug, id]) => {
  const t = publicTenant(db, slug);
  const s = sessionOf(t, id, req);
  if (s.status !== "in_progress") throw err(409, "already_completed", "Cette demande est déjà envoyée.");
  const svc = qualified(t, s);
  for (const b of t.bookings) if (b.session_id === s.id && b.status === "held") b.status = "expired";
  const { start, staff } = req.body as { start: string; staff?: string | null };
  const mode = staffChoices(t, svc).mode, who = mode === "off" ? null : staff ?? null;
  if (mode === "required" && !who) throw err(422, "staff_required", "Choisissez d'abord avec qui vous souhaitez prendre rendez-vous.");
  const slot = takeSlot(t, svc, start, undefined, who);
  const b: Booking = { id: uuid(), session_id: s.id, case_file_id: null, service_id: svc.id, resource_id: slot.resource_id, starts_at: slot.start,
    ends_at: slot.end, block: slot.block, status: "held", hold_expires_at: now() + HOLD_MIN * MIN, location: null, token: uuid(), events: [], staff_requested: !!who, promo: promoOf(t, svc) };
  t.bookings.push(b);
  track(t, "hold", s.id);
  return { hold: holdView(b) };
});
on("POST", "/public/:slug/sessions/:id/confirm", (db, req, [slug, id]) => {
  const t = publicTenant(db, slug);
  const s = sessionOf(t, id, req);
  if (s.status === "completed") {
    const done = t.bookings.find((b) => b.session_id === s.id && b.status === "confirmed");
    if (done) return bookingView(t, done, true);
  }
  const body = req.body as { first_name: string; last_name: string; email: string; phone: string; accept_privacy: boolean;
    address: { line: string; postal_code: string; city: string } | null };
  if (!body.accept_privacy) throw err(422, "privacy_required", "Merci d'accepter le traitement de vos données pour ce rendez-vous.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email ?? "")) throw err(422, "validation", "Email invalide.");
  if (body.phone && !/^\+?[0-9 .()-]{6,20}$/.test(body.phone)) throw err(422, "invalid_phone", "Numéro de téléphone invalide.");
  const svc = qualified(t, s);
  const held = activeHold(t, s.id);
  if (!held || held.service_id !== svc.id) throw err(409, "hold_expired", "Le créneau n'est plus réservé pour vous. Merci d'en choisir un nouveau.");
  if (svc.meeting_type === "on_site") {
    if (!body.address) throw err(422, "address_required", "L'adresse du rendez-vous est nécessaire.");
    const pc = body.address.postal_code.replace(/\s/g, "");
    if (t.settings.postal_prefixes.length && !t.settings.postal_prefixes.some((p) => pc.startsWith(p)))
      throw err(422, "out_of_area", "Désolé, cette adresse est en dehors de notre zone d'intervention.");
  }
  if (["on_site", "phone"].includes(svc.meeting_type) && !body.phone) throw err(422, "phone_required", "Un numéro de téléphone est nécessaire pour ce rendez-vous.");
  const def = defOf(t, s.flow_version_id);
  const items = summarize(def, s.answers);
  const contact = { id: uuid(), first_name: body.first_name.trim(), last_name: body.last_name?.trim() || null, email: body.email,
    phone: body.phone?.trim() || null, address: svc.meeting_type === "on_site" ? body.address : null };
  t.contacts.push(contact);
  const answered = items.filter((i) => isAnswered(i.value)).length;
  const cf = { id: uuid(), contact_id: contact.id, service_id: svc.id, status: "new", summary: summaryText(items), answers: items,
    completeness: Math.min(100, Math.round((85 * answered) / Math.max(items.length, 1)) + (contact.phone ? 15 : 0)),
    source: s.source, created_at: now(), notes: [],
    consents: [{ channel: "email", purpose: "transactional", granted: true }] };
  t.cases.push(cf);
  for (const f of t.files) if (f.session_id === s.id) f.case_file_id = cf.id;
  Object.assign(held, { status: "confirmed", hold_expires_at: null, case_file_id: cf.id, location: contact.address });
  held.events.push({ at: now(), actor: "client", action: "confirmed" });
  s.status = "completed";
  s.case_file_id = cf.id;
  track(t, "booking", s.id);
  notify(t, held, "client_confirmation", contact.email);
  notify(t, held, "business_new_booking", t.notification_email);
  scheduleReminder(t, held, contact.email);
  return bookingView(t, held, true);
});
on("POST", "/public/:slug/events", (db, req, [slug]) => {
  const t = publicTenant(db, slug);
  const b = req.body as { session_id: string; type: string; step: string };
  track(t, b.type, b.session_id, b.step);
});

// Lien de gestion du rendez-vous
function managed(db: DB, slug: string, token: string) {
  const t = publicTenant(db, slug);
  const b = t.bookings.find((x) => x.token === token && x.status !== "held" && x.status !== "expired");
  if (!b) throw err(404, "not_found", "Rendez-vous introuvable.");
  return { t, b };
}
on("GET", "/public/:slug/manage/:token", (db, _r, [slug, token]) => { const { t, b } = managed(db, slug, token); return bookingView(t, b); });
on("POST", "/public/:slug/manage/:token/cancel", (db, _r, [slug, token]) => {
  const { t, b } = managed(db, slug, token);
  if (!bookingView(t, b).can_modify) throw err(409, "too_late", "Ce rendez-vous ne peut plus être modifié en ligne. Contactez l'entreprise.");
  b.status = "cancelled";
  b.events.push({ at: now(), actor: "client", action: "cancelled" });
  const cf = t.cases.find((x) => x.id === b.case_file_id);
  if (cf) cf.status = "cancelled";
  cancelReminders(t, b);
  const c = contactOf(t, b);
  if (c) notify(t, b, "client_cancellation", c.email);
  notify(t, b, "business_cancellation", t.notification_email);
  return bookingView(t, b);
});
// Annuaire (démonstration : uniquement les espaces créés dans ce navigateur)
const TRADES: Record<string, string> = { renovation: "Rénovation de l'habitat", demenagement: "Déménagement", garage: "Garage et atelier automobile",
  immobilier: "Agence immobilière", coiffure: "Salon de coiffure", ongles: "Prothésiste ongulaire",
  menage: "Ménage à domicile", garde_enfants: "Baby-sitting et garde d'enfants",
  creche: "Crèche et micro-crèche", pet_sitting: "Pet sitting et garde d'animaux", bien_etre: "Bien-être et massage", coaching: "Coaching et accompagnement", sport: "Coach sportif et cours particuliers" };
const norm = (v: string) => v.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[-']/g, " ").toLowerCase().trim();
function nextSlot(t: Tenant) {
  const s = [...t.services].filter((x) => x.is_active).sort((a, b) => a.duration_min - b.duration_min)[0];
  if (!s) return { next_slot: null, next_service: null };
  const today = localDate(now(), t.timezone);
  const first = slotsFor(t, s, today, plusDays(today, 13))[0];
  return { next_slot: first ? isoOf(first.start) : null, next_service: first ? s.name : null };
}
on("GET", "/directory/trades", () => Object.entries(TRADES).map(([key, label]) => ({ key, label })));
on("GET", "/directory/search", (db, req) => {
  const metier = req.query.get("metier"), place = (req.query.get("ville") ?? "").trim();
  const nom = norm(req.query.get("nom") ?? ""), exclure = req.query.get("exclure");
  if (metier && !TRADES[metier]) throw err(422, "unknown_trade", "Métier inconnu.");
  const items = db.tenants.filter((t) => t.directory_listed && t.city && (!metier || t.vertical === metier)
    && t.slug !== exclure && (!nom || norm(t.name).includes(nom))
    && (!place || norm(t.city).startsWith(norm(place)) || (t.postal_code ?? "").replace(/ /g, "").startsWith(place.replace(/ /g, ""))))
    .map((t) => {
      const prices = t.services.filter((s) => s.is_active && s.price_cents !== null).map((s) => s.price_cents as number);
      const showPrices = (t.branding as { show_prices?: boolean }).show_prices !== false;
      return { slug: t.slug, name: t.name, vertical: t.vertical, trade: TRADES[t.vertical] ?? "Autre activité", city: t.city, postal_code: t.postal_code ?? null,
        tagline: String((t.public_profile as { tagline?: string }).tagline ?? ""), has_logo: !!(t.branding as { logo_url?: string }).logo_url,
        has_cover: !!(t.branding as { cover_url?: string }).cover_url, services: t.services.filter((s) => s.is_active).length,
        price_from: showPrices && prices.length ? `dès ${(Math.min(...prices) / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" }).replace(",00", "")}` : null,
        logo_url: (t.branding as { logo_url?: string }).logo_url ?? null, cover_url: (t.branding as { cover_url?: string }).cover_url ?? null,
        ...nextSlot(t) };
    });
  return { items, page: 1, has_more: false, trade: metier ? TRADES[metier] : null, place: place || null };
});

// « Retrouver mon rendez-vous » : la démonstration n'envoie pas d'email, elle affiche directement les liens.
on("POST", "/public/:slug/manage/lookup", (db, req, [slug]) => {
  const t = publicTenant(db, slug);
  const email = String((req.body as { email: string }).email ?? "").trim().toLowerCase();
  const links = t.bookings
    .filter((b) => b.status === "confirmed" && b.starts_at > now() && contactOf(t, b)?.email.toLowerCase() === email)
    .sort((a, b) => a.starts_at - b.starts_at)
    .map((b) => ({ starts_at: isoOf(b.starts_at), service_name: t.services.find((x) => x.id === b.service_id)?.name ?? "", manage_url: manageUrl(t, b) }));
  return { ok: true, demo_links: links };
});

// Formulaires du site vitrine (rendez-vous commercial, vendeurs) : simulés en démonstration
on("POST", "/leads/meeting", (_db, req) => {
  const b = req.body as { accept_privacy: boolean; mode: string; city: string };
  if (!b.accept_privacy) throw err(422, "privacy_required", "Merci d'accepter le traitement de vos données pour cette demande.");
  if (b.mode === "physique" && !b.city?.trim()) throw err(422, "city_required", "Indiquez la ville où vous rencontrer.");
  return { ok: true };
});
on("POST", "/leads/demo", (_db, req) => {
  if (!(req.body as { accept_privacy: boolean }).accept_privacy) throw err(422, "privacy_required", "Cochez la case pour que nous puissions vous recontacter.");
  return { ok: true, token: null };
});
on("POST", "/leads/reseller", (_db, req) => {
  if (!(req.body as { accept_privacy: boolean }).accept_privacy) throw err(422, "privacy_required", "Merci d'accepter le traitement de vos données pour cette demande.");
  return { ok: true };
});

// Demandes hors réservation (SAV, question, autre) et boîte Messages
on("POST", "/public/:slug/requests", (db, req, [slug]) => {
  const t = publicTenant(db, slug);
  const b = req.body as { kind: string; name: string; email: string | null; phone: string; message: string; accept_privacy: boolean };
  if (!b.accept_privacy) throw err(422, "privacy_required", "Merci d'accepter le traitement de vos données pour cette demande.");
  if (!b.email && !b.phone?.trim()) throw err(422, "contact_required", "Indiquez un email ou un téléphone pour être recontacté.");
  const r = { id: uuid(), kind: b.kind, name: b.name.trim(), email: b.email || null, phone: b.phone?.trim() || null,
    message: b.message.trim(), status: "new", created_at: now(), handled_at: null };
  (t.requests ??= []).unshift(r);
  return { id: r.id, ok: true };
});
const requestView = (r: NonNullable<Tenant["requests"]>[number]) => ({ ...r, created_at: isoOf(r.created_at), handled_at: r.handled_at ? isoOf(r.handled_at) : null });
on("GET", "/requests", (db) => {
  const { t } = auth(db);
  const items = t.requests ?? [];
  return { items: items.map(requestView), unread: items.filter((r) => r.status === "new").length };
});
on("PATCH", "/requests/:id", (db, req, [id]) => {
  const { t } = auth(db);
  const r = (t.requests ?? []).find((x) => x.id === id);
  if (!r) throw err(404, "not_found", "Demande introuvable.");
  r.status = (req.body as { status: string }).status;
  r.handled_at = r.status === "handled" ? now() : null;
  return requestView(r);
});
on("DELETE", "/requests/:id", (db, _r, [id]) => {
  const { t } = auth(db);
  if (!(t.requests ?? []).some((x) => x.id === id)) throw err(404, "not_found", "Demande introuvable.");
  t.requests = (t.requests ?? []).filter((x) => x.id !== id);
});

on("GET", "/public/:slug/manage/:token/slots", (db, req, [slug, token]) => {
  const { t, b } = managed(db, slug, token);
  return slotsResponse(t, t.services.find((x) => x.id === b.service_id)!, req.query.get("from"), Number(req.query.get("days") ?? 7), b.id, b.staff_requested ? b.resource_id : null);
});
on("POST", "/public/:slug/manage/:token/reschedule", (db, req, [slug, token]) => {
  const { t, b } = managed(db, slug, token);
  if (!bookingView(t, b).can_modify) throw err(409, "too_late", "Ce rendez-vous ne peut plus être modifié en ligne. Contactez l'entreprise.");
  const slot = takeSlot(t, t.services.find((x) => x.id === b.service_id)!, (req.body as { start: string }).start, b.id, b.staff_requested ? b.resource_id : null);
  Object.assign(b, { starts_at: slot.start, ends_at: slot.end, block: slot.block, resource_id: slot.resource_id });
  b.events.push({ at: now(), actor: "client", action: "rescheduled" });
  cancelReminders(t, b);
  const c = contactOf(t, b);
  if (c) { notify(t, b, "client_rescheduled", c.email); scheduleReminder(t, b, c.email); }
  notify(t, b, "business_rescheduled", t.notification_email);
  return bookingView(t, b);
});

// Agenda du pro (mêmes règles que venio/modules/agenda.py)
function agendaRow(t: Tenant, b: Booking, clients = demoClients(t)) {
  const s = t.services.find((x) => x.id === b.service_id)!;
  const ri = t.resources.findIndex((r) => r.id === b.resource_id);
  const c = contactOf(t, b), cf = t.cases.find((x) => x.id === b.case_file_id);
  const k = c ? clients.find((x) => x.key === demoKey(c)) : undefined;
  return { ...row(t, b), ends_at: isoOf(b.ends_at), service_id: b.service_id, resource_id: b.resource_id, resource_name: t.resources[ri]?.name ?? "",
    resource_color: t.resources[ri]?.color ?? TEAM_COLORS[Math.max(0, ri) % TEAM_COLORS.length], price_cents: b.promo?.price_cents ?? s.price_cents ?? null, price_from: !!s.price_from, promo: b.promo ?? null, meeting_type: s.meeting_type, staff_requested: !!b.staff_requested,
    location: b.location, note: cf?.notes.at(-1)?.body ?? null, origin: cf?.source.manual ? "manual" : cf?.source.mc ? "missed_call" : "online", deposit: null,
    client: k ? { key: k.key, visits: k.visits, no_shows: k.no_shows, cancelled: 0, last_visit: k.last_visit, favorite: k.favorite } : null };
}
const agendaRows = (t: Tenant, list: Booking[]) => { const clients = demoClients(t); return list.map((b) => agendaRow(t, b, clients)); };
const shown = (t: Tenant) => t.bookings.filter((b) => !["held", "expired"].includes(b.status));
const agendaBooking = (t: Tenant, id: string) => { const b = shown(t).find((x) => x.id === id); if (!b) throw err(404, "not_found", "Rendez-vous introuvable."); return b; };
/** Contrôles de placement : hors horaires et période bloquée se confirment, un chevauchement jamais. */
function checkPlace(t: Tenant, resource_id: string, a: number, z: number, force: boolean, ignore?: string) {
  if (t.bookings.some((x) => blocking(x, ignore) && x.resource_id === resource_id && x.starts_at < z && a < x.ends_at)) throw err(409, "slot_busy", "Il y a déjà un rendez-vous sur ce créneau.", { forceable: false });
  if (force) return;
  const off = t.time_off.find((o) => (!o.resource_id || o.resource_id === resource_id) && o.starts_at < z && a < o.ends_at);
  if (off) throw err(409, "time_off", `Cette période est bloquée${off.reason ? ` (${off.reason})` : ""}.`, { forceable: true });
  const day = localDate(a, t.timezone);
  if (isHoliday(t.holidays_country, day)) throw err(409, "holiday", "Ce jour est férié.", { forceable: true });
  const wd = ((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
  const ok = t.resources.find((r) => r.id === resource_id)?.rules.some((r) => r.weekday === wd && zonedToUtc(day, r.start_time, t.timezone) <= a && z <= zonedToUtc(day, r.end_time, t.timezone));
  if (!ok) throw err(409, "outside_hours", "Ce créneau est en dehors des horaires d'ouverture.", { forceable: true });
}
on("GET", "/agenda", (db, req) => {
  const { t } = auth(db);
  const from = req.query.get("from")!, to = req.query.get("to")!;
  const holidays: string[] = [];
  for (let d = from; d <= to; d = plusDays(d, 1)) if (isHoliday(t.holidays_country, d)) holidays.push(d);
  return {
    bookings: agendaRows(t, shown(t).filter((b) => { const d = localDate(b.starts_at, t.timezone); return d >= from && d <= to; }).sort((a, b) => a.starts_at - b.starts_at)),
    resources: t.resources.map((r, i) => ({ id: r.id, name: r.name, is_active: r.is_active, color: r.color ?? TEAM_COLORS[i % TEAM_COLORS.length], rules: r.rules.map((x) => ({ weekday: x.weekday, start: x.start_time.slice(0, 5), end: x.end_time.slice(0, 5) })) })),
    time_off: t.time_off.filter((o) => localDate(o.starts_at, t.timezone) <= to && localDate(o.ends_at, t.timezone) >= from).map((o) => ({ ...o, starts_at: isoOf(o.starts_at), ends_at: isoOf(o.ends_at) })),
    holidays,
  };
});
on("GET", "/agenda/search", (db, req) => {
  const { t } = auth(db);
  const q = (req.query.get("q") ?? "").toLowerCase(), digits = q.replace(/\D/g, "");
  return agendaRows(t, shown(t).filter((b) => { const c = contactOf(t, b); return !!c && (`${c.first_name} ${c.last_name ?? ""}`.toLowerCase().includes(q) || (digits.length >= 4 && (c.phone ?? "").replace(/\D/g, "").includes(digits))); })
    .sort((a, b) => Number(b.starts_at >= now()) - Number(a.starts_at >= now()) || Math.abs(a.starts_at - now()) - Math.abs(b.starts_at - now())).slice(0, 20));
});
on("GET", "/agenda/slots", (db, req) => {
  const { t } = auth(db);
  const s = t.services.find((x) => x.id === req.query.get("service_id"));
  if (!s) throw err(404, "not_found", "Prestation introuvable.");
  const from = req.query.get("from")!, who = req.query.get("resource_id");
  const spec = req.query.get("online") === "true" ? s : { ...s, min_notice_min: 0, max_horizon_days: 365 };
  const days = new Map<string, { start: string; time: string }[]>();
  for (const x of slotsFor(t, spec, from, plusDays(from, Number(req.query.get("days") ?? 7) - 1), req.query.get("ignore") ?? undefined)) {
    if (who && !x.resource_ids.includes(who)) continue;
    const d = localDate(x.start, t.timezone);
    days.set(d, [...(days.get(d) ?? []), { start: isoOf(x.start), time: localTime(x.start, t.timezone) }]);
  }
  return { days: [...days.entries()].map(([date, slots]) => ({ date, slots })) };
});
on("POST", "/agenda/bookings", (db, req) => {
  const { t, u } = auth(db);
  const b = req.body as { service_id: string; resource_id: string; start: string; duration_min: number | null; client_key?: string; first_name?: string; last_name?: string; phone?: string;
    email?: string; address?: string; note?: string; notify: boolean; promo?: boolean; force: boolean; repeat_weeks: number; repeat_count: number };
  const s = t.services.find((x) => x.id === b.service_id);
  if (!s) throw err(404, "not_found", "Prestation introuvable.");
  const len = (b.duration_min ?? s.duration_min) * MIN, first = Date.parse(b.start), day0 = localDate(first, t.timezone), time = localTime(first, t.timezone);
  checkPlace(t, b.resource_id, first, first + len, b.force);
  let contact = b.client_key ? t.contacts.find((c) => demoKey(c) === b.client_key) : undefined;
  if (!contact) {
    if (!b.first_name?.trim()) throw err(422, "name_required", "Indiquez au moins le prénom ou le nom du client.");
    contact = { id: uuid(), first_name: b.first_name.trim(), last_name: b.last_name?.trim() || null, email: b.email?.trim() ?? "", phone: b.phone?.trim() || null, address: null };
    t.contacts.push(contact);
  }
  const created: { id: string }[] = [], skipped: { start: string; reason: string }[] = [];
  for (let i = 0; i < (b.repeat_weeks ? b.repeat_count : 1); i++) {
    const start = i ? zonedToUtc(plusDays(day0, 7 * i * b.repeat_weeks), time, t.timezone) : first;
    try { checkPlace(t, b.resource_id, start, start + len, b.force); } catch (e) { skipped.push({ start: isoOf(start), reason: (e as Error).message }); continue; }
    const cf = { id: uuid(), contact_id: contact.id, service_id: s.id, status: "confirmed", summary: "Rendez-vous ajouté depuis l'agenda", answers: [], completeness: 100, source: { manual: "1" } as Record<string, string>,
      created_at: now(), notes: b.note?.trim() ? [{ id: uuid(), body: b.note.trim(), created_at: now(), author: u.full_name }] : [], consents: [] };
    t.cases.push(cf);
    const bk: Booking = { id: uuid(), session_id: null, status: "confirmed", hold_expires_at: null, token: uuid(), service_id: s.id, resource_id: b.resource_id, case_file_id: cf.id, starts_at: start, ends_at: start + len, block: [start, start + len],
      location: b.address?.trim() ? { line: b.address.trim() } : null, events: [{ at: now(), actor: `user:${u.id}`, action: "created_by_business" }], promo: b.promo === false ? null : promoOf(t, s) };
    t.bookings.push(bk);
    if (b.notify && contact.email && start > now()) { if (!i) notify(t, bk, "client_confirmation", contact.email); scheduleReminder(t, bk, contact.email); }
    created.push({ id: bk.id });
  }
  return { created, skipped, emailed: !!(b.notify && contact.email && first > now()) };
});
on("PATCH", "/agenda/bookings/:id", (db, req, [id]) => {
  const { t, u } = auth(db);
  const b = agendaBooking(t, id);
  const body = req.body as { start?: string; resource_id?: string | null; duration_min?: number; notify?: boolean; force?: boolean };
  if (b.status !== "confirmed") throw err(409, "not_confirmed", "Seul un rendez-vous confirmé peut être déplacé.");
  const start = body.start ? Date.parse(body.start) : b.starts_at, end = start + (body.duration_min ? body.duration_min * MIN : b.ends_at - b.starts_at), who = body.resource_id ?? b.resource_id;
  checkPlace(t, who, start, end, !!body.force, b.id);
  const moved = start !== b.starts_at, c = contactOf(t, b);
  if (who !== b.resource_id) b.staff_requested = false;
  Object.assign(b, { starts_at: start, ends_at: end, block: [start, end], resource_id: who });
  b.events.push({ at: now(), actor: `user:${u.id}`, action: moved ? "rescheduled" : "resized" });
  const emailed = !!(moved && body.notify !== false && c?.email && start > now());
  if (moved) cancelReminders(t, b);
  if (emailed) { notify(t, b, "client_rescheduled", c!.email); scheduleReminder(t, b, c!.email); }
  return { ok: true, emailed };
});
on("GET", "/agenda/bookings/:id", (db, _req, [id]) => {
  const { t } = auth(db);
  const b = agendaBooking(t, id), r = agendaRow(t, b), cf = t.cases.find((x) => x.id === b.case_file_id), c = contactOf(t, b);
  const k = c ? demoClients(t).find((x) => x.key === demoKey(c)) : undefined;
  const others = (k?._bookings ?? []).filter((x) => x.id !== b.id).sort((x, y) => y.starts_at - x.starts_at);
  const price = (x: Booking) => t.services.find((s) => s.id === x.service_id)?.price_cents ?? null;
  return { ...r, email: c?.email || null, client_note: k?.favorite ? "Préfère les rendez-vous du matin. Couleur : châtain 6.3." : "",
    spent_cents: (k?._bookings ?? []).filter((x) => ["confirmed", "completed"].includes(x.status) && x.starts_at < now()).reduce((n, x) => n + (price(x) ?? 0), 0),
    answers: cf?.answers ?? [], files: t.files.filter((f) => f.case_file_id === b.case_file_id).length, notes: [...(cf?.notes ?? [])].reverse().map((n) => ({ ...n, created_at: isoOf(n.created_at) })),
    history: others.slice(0, 8).map((x) => ({ id: x.id, starts_at: isoOf(x.starts_at), status: x.status, service_name: t.services.find((s) => s.id === x.service_id)?.name ?? "", price_cents: price(x) })),
    reminder_at: null, manage_url: manageUrl(t, b) };
});
on("POST", "/agenda/bookings/:id/reopen", (db, _req, [id]) => {
  const { t } = auth(db); const b = agendaBooking(t, id);
  if (!["completed", "no_show"].includes(b.status)) throw err(409, "invalid_status", "Ce rendez-vous ne peut pas être rouvert.");
  checkPlace(t, b.resource_id, b.starts_at, b.ends_at, true, b.id);
  b.status = "confirmed"; return { ok: true };
});
on("POST", "/agenda/bookings/:id/notes", (db, req, [id]) => {
  const { t, u } = auth(db); const b = agendaBooking(t, id), cf = t.cases.find((x) => x.id === b.case_file_id);
  const n = { id: uuid(), body: (req.body as { body: string }).body.trim(), created_at: now(), author: u.full_name };
  cf?.notes.push(n); return { ...n, created_at: isoOf(n.created_at) };
});

registerHr(on, { auth, err, teamView });
registerStock(on, { auth, err });

/** Point d'entrée : même signature logique que l'API HTTP. */
export async function demoApi(method: string, pathWithQuery: string, body: unknown, form: FormData | undefined, headers: Record<string, string>) {
  const [path, qs] = pathWithQuery.split("?");
  if (path.startsWith("/crm/")) {
    const { demoCrm } = await import("./crm");
    try { return demoCrm(method, path, qs, body); } catch { throw err(404, "not_found", "Compte introuvable."); }
  }
  if (path.startsWith("/instagram/publications")) return (await import("./publications")).demoPublications(method, path, body);
  for (const [m, re, handler] of routes) {
    const match = m === method ? re.exec(path) : null;
    if (!match) continue;
    const db = load();
    // Les rappels programmés dont l'heure est passée sont considérés comme « préparés » (aucun envoi en démo).
    for (const t of db.tenants) for (const n of t.notifications)
      if (n.status === "scheduled" && n.scheduled_for <= now()) Object.assign(n, { status: "logged", sent_at: n.scheduled_for, attempts: 1 });
    const pending = handler(db, { method, path, query: new URLSearchParams(qs ?? ""), body, form, headers }, match.slice(1));
    // Enregistré sans pause quand c'est possible : sinon deux demandes simultanées s'écrasent l'une l'autre.
    const result = pending instanceof Promise ? await pending : pending;
    save(db);
    return result;
  }
  throw err(404, "not_found", "Fonction non disponible dans la démonstration.");
}
