// Stock en démonstration : mêmes règles que backend/venio/modules/stock.py. Aucun site n'est lu, aucun message n'est envoyé.
import type { ApiError } from "../api";
import type { Item, Move, Offer, Order, Stock, Supplier, Unit } from "../stock";
import type { Tenant } from "./server";

type StoredItem = Pick<Item, "id" | "name" | "pack_label" | "unit" | "per_pack" | "quantity" | "alert_at" | "target"> & { uses: { service_id: string; amount: number; since: number }[]; offers: Omit<Offer, "supplier">[]; moves: (Move & { booking_id?: string })[] };
export type StockStore = { items: StoredItem[]; suppliers: Supplier[]; orders: Order[]; next: number };
type Req = { body: unknown };
type On<DB> = (method: string, path: string, h: (db: DB, req: Req, params: string[]) => unknown) => void;
type OfferIn = { id?: string; supplier: string; url: string | null; packs: number; price_cents: number | null; watch: boolean };
type ItemIn = { name: string; pack_label: string; unit: Unit; per_pack: number; alert_at: number | null; target: number | null; quantity?: number; uses: { service_id: string; amount: number }[]; offers: OfferIn[] };

const uuid = () => crypto.randomUUID(), iso = (ms = Date.now()) => new Date(ms).toISOString(), DAY = 86_400_000;
const EXAMPLES: Record<string, [string, string, Unit, number, number, number, number, number, number][]> = {
  // nom, vendu par, unité, contenu, en stock, alerte, voulu, par rendez-vous, prix
  soin: [["Coloration 60 ml", "tube", "ml", 60, 1.5, 3, 10, 60, 890], ["Oxydant 1 litre", "flacon", "ml", 1000, 2.4, 1, 4, 90, 1250], ["Gants jetables", "boîte", "piece", 100, 1.2, 1, 3, 2, 790], ["Serviettes jetables", "paquet", "piece", 50, 0.4, 1, 4, 1, 1190]],
  autre: [["Gants de protection", "boîte", "piece", 100, 0.6, 1, 3, 2, 790], ["Produit multi-surfaces", "bidon", "ml", 5000, 2.1, 1, 3, 150, 1890], ["Chiffons microfibres", "paquet", "utilisation", 40, 3, 1, 4, 1, 990]],
};

