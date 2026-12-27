// Démonstration du pilotage : données fictives gardées en mémoire, modifiables jusqu'au rechargement de la page.
import type { Account } from "../crm";
import { euros } from "../format";
import { type Budget, CATEGORIES, CHANNELS, type Content, type Expense, GOALS, type Goal, type Network, type Task, type Week, addDays, weekday } from "../pilot";

const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const TEAM = [{ user_id: "demo-staff", full_name: "Alex (démo)" }, { user_id: "demo-2", full_name: "Sam (démo)" }];
let n = 0;
const uid = () => `demo-${++n}`;
type Store = { expenses: Expense[]; budgets: Record<string, number>; rate: number | null; goals: Record<string, number>; contents: Content[]; tasks: Task[]; notes: Record<string, string>; held: Record<string, string>; manual: Record<string, { day: string; followers: number | null; views: number | null }[]> };
let store: Store | null = null;

function build(): Store {
  const t = today(), first = `${t.slice(0, 7)}-01`, e = (label: string, category: string, amount_cents: number, spent_on: string, recurrence: Expense["recurrence"] = "once", channel: string | null = null): Expense => ({ id: uid(), label, category, channel, amount_cents, recurrence, spent_on, ends_on: null, note: null });
  const c = (title: string, channel: string, status: Content["status"], day: number | null, who = 0): Content => ({ id: uid(), title, channel, status, planned_on: day === null ? null : addDays(t, day), published_at: status === "publie" ? `${addDays(t, day!)}T17:00:00Z` : null, url: null, notes: null, assignee_id: TEAM[who].user_id, assignee: TEAM[who].full_name });
  const k = (area: Task["area"], title: string, status: Task["status"], kind: Task["kind"], impact: number, effort: number, due: number | null = null, who = 0): Task => ({ id: uid(), area, title, details: null, kind, status, impact, effort, assignee_id: TEAM[who].user_id, assignee: TEAM[who].full_name, due_on: due === null ? null : addDays(t, due), done_at: status === "done" ? `${addDays(t, -2)}T10:00:00Z` : null, ticket_id: null });
  return {
    expenses: [e("Hébergement", "outils", 1400, addDays(first, -180), "monthly"), e("Base de données", "outils", 2500, addDays(first, -180), "monthly"), e("SMS des clients", "envois", 3200, addDays(first, -120), "monthly"), e("Publicité Instagram", "marketing", 6000, addDays(t, -3), "once", "instagram"), e("Cartes de visite", "marketing", 4500, addDays(t, -40), "once", "terrain")],
    budgets: { marketing: 15000, outils: 5000, envois: 4000 }, rate: null, goals: { signups: 8, conversions: 5, posts: 12, followers_tiktok: 600 },
    contents: [c("Je laisse sonner un appel : le SMS que reçoit le client", "tiktok", "publie", -4), c("Avant, après : la page d'un salon", "instagram", "publie", -2, 1), c("Une journée à démarcher les commerces", "tiktok", "a_faire", -1, 1), c("Carrousel : 5 phrases pour ta bio", "instagram", "programme", 1), c("Tuto : créer une promotion", "tiktok", "a_faire", 4), c("Interview d'un client", "instagram", "idee", null, 1)],
    tasks: [k("dev", "Exporter l'agenda en PDF", "idea", "nouveaute", 2, 2), k("dev", "Rappel par WhatsApp", "idea", "nouveaute", 3, 3, null, 1), k("dev", "Le samedi n'apparaît pas toujours", "todo", "bug", 3, 1, 3), k("dev", "Accélérer la page publique", "doing", "amelioration", 3, 2, 6, 1), k("dev", "Promotions sur les prestations", "done", "nouveaute", 3, 2),
      k("action", "Appeler les essais qui se terminent", "todo", "amelioration", 2, 2, 2), k("action", "Tourner deux vidéos chez un client", "todo", "amelioration", 2, 2, -1, 1)],
    notes: {}, held: {}, manual: { instagram: [], tiktok: [] },
  };
}
const S = () => (store ??= build());
const monthEnd = (m: string) => addDays(`${addDays(`${m.slice(0, 7)}-01`, 32).slice(0, 7)}-01`, -1);
const plus = (m: string, k: number) => { const d = new Date(`${m.slice(0, 7)}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + k); return `${d.toISOString().slice(0, 7)}-01`; };
function occurrences(e: Expense, a: string, b: string): string[] {
  const end = e.ends_on && e.ends_on < b ? e.ends_on : b;
  if (e.recurrence === "once") return e.spent_on >= a && e.spent_on <= end ? [e.spent_on] : [];
  const out: string[] = [];
  for (let m = plus(e.spent_on, 0); m <= end; m = plus(m, e.recurrence === "monthly" ? 1 : 12)) { const d = [`${m.slice(0, 8)}${e.spent_on.slice(8)}`, monthEnd(m)].sort()[0]; if (d >= a && d >= e.spent_on && d <= end) out.push(d); }
  return out;
}
const spent = (a: string, b: string, cat?: string) => S().expenses.filter((e) => !cat || e.category === cat).reduce((s, e) => s + e.amount_cents * occurrences(e, a, b).length, 0);

function budget(m0: string | null, rows: Account[], series: { month: string; revenue_cents: number }[]): Budget {
  const t = today(), cur = `${t.slice(0, 7)}-01`, m = m0 ? `${m0.slice(0, 7)}-01` : cur, rate = S().rate, mrr = rows.reduce((s, a) => s + a.mrr_cents, 0);
  const rev = (x: string) => series.find((r) => r.month.slice(0, 7) === x.slice(0, 7))?.revenue_cents ?? 0, res = (i: number, o: number) => i - o - Math.round((i * (rate ?? 0)) / 100);
  const income = rev(m), out = spent(m, monthEnd(m)), neu = rows.filter((a) => a.started_at?.slice(0, 7) === m.slice(0, 7)).length, mk = spent(m, monthEnd(m), "marketing");
  return { ready: true, month: m, today: t, charges_rate: rate, mrr_cents: mrr, revenue_cents: income, spent_cents: out, charges_cents: Math.round((income * (rate ?? 0)) / 100), result_cents: res(income, out),
    recurring_cents: S().expenses.filter((e) => e.recurrence !== "once").reduce((s, e) => s + (e.recurrence === "monthly" ? e.amount_cents : Math.round(e.amount_cents / 12)), 0), marketing_cents: mk, new_paying: neu, cac_cents: neu && mk ? Math.round(mk / neu) : null,
    categories: Object.entries(CATEGORIES).map(([key, label]) => ({ key, label, spent_cents: spent(m, monthEnd(m), key), budget_cents: S().budgets[key] || null })),
    expenses: S().expenses.flatMap((e) => occurrences(e, m, monthEnd(m)).map((day) => ({ ...e, day }))).sort((a, b) => b.day.localeCompare(a.day)),
    series: Array.from({ length: 12 }, (_, i) => { const x = plus(cur, i - 8), f = x > cur, a = f ? mrr : rev(x), o = spent(x, monthEnd(x)); return { month: x, forecast: f, revenue_cents: a, spent_cents: o, result_cents: res(a, o) }; }) };
}

const CAPTIONS = ["Je laisse sonner un appel", "La page d'un salon refaite en 5 minutes", "3 excuses entendues cette semaine", "POV : ça sonne pendant la coupe", "Le QR code en vitrine"];
function network(name: Network["network"], days: number): Network {
  const t = today(), tk = name === "tiktok", base = tk ? 420 : 260;
  const all = Array.from({ length: 200 }, (_, i) => { const back = 199 - i, wave = 1 + Math.sin(i / 5) * 0.5; return { day: addDays(t, -back), source: "api", followers: Math.round(base * (0.45 + (0.55 * i) / 199)), views: Math.round((tk ? 480 : 170) * wave), reach: null, likes: Math.round((tk ? 26 : 12) * wave), comments: Math.round(2 * wave), shares: Math.round(1.6 * wave) }; });
  for (const m of S().manual[name]) { const r = all.find((x) => x.day === m.day); if (r) Object.assign(r, Object.fromEntries(Object.entries(m).filter(([, v]) => v !== null))); }
  const span = (from: number, to: number) => { const l = all.slice(200 - from, 200 - to), sum = (k: "views" | "likes" | "comments" | "shares") => l.reduce((s, r) => s + r[k], 0), end = l[l.length - 1]?.followers ?? 0; return { followers: end, gained: end - (all[Math.max(0, 199 - from)]?.followers ?? end), views: sum("views"), reach: null, likes: sum("likes"), comments: sum("comments"), shares: sum("shares") }; };
  const posts = CAPTIONS.map((caption, i) => { const views = Math.round((tk ? 5200 : 1400) / (i + 1)); return { external_id: `${name}${i}`, posted_at: `${addDays(t, -(i * 5 + 2))}T17:30:00Z`, kind: tk ? "vidéo" : "reel", caption, url: null, views, likes: Math.round(views * 0.06), comments: 3 + i, shares: 5 - i, saves: null, engagement: 0.065 }; }).filter((p) => p.posted_at.slice(0, 10) > addDays(t, -days));
  return { network: name, configured: true, connected: true, can_publish: true, handle: tk ? "veanio588" : "veanio35", url: tk ? "https://www.tiktok.com/@veanio588" : "https://www.instagram.com/veanio35", synced_at: new Date(Date.now() - 7_200_000).toISOString(), error: null, redirect_uri: `https://veanio.fr/api/crm/social/${name}/callback`,
    current: { ...span(days, 0), posts: posts.length }, previous: { ...span(Math.min(199, days * 2), days), posts: Math.max(0, posts.length - 1) }, days: all.slice(200 - days), posts, best: { day: tk ? "jeudi" : "mardi", slot: "le soir", posts: 24 } };
}

