// Stock : types renvoyés par /api/stock et façons de les écrire. Les quantités sont toujours dans l'unité consommée (ml, pièce…) ;
// « per_pack » dit combien en contient ce qu'on achète (un tube, une boîte…).
import { LANGUE } from "@/langues/langue";
import { euros } from "./format";

export type Unit = "piece" | "utilisation" | "ml" | "g" | "cm";
export type Offer = { id: string; supplier_id: string; supplier: string; url: string | null; packs: number; price_cents: number | null; was_cents: number | null; changed_at: string | null;
  source: "main" | "site"; watch: boolean; available: boolean | null; checked_at: string | null; error: string | null };
export type Item = { id: string; name: string; pack_label: string; unit: Unit; per_pack: number; quantity: number; alert_at: number | null; target: number | null; on_order: number; need: number;
  uses: { service_id: string; amount: number }[]; offers: Offer[]; best_offer_id: string | null; to_order: number; level: "vide" | "bas" | "ok" };
export type Supplier = { id: string; name: string; email: string | null };
export type StockService = { id: string; name: string; price_cents: number | null; is_active: boolean };
export type OrderLine = { id: string; item_id: string | null; label: string; lots: number; units: number; price_cents: number | null; received: number };
export type Order = { id: string; supplier_id: string | null; supplier_name: string; status: "commandee" | "recue" | "annulee"; expected_on: string | null; created_at: string; closed_at: string | null; lines: OrderLine[] };
export type Stock = { ready: boolean; items: Item[]; suppliers: Supplier[]; services: StockService[]; orders: Order[] };
export type Move = { id: number; kind: "rendez-vous" | "utilisation" | "reception" | "inventaire"; delta: number; after: number; created_at: string; by: string | null; service: string | null; starts_at: string | null; supplier: string | null };

export const UNITS: [Unit, string][] = [["piece", "Pièces"], ["utilisation", "Utilisations"], ["ml", "Millilitres (ml)"], ["g", "Grammes (g)"], ["cm", "Centimètres (cm)"]];
export const PACKS = ["pièce", "tube", "flacon", "boîte", "pot", "paquet", "rouleau", "bidon"];
const RECENT = 21 * 86_400_000;

export const num = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
/** Nombre tapé à la française (« 2,5 »). Vide ou faux : null. */
export const parse = (t: string) => { const v = Number(t.trim().replace(/\s/g, "").replace(",", ".")); return t.trim() && Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null; };
export const typed = (n: number | null) => (n == null ? "" : String(Math.round(n * 100) / 100).replace(".", ","));

/** « tube » → « tubes », « rouleau » → « rouleaux » ; en portugais « utilização » → « utilizações ». Seul le premier mot change. */
export const plural = (label: string, n: number) => {
  if (n < 2) return label;
  const [first, ...rest] = label.split(" ");
  if (LANGUE === "pt") return [/ão$/i.test(first) ? first.replace(/ão$/i, "ões") : /m$/i.test(first) ? first.replace(/m$/i, "ns") : /[rz]$/i.test(first) ? `${first}es` : /[sx]$/i.test(first) ? first : `${first}s`, ...rest].join(" ");
  return [/[sxz]$/i.test(first) ? first : /eau$/i.test(first) ? `${first}x` : `${first}s`, ...rest].join(" ");
};
export const unitName = (u: Unit, n: number) => (u === "piece" ? plural("pièce", n) : u === "utilisation" ? plural("Utilisation".toLowerCase(), n) : u);
type Sized = Pick<Item, "pack_label" | "unit" | "per_pack">;
/** Acheté et consommé à la même unité : pas de conversion à montrer. */
export const plain = (i: Sized) => i.per_pack === 1;
export const inUnits = (i: Sized, q: number) => (plain(i) ? inPacks(i, q) : `${num(q)} ${unitName(i.unit, q)}`);
export function inPacks(i: Sized, q: number) { const n = Math.round((q / i.per_pack) * 10) / 10; return `${num(n)} ${plural(i.pack_label, n)}`; }

/** Prix d'une unité achetée, en centimes. */
export const packPrice = (o: Offer) => (o.price_cents == null ? null : o.price_cents / o.packs);
export const best = (i: Item) => i.offers.find((o) => o.id === i.best_offer_id) ?? null;
/** Baisse récente du prix, en pourcentage. */
export const drop = (o: Offer) => (o.price_cents && o.was_cents && o.price_cents < o.was_cents && o.changed_at && Date.now() - Date.parse(o.changed_at) < RECENT ? Math.round((1 - o.price_cents / o.was_cents) * 100) : 0);
/** Coût des produits d'une prestation, d'après le meilleur prix connu. « partial » : un prix manque. */
export function serviceCost(items: Item[], service: string) {
  let cents = 0, partial = false, any = false;
  for (const i of items) {
    const use = i.uses.find((u) => u.service_id === service), b = best(i), p = b && packPrice(b);
    if (!use) continue;
    if (p == null) partial = true; else { cents += (p / i.per_pack) * use.amount; any = true; }
  }
  return any ? { cents: Math.round(cents), partial } : null;
}
export const orderText = (lines: { label: string; lots: number; url?: string | null }[]) => lines.map((l) => `- ${l.lots} × ${l.label}${l.url ? `\n  ${l.url}` : ""}`).join("\n");
export const orderTotal = (lines: { lots: number; price_cents: number | null }[]) => { const known = lines.filter((l) => l.price_cents != null); return known.length ? `${known.length < lines.length ? "au moins " : ""}${euros(known.reduce((n, l) => n + l.lots * l.price_cents!, 0))}` : null; };
