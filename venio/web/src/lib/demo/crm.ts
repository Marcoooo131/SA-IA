// Démonstration du back-office (GitHub Pages, sans serveur) : comptes fictifs générés de façon déterministe,
// mêmes réponses que l'API /api/crm (calculs simplifiés). Rien n'est enregistré.
import { DEMO_KEYNOTE, DEMO_KEYNOTE_HTML } from "./mails";
import { demoAi } from "./ia";
import { demoLinkedin } from "./linkedin";
import { demoPilot } from "./pilot";
import { demoPublications } from "./publications";
import { demoTrends } from "./trends";
import type { Account, AccountDetail, Benchmarks, Lifecycle, MonthRow, Overview, StaffMe } from "../crm";

const NAMES = [
  ["Salon Lumière", "coiffure", "Lyon"], ["Ongles & Sens", "ongles", "Nantes"], ["Garage du Pont", "garage", "Rennes"],
  ["Rénov'Habitat", "renovation", "Bordeaux"], ["Atelier Coupe & Co", "coiffure", "Paris"], ["Nail Studio Léa", "ongles", "Lille"],
  ["Déménagements Martin", "demenagement", "Toulouse"], ["Immo Horizon", "immobilier", "Nice"], ["Barbier Saint-Jean", "coiffure", "Strasbourg"],
  ["Auto Service 33", "garage", "Mérignac"], ["Les Mains d'Or", "ongles", "Montpellier"], ["Habitat Sud Travaux", "renovation", "Marseille"],
  ["Coiffure Élégance", "coiffure", "Grenoble"], ["Beauté des Ongles", "ongles", "Dijon"], ["Cabinet Pierre & Clés", "immobilier", "Angers"],
  ["Studio Mèches", "coiffure", "Tours"], ["Carrosserie Bernard", "garage", "Reims"], ["Bulle de Soin", "ongles", "Caen"],
  ["Peinture & Déco Pro", "renovation", "Metz"], ["Hair Factory", "coiffure", "Brest"], ["Vernis Bar", "ongles", "Annecy"],
  ["Transports Leroy", "demenagement", "Orléans"],
];
const FIRST = ["Camille", "Léa", "Hugo", "Sarah", "Nicolas", "Inès", "Julien", "Manon", "Karim", "Chloé", "Thomas", "Emma"];
const REASONS = ["too_expensive", "unused", "switched_service", "missing_features", "cessation"];
const REASON_LABEL: Record<string, string> = { too_expensive: "Trop cher", unused: "N'utilise pas l'outil", switched_service: "Passé à un concurrent", missing_features: "Fonctionnalités manquantes", cessation: "Cessation d'activité", customer_service: "Service client", too_complex: "Trop compliqué", low_quality: "Qualité insuffisante", other: "Autre" };

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const DAY = 86400000;

type Raw = Account & { _monthly: { month: string; bookings: number; sms: number; emails: number; revenue_cents: number }[] };
let cache: Raw[] | null = null;

function monthStart(d: Date, add = 0) { return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + add, 1)); }