function goals(rows: Account[]): Goal[] {
  const m = today().slice(0, 7), v: Record<string, number> = { signups: rows.filter((a) => a.created_at.slice(0, 7) === m).length, conversions: rows.filter((a) => a.started_at?.slice(0, 7) === m).length, revenue: rows.reduce((s, a) => s + a.mrr_cents, 0), posts: S().contents.filter((c) => c.status === "publie").length + 6, followers_instagram: 260, followers_tiktok: 420 };
  return Object.entries(S().goals).filter(([, x]) => x).map(([key, target]) => ({ key, label: GOALS[key].replace(" (€)", ""), value: v[key], target, ratio: v[key] / target, late: false, unit: key === "revenue" ? "eur" : null }));
}

function week(du: string | null, rows: Account[], month: number): Week {
  const t = today(), cur = addDays(t, -weekday(t)), w = du ? addDays(du, -weekday(du)) : weekday(t) < 3 ? addDays(cur, -7) : cur, end = addDays(w, 6), prev = addDays(w, -7);
  const during = (k: "created_at" | "started_at" | "canceled_at", a: string) => rows.filter((x) => x[k] && x[k]!.slice(0, 10) >= a && x[k]!.slice(0, 10) <= addDays(a, 6));
  const alive = (d: string) => rows.filter((x) => x.started_at && x.started_at.slice(0, 10) <= d && (!x.canceled_at || x.canceled_at.slice(0, 10) > d)), mrr = (d: string) => alive(d).reduce((s, x) => s + x.price_cents, 0);
  const label = `du ${Number(w.slice(8))} au ${new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${end}T12:00:00Z`))}`;
  const num = (key: string, l: string, value: number, previous: number, unit: "eur" | null = null) => ({ key, label: l, unit, value, previous });
  const dev = S().tasks.filter((x) => x.area === "dev"), open = S().contents.filter((c) => c.status !== "publie" && c.planned_on);
  const nets = (["instagram", "tiktok"] as const).map((x) => network(x, 7)), first = `${t.slice(0, 7)}-01`, b = Object.values(S().budgets).reduce((s, x) => s + x, 0) || null;
  const pub = S().contents.filter((c) => c.published_at && c.published_at.slice(0, 10) >= w && c.published_at.slice(0, 10) <= end), late = open.filter((c) => c.planned_on! < t);
  const conv = during("started_at", w), lost = during("canceled_at", w), over = Object.entries(S().budgets).filter(([k, x]) => x && spent(first, t, k) > x).map(([k, x]) => ({ label: CATEGORIES[k], spent_cents: spent(first, t, k), budget_cents: x }));
  const d: Week = { ready: true, week: w, end, label, current: w === cur, today: t, text: "", history: Object.entries({ ...S().notes, ...S().held }).map(([k]) => ({ week: k, held_at: S().held[k] ?? null })),
    numbers: [num("revenue", "CA encaissé", Math.round(mrr(end) / 4), Math.round(mrr(addDays(prev, 6)) / 4), "eur"), num("mrr", "Revenu mensuel récurrent", mrr(end), mrr(addDays(prev, 6)), "eur"), num("paying", "Abonnés", alive(end).length, alive(addDays(prev, 6)).length), num("signups", "Inscriptions", during("created_at", w).length, during("created_at", prev).length),
      num("conversions", "Nouveaux abonnés", conv.length, during("started_at", prev).length), num("cancellations", "Résiliations", lost.length, during("canceled_at", prev).length), num("bookings", "Rendez-vous pris chez nos clients", 214, 198), num("sms", "SMS envoyés", 96, 88)],
    highlights: [...lost.map((a) => ({ tone: "bad" as const, text: `Résiliation : ${a.name}. Que peut-on corriger ?`, href: "/crm/comptes" })), ...over.map((o) => ({ tone: "bad" as const, text: `Budget ${o.label} dépassé : ${euros(o.spent_cents)} sur ${euros(o.budget_cents)}`, href: "/crm/budget" })),
      { tone: "todo", text: "1 demande client sans réponse", href: "/crm/demandes" }, ...(late.length ? [{ tone: "todo" as const, text: `${late.length} publication${late.length > 1 ? "s" : ""} en retard sur le calendrier`, href: "/crm/marketing" }] : []),
      ...(conv.length ? [{ tone: "good" as const, text: `${conv.length > 1 ? `${conv.length} nouveaux abonnés` : "1 nouvel abonné"} : ${conv.map((a) => a.name).slice(0, 3).join(", ")}`, href: "/crm/comptes" }] : []), ...nets.map((x) => ({ tone: "good" as const, text: `${CHANNELS[x.network]} : +${x.current.gained} abonnés`, href: "/crm/reseaux" }))],
    lists: { signups: during("created_at", w), conversions: conv, cancellations: lost, past_due: rows.filter((a) => a.lifecycle === "past_due"), trials_ending: rows.filter((a) => a.lifecycle === "trial").slice(0, 2), at_risk: rows.filter((a) => a.health.level === "risk" && a.lifecycle !== "trial_expired").slice(0, 4).map((a) => ({ ...a, reasons: a.health.reasons })), tickets: [{ id: "demande-1", name: rows[1].name, subject: "Ajouter une prestation à domicile" }], tickets_received: 1 },
    social: nets.map((x) => ({ network: x.network, current: x.current, previous: x.previous, posts: x.current.posts, top: x.posts[0] ?? null })), marketing: { published: pub.length, done: pub, late, next: open.filter((c) => c.planned_on! >= t) },
    budget: { week_cents: spent(w, end < t ? end : t), month_cents: spent(first, t), budget_cents: b, revenue_month_cents: month, over, lines: S().expenses.flatMap((e) => occurrences(e, w, end < t ? end : t).map((day) => ({ label: e.label, category: CATEGORIES[e.category], amount_cents: e.amount_cents, day }))) },
    dev: { done: dev.filter((x) => x.done_at && x.done_at.slice(0, 10) >= w && x.done_at.slice(0, 10) <= end), doing: dev.filter((x) => x.status === "doing"), bugs: dev.filter((x) => x.kind === "bug" && x.status !== "done"), next: dev.filter((x) => x.status === "todo" && x.kind !== "bug") },
    goals: goals(rows), actions: S().tasks.filter((x) => x.area === "action"), meeting: { notes: S().notes[w] ?? "", held_at: S().held[w] ?? null }, team: TEAM };
  d.text = [`Synthèse Veanio, semaine ${label}`, "", ...d.numbers.map((x) => `- ${x.label} : ${x.unit ? euros(x.value) : x.value}`), "", ...d.highlights.map((h) => `- ${h.text}`)].join("\n");
  return d;
}

/** Réponses de /api/crm/pilotage et /api/crm/social. null : route inconnue. */
export function demoPilot(method: string, path: string, q: URLSearchParams, body: unknown, rows: Account[], series: { month: string; revenue_cents: number }[]): unknown {
  const s = S(), b = (body ?? {}) as Record<string, unknown>, who = (id: unknown) => TEAM.find((m) => m.user_id === id)?.full_name ?? null, id = path.split("/")[4];
  if (path === "/crm/social") { const d = Number(q.get("jours") ?? 28); return { ready: true, today: today(), networks: [network("instagram", d), network("tiktok", d)] }; }
  if (path.startsWith("/crm/social/")) { if (method === "PUT") s.manual[path.split("/")[3]].push(b as never); return { ok: true, url: "/crm/reseaux" }; }
  if (path === "/crm/pannes") return { errors: [], missing_migrations: [], alert_email: "equipe@exemple.fr", mail_ready: true };
  if (path === "/crm/audience") { const d = Number(q.get("jours") ?? 30), daily = Array.from({ length: d }, (_, i) => ({ day: addDays(today(), i - d + 1), count: 6 + ((i * 7) % 11) })), v = daily.reduce((n, x) => n + x.count, 0);
    return { ready: true, days: d, steps: [["visite", "Visites", v], ["demo", "Démos ouvertes", Math.round(v / 9)], ["inscription", "Inscriptions", Math.round(v / 40)], ["app", "Téléchargements de l'app", Math.round(v / 60)]].map(([key, label, count]) => ({ key, label, count, before: 0 })),
      path: [["visite", "Visites", v], ["clic", "Clics vers l'inscription", Math.round(v / 12)], ["metier", "Métier choisi", Math.round(v / 18)], ["saisie", "Formulaire commencé", Math.round(v / 24)], ["acces", "Dernière étape atteinte", Math.round(v / 30)], ["inscription", "Comptes créés", Math.round(v / 40)]].map(([key, label, count]) => ({ key, label, count })),
      clicks: [{ page: "/", count: Math.round(v / 25) }, { page: "/tarifs", count: Math.round(v / 40) }],
      accounts: { steps: [["accounts", "Comptes créés", 8], ["services", "Prestations vérifiées", 6], ["hours", "Horaires choisis", 6], ["calls", "Téléphone relié", 3], ["shared", "Lien partagé", 5], ["booked", "Première réservation en ligne", 4], ["subscribed", "Carte enregistrée", 2], ["paid", "Premier paiement", 1]].map(([key, label, count]) => ({ key, label, count })), booked_7d: 3 },
      sources: [{ key: "instagram", label: "Instagram", visits: Math.round(v * 0.5), signups: Math.round(v / 80) }, { key: "tiktok", label: "TikTok", visits: Math.round(v * 0.3), signups: Math.round(v / 120) }, { key: "direct", label: "Accès direct", visits: Math.round(v * 0.2), signups: 0 }], pages: [{ page: "/", count: v }, { page: "/tarifs", count: Math.round(v / 3) }], daily }; }
  if (path === "/crm/pilotage/budget") return budget(q.get("mois"), rows, series);
  if (path === "/crm/pilotage/marketing") return { ready: true, today: today(), items: s.contents, team: TEAM, acquisition: [{ channel: "instagram", label: "Instagram", signups: 6, paying: 3, spent_cents: 6000, cost_cents: 1000 }, { channel: "tiktok", label: "TikTok", signups: 5, paying: 2, spent_cents: 0, cost_cents: null }, { channel: "terrain", label: "Terrain", signups: 3, paying: 2, spent_cents: 4500, cost_cents: 1500 }, { channel: "bouche_a_oreille", label: "Bouche-à-oreille", signups: 2, paying: 2, spent_cents: 0, cost_cents: null }] };
  if (path === "/crm/pilotage/taches" && method === "GET") return { ready: true, today: today(), tasks: s.tasks.filter((t) => t.area === (q.get("zone") ?? "dev")).sort((x, y) => y.impact / y.effort - x.impact / x.effort), team: TEAM };
  if (path === "/crm/pilotage/semaine") return week(q.get("du"), rows, series[series.length - 1]?.revenue_cents ?? 0);
  if (path === "/crm/pilotage/aujourdhui") return { ready: true, tickets: 1, contents: s.contents.filter((c) => c.status !== "publie" && c.planned_on && c.planned_on <= today()).length, actions: s.tasks.filter((t) => t.area === "action" && t.status !== "done").length, bugs: s.tasks.filter((t) => t.kind === "bug" && t.status !== "done").length, goals: goals(rows), goal_values: s.goals };
  if (path === "/crm/pilotage/reglages") { if (b.budgets) s.budgets = b.budgets as Store["budgets"]; if ("charges_rate" in b) s.rate = b.charges_rate as number | null; if (b.goals) s.goals = b.goals as Store["goals"]; return { ok: true }; }
  if (path.startsWith("/crm/pilotage/semaine/")) { if (path.endsWith("/envoyer")) return { sent: TEAM.length }; if (typeof b.notes === "string") s.notes[id] = b.notes; if (b.held) s.held[id] = new Date().toISOString(); return { ok: true }; }
  const edit = <T extends { id: string }>(list: T[], make: (old: T | undefined) => T): T[] => (method === "DELETE" ? list.filter((x) => x.id !== id) : method === "PUT" ? list.map((x) => (x.id === id ? make(x) : x)) : [...list, make(undefined)]);
  if (path.startsWith("/crm/pilotage/depenses")) s.expenses = edit(s.expenses, (o) => ({ ...(b as unknown as Expense), id: o?.id ?? uid() }));
  if (path.startsWith("/crm/pilotage/contenus")) s.contents = edit(s.contents, (o) => ({ ...(b as unknown as Content), id: o?.id ?? uid(), assignee: who(b.assignee_id), published_at: b.status === "publie" ? o?.published_at ?? new Date().toISOString() : null }));
  if (path.startsWith("/crm/pilotage/taches")) s.tasks = edit(s.tasks, (o) => ({ ...(b as unknown as Task), id: o?.id ?? uid(), assignee: who(b.assignee_id), done_at: b.status === "done" ? o?.done_at ?? new Date().toISOString() : null }));
  return { ok: true, id: uid(), already: false };
}
