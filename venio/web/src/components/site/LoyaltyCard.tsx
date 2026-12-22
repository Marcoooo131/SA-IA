import { LogoMark } from "@/components/ui";

/** Illustration de la carte de fidélité telle qu'un client l'a dans son téléphone (exemple, noms fictifs). */
export function LoyaltyCard() {
  return (
    <figure className="mx-auto w-full max-w-[400px]">
      <div role="img" aria-label="Exemple de carte de fidélité : Salon Camille, 7 tampons sur 10, la dixième coupe offerte." className="rounded-[20px] bg-ink p-6 text-white">
        <div aria-hidden>
          <div className="flex items-center justify-between"><span className="font-display text-xl font-semibold tracking-tight">Salon Camille</span><LogoMark inverted className="h-8 w-8" /></div>
          <div className="mt-9 grid grid-cols-5 gap-3">
            {Array.from({ length: 10 }, (_, i) => (
              <span key={i} className={`grid aspect-square place-items-center rounded-full text-sm font-semibold ${i < 7 ? "bg-signal text-ink" : "border-2 border-dashed border-white/35 text-white/60"}`}>{i < 7 ? "" : i + 1}</span>
            ))}
          </div>
          <div className="mt-8 flex items-end justify-between"><span><span className="block text-sm text-white/70">Léa</span><span className="tabular text-lg font-semibold">7 passages sur 10</span></span><span className="text-right text-sm text-white/70">La 10e coupe<br />est offerte</span></div>
        </div>
      </div>
      <figcaption className="mt-3 text-sm text-ink-muted">Exemple de carte. Vous choisissez la récompense.</figcaption>
    </figure>
  );
}
