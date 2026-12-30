// Prix d'une prestation, promotion comprise : ancien prix barré, nouveau prix, étiquette de la remise.
import { type Priced, priceLabel } from "@/lib/format";
import type { Promo } from "@/lib/promotions";

type P = Priced & { promo?: Promo | null };
const old = (s: P) => (s.promo && priceLabel(s) ? s.promo.old_price_label : null);

export function OldPrice({ s }: { s: P }) {
  return old(s) ? <><span className="sr-only">au lieu de </span><s className="text-[.8em] font-normal opacity-75">{old(s)}</s></> : null;
}
export function Price({ s, empty }: { s: P; empty?: string }) {
  const now = priceLabel(s);
  if (!now) return empty ? <>{empty}</> : null;
  return old(s) ? <span className="inline-flex flex-row-reverse flex-wrap items-baseline justify-start gap-x-1.5">{<span className="whitespace-nowrap">{now}</span>}<OldPrice s={s} /></span> : <span className="whitespace-nowrap">{now}</span>;
}
/** « −20 % », aux couleurs de la page. */
export function PromoTag({ promo }: { promo?: Promo | null }) {
  return promo ? <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-[var(--brand-accent,var(--color-ink))] px-2 py-0.5 align-middle font-sans text-xs font-semibold normal-case tracking-normal text-[var(--accent-fg,#fff)]" title={promo.name}>{promo.label}</span> : null;
}