function build(): Raw[] {
  seed = 7;
  const now = Date.now();
  return NAMES.map(([name, vertical, city], i) => {
    const ageDays = Math.round(20 + rnd() * 420);
    const created = new Date(now - ageDays * DAY);
    const roll = rnd();
    let lifecycle: Lifecycle = "active";
    if (ageDays < 30) lifecycle = "trial";
    else if (roll < 0.18) lifecycle = "canceled";
    else if (roll < 0.24) lifecycle = "trial_expired";
    else if (roll < 0.3) lifecycle = "canceling";
    else if (roll < 0.34) lifecycle = "past_due";
    const yearly = rnd() < 0.25;
    const started = ["trial", "trial_expired"].includes(lifecycle) ? null : new Date(created.getTime() + 14 * DAY);
    const canceled = lifecycle === "canceled" && started ? new Date(started.getTime() + (now - started.getTime()) * (0.3 + rnd() * 0.6)) : null;
    const activity = lifecycle === "canceled" || lifecycle === "trial_expired" ? 0 : 0.3 + rnd() * 1.4;
    const price = yearly ? 3250 : 3900;
    const monthly: Raw["_monthly"] = [];
    for (let m = 11; m >= 0; m--) {
      const ms = monthStart(new Date(), -m);
      const alive = ms.getTime() + 30 * DAY > created.getTime() && (!canceled || ms < canceled);
      const paying = alive && started && ms.getTime() + 30 * DAY > started.getTime();
      const b = alive ? Math.round((8 + rnd() * 30) * (activity || 0.4)) : 0;
      monthly.push({ month: ms.toISOString().slice(0, 10), bookings: b, sms: alive ? Math.round(b * (0.8 + rnd())) : 0,
        emails: alive ? Math.round(b * 2.6) : 0, revenue_cents: paying ? (yearly ? (m % 12 === 0 ? 39780 : 0) : 3900) + (rnd() < 0.08 ? 1000 : 0) : 0 });
    }
    const last = monthly.at(-1)!, prev = monthly.at(-2)!;
    const lastLogin = activity ? new Date(now - Math.round(rnd() * (activity < 0.6 ? 45 : 10)) * DAY) : new Date(now - 60 * DAY);
    const owner = `${FIRST[i % FIRST.length]} ${["Martin", "Bernard", "Petit", "Durand", "Moreau", "Laurent"][i % 6]}`;
    const a: Raw = {
      id: `demo-${i}`, slug: name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""), name, vertical, city, status: "active",
      created_at: created.toISOString(), owner_name: owner, owner_email: `${owner.split(" ")[0].toLowerCase()}@exemple.fr`,
      last_login_at: lastLogin.toISOString(), members: 1 + (rnd() < 0.2 ? 1 : 0), plan_code: "unique", plan_name: "Offre unique",
      billing_interval: yearly ? "year" : "month", sub_status: { trial: "trialing", trial_expired: "trialing", active: "active", canceling: "active", past_due: "past_due", canceled: "canceled", incomplete: "incomplete", none: null }[lifecycle],
      trial_ends_at: new Date(created.getTime() + 14 * DAY).toISOString(), current_period_end: started ? new Date(now + 12 * DAY).toISOString() : null,
      cancel_at_period_end: lifecycle === "canceling", past_due_since: lifecycle === "past_due" ? new Date(now - 4 * DAY).toISOString() : null,
      started_at: started?.toISOString() ?? null, canceled_at: canceled?.toISOString() ?? null,
      cancel_reason: lifecycle === "canceled" || lifecycle === "canceling" ? REASONS[i % REASONS.length] : null, cancel_reason_label: null,
      bookings_30d: last.bookings, bookings_prev_30d: prev.bookings, bookings_total: monthly.reduce((s, x) => s + x.bookings, 0),
      sms_month: last.sms, sms_credits_month: Math.round(last.sms * 1.1), emails_month: last.emails, sms_credits_extra: rnd() < 0.3 ? 100 : 0,
      revenue_cents: monthly.reduce((s, x) => s + x.revenue_cents, 0), last_activity_at: lastLogin.toISOString(),
      crm_stage: i === 0 || i === 4 ? "vip" : "auto", crm_owner_id: null, crm_owner_name: i % 3 === 0 ? "Alex (démo)" : null,
      crm_tags: i % 4 === 0 ? ["parrainage"] : [], next_action: i % 5 === 1 ? "Appel de suivi" : null,
      next_action_at: i % 5 === 1 ? new Date(now + (i - 5) * DAY).toISOString().slice(0, 10) : null,
      lifecycle, paying: ["active", "canceling", "past_due"].includes(lifecycle), mrr_cents: ["active", "canceling", "past_due"].includes(lifecycle) ? price : 0,
      price_cents: price, tenure_months: started ? Math.round((((canceled?.getTime() ?? now) - started.getTime()) / DAY / 30.44) * 10) / 10 : null,
      health: { score: null, level: "inactive", reasons: [] }, stage: "actif", account_age_days: ageDays, _monthly: monthly,
    };
    a.cancel_reason_label = a.cancel_reason ? REASON_LABEL[a.cancel_reason] : null;
    a.health = health(a, now);
    a.stage = a.crm_stage !== "auto" ? a.crm_stage as Account["stage"] : lifecycle === "canceled" || lifecycle === "trial_expired" ? "perdu"
      : lifecycle === "trial" ? "onboarding" : a.health.level === "risk" || lifecycle === "canceling" || lifecycle === "past_due" ? "a_risque" : "actif";
    return a;
  });
}

