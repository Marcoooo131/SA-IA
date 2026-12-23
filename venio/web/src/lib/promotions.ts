// Promotions : mêmes règles de calcul que backend/venio/modules/promotions.py.
import { type Priced, euros, priceLabel } from "./format";

export type PromoKind = "percent" | "amount" | "price";
/** Promotion appliquée à une prestation ou gardée sur un rendez-vous. */
export type Promo = { id?: string; name: string; label: string; ends_on?: string | null; banner?: boolean; price_cents?: number | null; old_price_cents: number | null; old_price_label?: string | null };
export type Promotion = { id: string; name: string; kind: PromoKind; value: number; all_services: boolean; service_ids: string[]; starts_on: string | null; ends_on: string | null; banner: boolean; is_active: boolean };
export type PromotionRow = Promotion & { status: "running" | "planned" | "ended" | "off"; label: string; bookings: number };

/** « 31 décembre » */
export const dayLabel = (d: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
export const promoLabel = (kind: PromoKind, value: number) => kind === "percent" ? (value === 100 ? "Offert" : `−${value}\u00a0%`) : kind === "amount" ? `−${euros(value)}` : "Prix spécial";
export function discounted(base: number | null, kind: PromoKind, value: number): number | null {
  if (kind === "price") return value;
  if (base === null) return null;
  return kind === "percent" ? Math.round((base * (100 - value)) / 100) : Math.max(0, base - value);
}
export function statusOf(p: Promotion, today: string): PromotionRow["status"] {
  if (!p.is_active) return "off";
  if (p.ends_on && p.ends_on < today) return "ended";
  return p.starts_on && p.starts_on > today ? "planned" : "running";
}
/** Meilleure promotion en cours pour une prestation : une seule s'applique, la plus avantageuse pour le client. */
export function bestPromo(s: Priced & { id: string }, promos: Promotion[], today: string): Promo | null {
  const base = s.price_cents ?? null;
  let best: { p: Promotion; price: number | null; rank: [number, number] } | null = null;
  for (const p of promos) {
    if (statusOf(p, today) !== "running" || (!p.all_services && !p.service_ids.includes(s.id))) continue;
    const price = discounted(base, p.kind, p.value);
    if (base !== null && price !== null && price >= base) continue;
    const rank: [number, number] = [price === null ? 1 : 0, price ?? -p.value];
    if (!best || rank[0] < best.rank[0] || (rank[0] === best.rank[0] && rank[1] < best.rank[1])) best = { p, price, rank };
  }
  return best && { id: best.p.id, name: best.p.name, label: promoLabel(best.p.kind, best.p.value), ends_on: best.p.ends_on, banner: best.p.banner,
    price_cents: best.price ?? base, old_price_cents: base, old_price_label: base === null ? null : priceLabel(s) };
}
/** « 28 € au lieu de 35 € », ou seulement l'étiquette si aucun montant n'est affiché. */
export function promoText(p: Promo): string {
  if (p.price_cents == null) return p.label;
  return p.old_price_cents == null ? euros(p.price_cents) : `${euros(p.price_cents)} au lieu de ${euros(p.old_price_cents)}`;
}

/** Annonces du haut de page : une ligne par promotion, avec les prestations concernées. */
export function announcements(services: { name: string; promo?: Promo | null }[]): { id: string; text: string }[] {
  const groups = new Map<string, { promo: Promo; names: string[] }>();
  for (const s of services) if (s.promo?.id && s.promo.banner) groups.set(s.promo.id, { promo: s.promo, names: [...(groups.get(s.promo.id)?.names ?? []), s.name] });
  return [...groups.entries()].slice(0, 2).map(([id, { promo, names }]) => {
    const what = names.length === services.length && names.length > 1 ? "sur toutes les prestations" : names.length > 2 ? `sur ${names.length} prestations` : `sur ${names.join(" et ")}`;
    const offer = promo.label === "Prix spécial" && names.length === 1 && promo.price_cents != null ? `${names[0]} à ${promoText(promo)}` : `${promo.label} ${what}`;
    return { id, text: `${promo.name} : ${offer}${promo.ends_on ? `, jusqu'au ${dayLabel(promo.ends_on)}` : ""}` };
  });
}
