// Suppléments d'une prestation, carnets de séances et sommes à régler (backend/venio/modules/extras.py et carnets.py).
import { durationLabel, euros, type Priced } from "./format";

export type Extra = { id: string; name: string; price_cents: number | null; minutes: number };
export type Pack = { id: string; name: string; service: string | null; service_id: string | null; total: number; used: number; left: number; planned: number; since: string };
export type Due = { id: string; cents: number | null; what: string; booking_id: string | null; created_at: string };

/** « +15 €, +30 min » ; rien si le supplément est offert et ne prend pas de temps. */
export const extraText = (x: Extra) => [x.price_cents ? `+${euros(x.price_cents)}` : "", x.minutes ? `+${durationLabel(x.minutes)}` : ""].filter(Boolean).join(", ");

/** La prestation avec ce qui est choisi : plus longue, et plus chère si elle a un prix. */
export function withExtras<T extends Priced>(service: T, chosen: Extra[]): T {
  const more = chosen.reduce((n, x) => n + (x.price_cents ?? 0), 0);
  return { ...service, duration_min: service.duration_min + chosen.reduce((n, x) => n + x.minutes, 0), price_cents: service.price_cents == null ? service.price_cents : service.price_cents + more };
}

export const names = (list?: { name: string }[] | null) => (list ?? []).map((x) => x.name).join(", ");