function health(a: Account, now: number): Account["health"] {
  if (a.lifecycle === "canceled" || a.lifecycle === "none") return { score: null, level: "inactive", reasons: [] };
  let s = 100; const r: string[] = [];
  const days = a.last_login_at ? (now - new Date(a.last_login_at).getTime()) / DAY : 999;
  if (days > 30) { s -= 30; r.push("Aucune connexion depuis plus de 30 jours"); } else if (days > 14) { s -= 15; r.push("Pas de connexion depuis 2 semaines"); }
  if (!a.bookings_30d) { s -= 25; r.push("Aucun rendez-vous sur 30 jours"); }
  else if (a.bookings_prev_30d && a.bookings_30d < a.bookings_prev_30d * 0.5) { s -= 15; r.push("Rendez-vous en baisse de plus de moitié"); }
  if (a.lifecycle === "past_due") { s -= 25; r.push("Paiement en échec"); }
  if (a.lifecycle === "canceling") { s -= 40; r.push("Résiliation programmée"); }
  if (a.lifecycle === "trial_expired") { s -= 30; r.push("Essai terminé sans abonnement"); }
  s = Math.max(0, s);
  return { score: s, level: s >= 70 ? "good" : s >= 40 ? "watch" : "risk", reasons: r };
}

const strip = ({ _monthly, ...a }: Raw): Account => a; // eslint-disable-line @typescript-eslint/no-unused-vars
const avg = (v: number[]) => (v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : null);

function bench(rows: Raw[]): Benchmarks {
  const paying = rows.filter((a) => a.paying);
  const ever = rows.filter((a) => a.tenure_months != null);
  const t = ever.map((a) => a.tenure_months!).sort((x, y) => x - y);
  return {
    paying_accounts: paying.length, avg_tenure_months: avg(t), median_tenure_months: t.length ? t[Math.floor(t.length / 2)] : null,
    avg_bookings_30d: avg(paying.map((a) => a.bookings_30d)), avg_sms_month: avg(paying.map((a) => a.sms_month)),
    avg_sms_credits_month: avg(paying.map((a) => a.sms_credits_month)), avg_emails_month: avg(paying.map((a) => a.emails_month)),
    avg_revenue_cents: ever.length ? Math.round(ever.reduce((s, a) => s + a.revenue_cents, 0) / ever.length) : null,
    arpa_cents: paying.length ? Math.round(paying.reduce((s, a) => s + a.price_cents, 0) / paying.length) : null,
  };
}