export function registerStock<DB>(on: unknown, h: { auth: (db: DB) => { t: Tenant; u: { full_name: string } }; err: (s: number, c: string, m: string) => ApiError }) {
  const add = on as On<DB>, gone = (m = "Produit introuvable.") => h.err(404, "not_found", m), r2 = (n: number) => Math.round(n * 100) / 100;
  const seed = (t: Tenant): StockStore => {
    const soin = /coiff|barb|ongl|beaut|esth|soin|spa|massage/i.test(t.vertical), sup = [{ id: uuid(), name: "Grossiste (exemple)", email: null }, { id: uuid(), name: "Boutique pro (exemple)", email: null }], svc = t.services.filter((s) => s.is_active)[0];
    return { next: 1, suppliers: sup, orders: [], items: EXAMPLES[soin ? "soin" : "autre"].map(([name, pack_label, unit, per_pack, q, a, g, use, price], n) => ({ id: uuid(), name, pack_label, unit, per_pack, quantity: r2(q * per_pack), alert_at: a * per_pack, target: g * per_pack,
      uses: svc ? [{ service_id: svc.id, amount: use, since: Date.now() }] : [], moves: [],
      offers: sup.slice(0, n % 2 ? 1 : 2).map((s, k) => ({ id: uuid(), supplier_id: s.id, url: null, packs: 1, price_cents: price + k * 140, was_cents: n === 0 && k === 0 ? price + 180 : null, changed_at: n === 0 && k === 0 ? iso(Date.now() - 2 * DAY) : null, source: "main" as const, watch: false, available: null, checked_at: null, error: null })) })) };
  };
  const log = (s: StockStore, i: StoredItem, kind: Move["kind"], delta: number, more: Partial<StoredItem["moves"][number]> = {}) => { i.quantity = r2(Math.max(0, i.quantity + delta)); i.moves.unshift({ id: s.next++, kind, delta: r2(delta), after: i.quantity, created_at: iso(), by: null, service: null, starts_at: null, supplier: null, ...more }); };
  const store = (t: Tenant) => {
    const s = (t.stock ??= seed(t));
    // Rendez-vous terminés depuis le réglage : leurs produits sortent du stock, une seule fois.
    for (const i of s.items) for (const u of i.uses) for (const b of t.bookings)
      if (b.service_id === u.service_id && ["confirmed", "completed"].includes(b.status) && b.ends_at <= Date.now() && b.ends_at > u.since && !i.moves.some((m) => m.booking_id === b.id))
        log(s, i, "rendez-vous", -Math.min(u.amount, i.quantity), { booking_id: b.id, service: t.services.find((x) => x.id === b.service_id)?.name ?? null, starts_at: iso(b.starts_at) });
    return s;
  };
  const view = (t: Tenant, s: StockStore, i: StoredItem): Item => {
    const offers = i.offers.map((o) => ({ ...o, supplier: s.suppliers.find((x) => x.id === o.supplier_id)?.name ?? "" }));
    const cheap = [...offers].sort((a, b) => Number(a.available === false) - Number(b.available === false) || Number(a.price_cents == null) - Number(b.price_cents == null) || (a.price_cents ?? 0) / a.packs - (b.price_cents ?? 0) / b.packs)[0];
    const on_order = s.orders.filter((o) => o.status === "commandee").flatMap((o) => o.lines).filter((l) => l.item_id === i.id).reduce((n, l) => n + l.lots * l.units, 0);
    const need = r2(i.uses.reduce((n, u) => n + u.amount * t.bookings.filter((b) => b.service_id === u.service_id && b.status === "confirmed" && b.ends_at > Date.now() && b.starts_at < Date.now() + 14 * DAY).length, 0));
    const here = i.quantity + on_order, a = i.alert_at, short = (a != null && here <= a) || here < need, goal = i.target || (a ? Math.max(a * 2, a + i.per_pack) : i.per_pack);
    const { moves: _m, ...rest } = i;
    return { ...rest, uses: i.uses.map(({ service_id, amount }) => ({ service_id, amount })), offers, best_offer_id: cheap?.id ?? null, on_order, need, to_order: short ? Math.max(1, Math.ceil(r2((Math.max(goal, need + (a ?? 0)) - here) / i.per_pack))) : 0,
      level: i.quantity <= 0 ? "vide" : a != null && i.quantity <= a ? "bas" : "ok" };
  };
  const item = (s: StockStore, id: string) => { const i = s.items.find((x) => x.id === id); if (!i) throw gone(); return i; };
  const fill = (s: StockStore, i: StoredItem, b: ItemIn) => {
    Object.assign(i, { name: b.name.trim(), pack_label: b.pack_label, unit: b.unit, per_pack: b.per_pack, alert_at: b.alert_at, target: b.target });
    i.uses = b.uses.map((u) => ({ ...u, since: i.uses.find((x) => x.service_id === u.service_id)?.since ?? Date.now() }));
    i.offers = b.offers.map((o) => {
      let sup = s.suppliers.find((x) => x.name.toLowerCase() === o.supplier.trim().toLowerCase());
      if (!sup) { sup = { id: uuid(), name: o.supplier.trim(), email: null }; s.suppliers.push(sup); }
      const old = i.offers.find((x) => x.id === o.id), same = old && old.url === o.url && old.packs === o.packs, priced = same && old.price_cents !== o.price_cents;
      return { id: old?.id ?? uuid(), supplier_id: sup.id, url: o.url, packs: o.packs, price_cents: o.price_cents, watch: o.watch, source: "main" as const, available: null, checked_at: null, error: null,
        was_cents: priced ? old.price_cents : same ? old.was_cents : null, changed_at: priced ? iso() : same ? old.changed_at : null };
    });
  };
  add("GET", "/stock", (db): Stock => { const { t } = h.auth(db), s = store(t); return { ready: true, items: s.items.map((i) => view(t, s, i)).sort((a, b) => a.name.localeCompare(b.name)), suppliers: [...s.suppliers].sort((a, b) => a.name.localeCompare(b.name)),
    services: t.services.filter((x) => x.is_active).map(({ id, name, price_cents, is_active }) => ({ id, name, price_cents, is_active })), orders: [...s.orders].sort((a, b) => Number(b.status === "commandee") - Number(a.status === "commandee") || b.created_at.localeCompare(a.created_at)) }; });
  add("POST", "/stock/items", (db, req) => { const { t, u } = h.auth(db), s = store(t), b = req.body as ItemIn, i: StoredItem = { id: uuid(), name: "", pack_label: "", unit: "piece", per_pack: 1, quantity: 0, alert_at: null, target: null, uses: [], offers: [], moves: [] };
    fill(s, i, b); if (b.quantity) log(s, i, "inventaire", b.quantity, { by: u.full_name }); s.items.push(i); return view(t, s, i); });
  add("PUT", "/stock/items/:id", (db, req, [id]) => { const { t } = h.auth(db), s = store(t), i = item(s, id); fill(s, i, req.body as ItemIn); return view(t, s, i); });
  add("DELETE", "/stock/items/:id", (db, _r, [id]) => { const s = store(h.auth(db).t); item(s, id); s.items = s.items.filter((x) => x.id !== id); return { ok: true }; });
  add("POST", "/stock/items/:id/move", (db, req, [id]) => { const { t, u } = h.auth(db), s = store(t), i = item(s, id), b = req.body as { kind: "utilisation" | "reception" | "inventaire"; quantity: number };
    log(s, i, b.kind, b.kind === "reception" ? b.quantity : b.kind === "inventaire" ? b.quantity - i.quantity : -Math.min(b.quantity, i.quantity), { by: u.full_name }); return view(t, s, i); });
  add("GET", "/stock/items/:id/moves", (db, _r, [id]) => item(store(h.auth(db).t), id).moves.slice(0, 40));
  add("PUT", "/stock/services/:id", (db, req, [id]) => { const s = store(h.auth(db).t), b = req.body as { item_id: string; amount: number }[];
    for (const i of s.items) { const w = b.find((x) => x.item_id === i.id), old = i.uses.find((x) => x.service_id === id); i.uses = [...i.uses.filter((x) => x.service_id !== id), ...(w ? [{ service_id: id, amount: w.amount, since: old?.since ?? Date.now() }] : [])]; } return { ok: true }; });
  add("POST", "/stock/link", (_db, req) => { const url = (req.body as { url: string }).url; let host = ""; try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { throw h.err(422, "bad_link", "Collez un lien complet, qui commence par https://"); }
    const core = host.split(".").slice(-2)[0] ?? ""; return { url, supplier: core.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" "), name: null, price_cents: null, available: null, error: "La démonstration ne lit pas les sites. Notez le prix vous-même." }; });
  add("POST", "/stock/offers/:id/check", (db, _r, [id]) => { const { t } = h.auth(db), s = store(t), i = s.items.find((x) => x.offers.some((o) => o.id === id)); if (!i) throw gone(); i.offers.find((o) => o.id === id)!.error = "La démonstration ne lit pas les sites."; return view(t, s, i); });
  add("PUT", "/stock/suppliers/:id", (db, req, [id]) => { const x = store(h.auth(db).t).suppliers.find((v) => v.id === id); if (!x) throw gone("Fournisseur introuvable."); Object.assign(x, req.body); return { ok: true }; });
  add("POST", "/stock/orders", (db, req) => { const s = store(h.auth(db).t), b = req.body as { supplier_id: string | null; lines: { item_id: string; offer_id: string | null; lots: number }[] };
    const o: Order = { id: uuid(), supplier_id: b.supplier_id, supplier_name: s.suppliers.find((x) => x.id === b.supplier_id)?.name ?? "Sans fournisseur", status: "commandee", expected_on: null, created_at: iso(), closed_at: null,
      lines: b.lines.map((l) => { const i = item(s, l.item_id), of = i.offers.find((x) => x.id === l.offer_id), n = of?.packs ?? 1; return { id: uuid(), item_id: i.id, label: i.name + (n > 1 ? ` (lot de ${n})` : ""), lots: l.lots, units: i.per_pack * n, price_cents: of?.price_cents ?? null, received: 0 }; }) };
    s.orders.push(o); return { id: o.id }; });
  const open = (s: StockStore, id: string) => { const o = s.orders.find((x) => x.id === id); if (!o) throw gone("Commande introuvable."); if (o.status !== "commandee") throw h.err(409, "closed", "Cette commande est déjà terminée."); return o; };
  add("POST", "/stock/orders/:id/receive", (db, req, [id]) => { const { t, u } = h.auth(db), s = store(t), o = open(s, id), b = req.body as { lines: { id: string; lots: number }[] };
    for (const l of o.lines) { l.received = b.lines.find((x) => x.id === l.id)?.lots ?? 0; const i = s.items.find((x) => x.id === l.item_id); if (i && l.received) log(s, i, "reception", l.received * l.units, { by: u.full_name, supplier: o.supplier_name }); }
    o.status = "recue"; o.closed_at = iso(); return { ok: true }; });
  add("POST", "/stock/orders/:id/cancel", (db, _r, [id]) => { const o = open(store(h.auth(db).t), id); o.status = "annulee"; o.closed_at = iso(); return { ok: true }; });
}
