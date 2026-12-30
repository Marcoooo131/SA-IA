// Suppléments d'une prestation, carnets de séances et sommes à régler (backend/venio/modules/extras.py et carnets.py).
import type { Answers, FlowDefinition } from "./flow";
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

const bare = (t: string) => ` ${t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim()} `;

/** Les suppléments que les réponses demandent déjà : « Nail art » coché dans les questions l'est aussi ici, avec son prix et sa durée. */
export function asked(def: FlowDefinition | null, answers: Answers, offered: Extra[]): Extra[] {
  const said = (def?.steps ?? []).flatMap((st) => { const v = answers[st.id]; return st.options.filter((o) => (Array.isArray(v) ? v.includes(o.value) : v === o.value)).map((o) => bare(o.label)); });
  return offered.filter((x) => said.some((l) => l.includes(bare(x.name)) || (bare(x.name).includes(l) && l.trim().length > 3)));
}