function overview(rows: Raw[]): Overview {
  const now = Date.now();
  const b = bench(rows);
  const paying = rows.filter((a) => a.paying);
  const mrr = paying.reduce((s, a) => s + a.price_cents, 0);
  const c30 = rows.filter((a) => a.canceled_at && now - new Date(a.canceled_at).getTime() < 30 * DAY);
  const churn = paying.length + c30.length ? c30.length / (paying.length + c30.length) : null;
  const ended = rows.filter((a) => a.started_at || a.lifecycle === "trial_expired");
  const series: MonthRow[] = rows[0]._monthly.map((m, i) => {
    const end = monthStart(new Date(`${m.month}T12:00:00Z`), 1).getTime();
    const alive = rows.filter((a) => a.started_at && new Date(a.started_at).getTime() < end && (!a.canceled_at || new Date(a.canceled_at).getTime() >= end));
    const inMonth = (iso: string | null) => !!iso && iso.slice(0, 7) === m.month.slice(0, 7);
    return {
      month: m.month, signups: rows.filter((a) => inMonth(a.created_at)).length, conversions: rows.filter((a) => inMonth(a.started_at)).length,
      cancellations: rows.filter((a) => inMonth(a.canceled_at)).length, lost_mrr_cents: rows.filter((a) => inMonth(a.canceled_at)).reduce((s, a) => s + a.price_cents, 0),
      paying_end: alive.length, mrr_cents: alive.reduce((s, a) => s + a.price_cents, 0),
      revenue_cents: rows.reduce((s, a) => s + a._monthly[i].revenue_cents, 0), bookings: rows.reduce((s, a) => s + a._monthly[i].bookings, 0),
      sms: rows.reduce((s, a) => s + a._monthly[i].sms, 0), sms_credits: rows.reduce((s, a) => s + Math.round(a._monthly[i].sms * 1.1), 0),
      emails: rows.reduce((s, a) => s + a._monthly[i].emails, 0),
    };
  });
  const reasons: Record<string, number> = {};
  for (const a of rows) if (a.cancel_reason_label) reasons[a.cancel_reason_label] = (reasons[a.cancel_reason_label] ?? 0) + 1;
  const accounts = rows.map(strip);
  const life = churn ? 1 / churn : null;
  return {
    kpis: {
      accounts: rows.length, paying: paying.length, trials: rows.filter((a) => a.lifecycle === "trial").length, mrr_cents: mrr, arr_cents: mrr * 12,
      arpa_cents: b.arpa_cents, revenue_total_cents: rows.reduce((s, a) => s + a.revenue_cents, 0), revenue_month_cents: series.at(-1)!.revenue_cents,
      cancellations_30d: c30.length, lost_mrr_30d_cents: c30.reduce((s, a) => s + a.price_cents, 0), churn_rate_30d: churn,
      conversion_rate: ended.length ? ended.filter((a) => a.started_at).length / ended.length : null,
      avg_tenure_months: b.avg_tenure_months, median_tenure_months: b.median_tenure_months,
      expected_lifetime_months: life ? Math.round(life * 10) / 10 : null, ltv_cents: life && b.arpa_cents ? Math.round(b.arpa_cents * life) : null,
      canceling: rows.filter((a) => a.lifecycle === "canceling").length, past_due: rows.filter((a) => a.lifecycle === "past_due").length,
      sms_month: series.at(-1)!.sms, sms_credits_month: series.at(-1)!.sms_credits, emails_month: series.at(-1)!.emails,
    },
    series, cancel_reasons: Object.entries(reasons).sort((x, y) => y[1] - x[1]), states: {}, benchmarks: b,
    at_risk: accounts.filter((a) => (a.health.level === "risk" || a.health.level === "watch") && a.lifecycle !== "trial_expired").sort((x, y) => (x.health.score ?? 0) - (y.health.score ?? 0)).slice(0, 8),
    recent_cancellations: accounts.filter((a) => a.canceled_at).sort((x, y) => y.canceled_at!.localeCompare(x.canceled_at!)).slice(0, 6),
    follow_ups: accounts.filter((a) => a.next_action_at).sort((x, y) => x.next_action_at!.localeCompare(y.next_action_at!)),
  };
}

