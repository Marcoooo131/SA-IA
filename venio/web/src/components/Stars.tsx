import { Star } from "lucide-react";

const fmt = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Étoiles en lecture seule (note sur 5, demi-étoiles arrondies au plus proche). */
export function Stars({ value, className = "h-4 w-4" }: { value: number; className?: string }) {
  return (
    <span className="inline-flex items-center" aria-hidden>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={`${className} ${value >= i - 0.25 ? "fill-amber-400 text-amber-400" : "text-current opacity-30"}`} />
      ))}
    </span>
  );
}

/** « ★★★★☆ 4,6 · 12 avis », avec un texte lisible par les lecteurs d'écran. */
export function RatingBadge({ rating, className = "" }: { rating: { average: number; count: number }; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${className}`}>
      <Stars value={rating.average} />
      <span className="font-semibold tabular-nums">{fmt(rating.average)}</span>
      <span className="opacity-80">· {rating.count} avis</span>
      <span className="sr-only">Note moyenne {fmt(rating.average)} sur 5, {rating.count} avis vérifiés</span>
    </span>
  );
}