function detail(rows: Raw[], id: string): AccountDetail {
  const raw = rows.find((a) => a.id === id);
  if (!raw) throw Object.assign(new Error("Compte introuvable."), { status: 404 });
  const b = bench(rows);
  const a = strip(raw);
  const cmp = (value: number | null, avgv: number | null) => ({ value, avg: avgv, ratio: value != null && avgv ? Math.round((value / avgv) * 100) / 100 : null });
  const now = Date.now();
  return {
    account: a,
    tenant: { id: a.id, slug: a.slug, name: a.name, vertical: a.vertical, city: a.city, postal_code: null, status: a.status, notification_email: a.owner_email,
              directory_listed: true, created_at: a.created_at, timezone: "Europe/Paris" },
    subscription: { status: a.sub_status ?? "trialing", billing_interval: a.billing_interval ?? "month", trial_ends_at: a.trial_ends_at, current_period_end: a.current_period_end,
                    cancel_at_period_end: a.cancel_at_period_end, past_due_since: a.past_due_since, started_at: a.started_at, canceled_at: a.canceled_at,
                    cancel_reason: a.cancel_reason, cancel_comment: null, has_stripe: !!a.started_at, plan_name: "Offre unique" },
    members: [{ id: `${a.id}-u`, full_name: a.owner_name ?? "—", email: a.owner_email ?? "", role: "owner", created_at: a.created_at, last_login_at: a.last_login_at, email_verified_at: a.created_at, sessions: 2 }],
    usage: { services: 6, resources: a.members, case_files: a.bookings_total + 4, contacts: a.bookings_total, cancelled_bookings: Math.round(a.bookings_total * 0.06),
             no_shows: Math.round(a.bookings_total * 0.03), page_views_30d: a.bookings_30d * 9, calls_30d: a.bookings_30d * 2, recoveries_30d: Math.round(a.bookings_30d * 0.4),
             last_booking_at: a.bookings_30d ? new Date(now - 2 * DAY).toISOString() : null, missed_calls_enabled: true },
    sms: { included_per_month: 100, used_this_month: a.sms_credits_month, left_this_month: Math.max(0, 100 - a.sms_credits_month), extra_balance: a.sms_credits_extra },
    notifications: [
      { channel: "email", template_key: "client_confirmation", status: "sent", n: a.bookings_30d * 3 },
      { channel: "email", template_key: "client_reminder", status: "sent", n: a.bookings_30d * 2 },
      { channel: "sms", template_key: "missed_call_sms", status: "sent", n: a.sms_month * 3 },
      { channel: "sms", template_key: "missed_call_sms", status: "failed", n: 1 },
    ],
    failures: [], series: raw._monthly.map((m) => ({ ...m, sms_credits: Math.round(m.sms * 1.1) })),
    credit_grants: a.sms_credits_extra ? [{ credits: 100, source: "stripe_pack", amount_cents: 1000, created_at: new Date(now - 40 * DAY).toISOString() }] : [],
    payments: raw._monthly.filter((m) => m.revenue_cents).reverse().map((m) => ({ kind: "subscription", amount_cents: m.revenue_cents, paid_at: m.month })),
    notes: [{ id: "n1", kind: "appel", body: "Appel de bienvenue : configuration des horaires faite ensemble.", created_at: a.created_at, author: "Alex (démo)" }],
    history: [], staff: [{ user_id: "demo-staff", full_name: "Alex (démo)" }],
    comparison: { tenure_months: cmp(a.tenure_months, b.avg_tenure_months), bookings_30d: cmp(a.bookings_30d, b.avg_bookings_30d),
                  sms_month: cmp(a.sms_month, b.avg_sms_month), emails_month: cmp(a.emails_month, b.avg_emails_month), revenue_cents: cmp(a.revenue_cents, b.avg_revenue_cents) },
    benchmarks: b, cancel_reasons: REASON_LABEL,
  };
}

export const DEMO_STAFF: StaffMe = { user_id: "demo-staff", email: "alex@venio.demo", full_name: "Alex (démo)", role: "owner",
  can: { edit: true, manage_access: true, manage_staff: true, grant_owner: true } };

const DEMO_TICKETS = (a: Raw, b: Raw) => {
  const h = (n: number) => new Date(Date.now() - n * 3_600_000).toISOString();
  const row = (id: string, x: Raw, topic: string, subject: string, status: string, thread: { author: string; body: string; at: number }[]) => ({ id, tenant_id: x.id, tenant_name: x.name, topic, subject, status, created_at: h(thread[0].at), updated_at: h(thread[thread.length - 1].at),
    author_name: x.owner_name, author_email: x.owner_email, messages: thread.length, last_body: thread[thread.length - 1].body, last_author: thread[thread.length - 1].author,
    thread: thread.map((m, i) => ({ id: `${id}-${i}`, author: m.author, body: m.body, created_at: h(m.at), name: m.author === "client" ? x.owner_name : "Alex (démo)" })) });
  return [
    row("demande-1", a, "question", "Ajouter une prestation à domicile", "open", [{ author: "client", body: "Bonjour, comment proposer une prestation chez le client et limiter la zone à 20 km ?", at: 3 }]),
    row("demande-2", b, "billing", "Facture de novembre", "answered", [{ author: "client", body: "Bonjour, où retrouver ma facture de novembre ?", at: 50 }, { author: "veanio", body: "Bonjour, elle est dans Abonnement, bouton « Factures et paiement ».", at: 47 }]),
  ];
};

/** Réponses simulées de /api/crm/* ; les écritures répondent « ok » sans rien modifier. */
const DEMO_DIRECT = { subject: "L'Atelier de Sophie : quand vous ne pouvez pas décrocher", body: "Bonjour,\n\nJ'ai regardé votre site atelier-sophie.example et je n'y ai pas vu de prise de rendez-vous en ligne. En pleine coupe ou en pleine couleur, on ne peut pas s'arrêter à chaque appel.\n\nAvec Veanio, la personne dont vous manquez l'appel reçoit tout de suite un SMS avec un lien, et choisit elle-même un créneau que vous avez laissé libre.\n\nC'est 39 € par mois, sans engagement, et l'essai de 14 jours se fait sans carte bancaire. La démo prend 2 minutes : https://veanio.fr/demo\n\nEst-ce que les appels manqués sont un vrai sujet pour vous, à Mordelles ?" };

export function demoCrm(method: string, path: string, qs?: string, body?: unknown): unknown {
  cache ??= build();
  if (path.startsWith("/crm/tendances")) return demoTrends(method, path, body);
  if (path.startsWith("/crm/publications")) return demoPublications(method, path, body);
  if (path === "/crm/instagram-clients") return { ready: true, configured: true, open: false, pilots: [], stored: 41_000_000, stored_max: 838_860_800, redirect_uri: "https://veanio.fr/api/instagram/callback", deauthorize_uri: "https://veanio.fr/api/public/instagram/retrait", deletion_uri: "https://veanio.fr/api/public/instagram/suppression",
    clients: [{ id: "i1", name: "Salon Exemple", username: null, connected_at: null, error: null, published: 3, planned: 2 }] };
  if (path.startsWith("/crm/ia")) return demoAi(method, body);
  if (path.startsWith("/crm/linkedin")) return demoLinkedin(method, path, qs, body);
  if (/^\/crm\/(pilotage|social|pannes|audience)/.test(path)) return demoPilot(method, path, new URLSearchParams(qs), body, cache, overview(cache).series);
  const gone = method === "POST" && path.match(/^\/crm\/accounts\/([^/]+)\/delete$/);
  if (gone) cache = cache.filter((a) => a.id !== gone[1]);   // jusqu'au rechargement de la page
  if (method === "POST" && /^\/crm\/prospect-mails\/messages\/[^/]+\/preview$/.test(path)) return { html: DEMO_KEYNOTE_HTML };
  if (method === "POST" && /^\/crm\/prospect-mails\/messages\/[^/]+\/template$/.test(path)) return (body as { template: string }).template === "presentation" ? DEMO_KEYNOTE : { ...DEMO_DIRECT, template: "direct" };
  if (method === "PUT" && path === "/crm/prospect-mails/template") return { ok: true, rewritten: 1 };
  if (method !== "GET") return { ok: true, stripe_managed: true, revoked: 1 };
  if (path === "/crm/me") return DEMO_STAFF;
  if (path === "/crm/overview") return overview(cache);
  if (path === "/crm/accounts") return { accounts: cache.map(strip), benchmarks: bench(cache) };
  if (/^\/crm\/accounts\/[^/]+$/.test(path)) return detail(cache, path.split("/")[3]);
  if (path === "/crm/staff") return { staff: [{ user_id: "demo-staff", full_name: "Alex (démo)", email: DEMO_STAFF.email, role: "owner", active: true, created_at: new Date().toISOString(), last_login_at: new Date().toISOString(), created_by: null }] };
  if (path === "/crm/contacts/new") return { count: 2 };
  if (path === "/crm/contacts") {
    const ago = (h: number) => new Date(Date.now() - h * 3600000).toISOString(), base = { tenant_id: null, company: null, city: null, email: null, message: null, note: null, callback_on: null };
    return { ready: true, contacts: [
      { ...base, id: "k1", origins: ["demo"], name: "Nadia (exemple)", trade: "Prothésiste ongulaire", phone: "06 39 98 11 22", source: "instagram", demo_done: true, status: "nouveau", created_at: ago(3), last_seen_at: ago(3) },
      { ...base, id: "k2", origins: ["demo", "rendez_vous"], name: "Yann (exemple)", trade: "Plombier", company: "Plomberie Exemple", city: "Rennes", phone: "06 39 98 33 44", email: "yann@plomberie.example", source: "google", demo_done: false, status: "a_rappeler", message: "Souhaite : Appel téléphonique\nDisponibilités : mardi matin", created_at: ago(50), last_seen_at: ago(26) },
      { ...base, id: "k3", origins: ["inscription"], name: "Camille (exemple)", trade: "Salon de coiffure", company: cache[0].name, tenant_id: cache[0].id, email: "camille@salon.example", source: null, demo_done: false, status: "contacte", note: "Rappeler après les fêtes.", created_at: ago(120), last_seen_at: ago(120) }] };
  }
  if (path === "/crm/audit") return { events: [] };
  if (path === "/crm/google") return { migration: true, configured: false, open: false, redirect_uri: "https://veanio.fr/api/google-business/callback",
    merchants: cache.slice(0, 8).map((a, i) => ({ id: a.id, name: a.name, vertical: a.vertical, city: a.city, connected: false, published_at: null, google_bookings: 0, missing: i % 3 ? [] : ["adresse", "téléphone"] })) };
  const iso = new Date().toISOString();
  // Mails prospects : entreprises fictives.
  if (path.startsWith("/crm/prospect-mails")) {
    const ago = (h: number) => new Date(Date.now() - h * 3600000).toISOString();
    const base = { trade_label: "Coiffeur", city: "Mordelles", postal_code: "35310" };
    const body = DEMO_DIRECT.body;
    if (path.endsWith("/unread")) return { unread: 1 };
    if (path.endsWith("/threads")) return { threads: [
      { id: "t1", display_name: "Salon Belle Mèche", ...base, status: "rappeler", preview: "Bonjour, oui ça m'intéresse. Vous pouvez m'appeler mardi après 14 h ?", at: ago(2), automatic: false, unread: true, answered: false },
      { id: "t2", display_name: "Plomberie Le Goff", trade_label: "Plombier, chauffagiste", city: "Le Rheu", status: "rappeler", preview: "Je suis en congés jusqu'au 4 janvier.", at: ago(30), automatic: true, unread: false, answered: false }] };
    if (path.includes("/threads/")) return { prospect: { id: "t1", display_name: "Salon Belle Mèche", ...base, email: "contact@belle-meche.example", phone: null, website: null, status: "rappeler" }, can_reply: true, messages: [
      { id: "a", kind: "premier", subject: "Salon Belle Mèche : quand vous ne pouvez pas décrocher", body: body.replace("atelier-sophie", "belle-meche"), automatic: false, at: ago(50), author: "Camille Dupont" },
      { id: "b", kind: "recu", subject: "Re: Salon Belle Mèche", body: "Bonjour, oui ça m'intéresse. Vous pouvez m'appeler mardi après 14 h ?", automatic: false, at: ago(2), author: null }] };
    const m = { kind: "premier", error: null, ...base, answered: false };
    if (path.includes("/messages")) return { signature: "Camille Dupont", messages: qs?.includes("vue=envoyes") ? [
      { ...m, id: "e1", prospect_id: "t3", status: "en_file", subject: "", body: "", at: null, display_name: "Coiffure du Bourg", email: "bourg@coiffure.example", email_source: null, website: null, observation: null },
      { ...m, id: "e2", prospect_id: "t1", status: "envoye", subject: "", body: "", at: ago(50), display_name: "Salon Belle Mèche", email: "contact@belle-meche.example", email_source: null, website: null, observation: null, answered: true }] : [
      { ...m, id: "v1", prospect_id: "t4", status: "a_valider", ...DEMO_DIRECT, template: "direct", at: null, display_name: "L'Atelier de Sophie", email: "contact@atelier-sophie.example", email_source: "https://atelier-sophie.example/contact", website: "https://atelier-sophie.example", observation: "x" },
      { ...m, id: "v2", prospect_id: "t5", status: "a_valider", kind: "relance", subject: "Re: Barbier du Centre", body: "Bonjour,\n\nJe reviens une seule fois vers vous.", at: null, display_name: "Barbier du Centre", email: "barbier@centre.example", email_source: null, website: null, observation: null }] };
    return { mailbox: { configured: true, address: "equipe@veanio.example", paused: false, daily_cap: 15, sent_today: 4, in_hours: true, checked_at: iso, error: null }, unread: 1, counts: { a_valider: 2, en_file: 1, envoye: 1, echec: 0 },
      templates: { choice: "direct", ready: true, items: [{ key: "direct", label: "Simple" }, { key: "presentation", label: "Présentation" }] },
      zones: [{ id: "z1", postal_code: "35650", trades: ["plombier"], status: "en_cours", companies: 0, with_email: 0, detail: null }, { id: "z2", postal_code: "35310", trades: ["coiffure"], status: "termine", companies: 23, with_email: 5, detail: null }],
      trades: [{ key: "plombier", label: "Plombier, chauffagiste" }, { key: "electricien", label: "Électricien" }, { key: "coiffure", label: "Coiffeur" }, { key: "beaute", label: "Esthétique, ongles" }, { key: "garage", label: "Garage automobile" }] };
  }
  if (path === "/crm/prospects/trades") return { trades: [
    { key: "plombier", label: "Plombier, chauffagiste", naf: ["43.22A"] }, { key: "electricien", label: "Électricien", naf: ["43.21A"] },
    { key: "coiffure", label: "Coiffeur", naf: ["96.02A"] }], statuses: [], enrich: false };
  if (path === "/crm/prospects/signature") return { name: "Camille Dupont", title: "Équipe Veanio", phone: "", html: "<p>Camille Dupont · Équipe Veanio</p>" };
  if (path.startsWith("/crm/prospects")) return { prospects: [
    { id: "p1", siret: "12345678900011", siren: "123456789", name: "PLOMBERIE DUPONT", trade: "plombier", naf: "43.22A", address: "1 rue des Lilas 35310 Mordelles",
      postal_code: "35310", city: "Mordelles", lat: null, lng: null, manager: "Jean Dupont (Gérant)", created_on: "2015-03-01", headcount: "1 à 2 salariés",
      phone: null, email: null, website: null, status: "a_visiter", assigned_to: null, assigned_name: null, notes: null, next_action_at: null, updated_at: iso, emailed_at: null, followup_sent_at: null }],
    counts: { a_visiter: 1 }, team: [] };
  if (path === "/crm/numbers") return { webhook_url: "https://veanio.fr/api/telephony/twilio", free: 2, numbers: [
    { e164: "+33757000101", label: "Lot décembre", tenant_id: null, line_id: null, assigned_at: null, tenant_name: null, created_at: iso },
    { e164: "+33757000102", label: "Lot décembre", tenant_id: null, line_id: null, assigned_at: null, tenant_name: null, created_at: iso },
    { e164: "+33757000099", label: "Lot novembre", tenant_id: cache[0].id, line_id: "l1", assigned_at: iso, tenant_name: cache[0].name, created_at: iso },
  ] };
  const target = path.match(/^\/crm\/accounts\/([^/]+)\/deletion$/), a = target && cache.find((x) => x.id === target[1]);
  if (a) return { ready: true, name: a.name, bookings: a.bookings_total, upcoming: Math.round(a.bookings_30d / 3), contacts: a.bookings_total, members: a.members, files: 4, live_subscription: a.paying, revenue_cents: a.revenue_cents };
  const support = DEMO_TICKETS(cache[1], cache[3]);
  if (path === "/crm/support") return { open: 1, tickets: support.map(({ thread: _t, ...t }) => t) };
  const ticket = path.match(/^\/crm\/support\/([^/]+)$/) && support.find((t) => path.endsWith(t.id));
  if (ticket) return { ...ticket, messages: ticket.thread };
  if (/^\/crm\/accounts\/[^/]+\/lines$/.test(path)) return { lines: [] };
  if (/^\/crm\/accounts\/[^/]+\/reviews$/.test(path)) return { reviews: [] };
  return null;
}
