"use client";
// Héros : la journée d'un salon. Un appel manqué à 10:42 devient, par le fil du logo, le rendez-vous de 14:00.
// La scène se joue une fois à l'arrivée ; sans animation (ou sans JavaScript), le résultat final est affiché.
import { RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "@/components/ui";

const LAST = 4;
const TIMING = [700, 1100, 1900, 2100]; // attente avant les étapes 1 à 4

function Row({ time, children, dim }: { time: string; children: ReactNode; dim?: boolean }) {
  return (
    <li className="grid grid-cols-[3.25rem_1.5rem_1fr] items-start">
      <span className={cx("tabular pt-2.5 text-sm", dim ? "text-ink-subtle" : "font-semibold text-ink")}>{time}</span>
      {children}
    </li>
  );
}
const Slot = ({ what, who, busy }: { what: string; who: string; busy?: boolean }) => (
  <span className={cx("col-start-3 flex items-center justify-between gap-3 rounded-control px-3 py-2.5 text-sm", busy ? "bg-ink text-white" : "bg-sunken text-ink")}>
    <span><span className="font-medium">{what}</span> <span className={busy ? "text-white/70" : "text-ink-muted"}>{who}</span></span>
    {busy && <span className="text-xs text-white/70">en cours</span>}
  </span>
);

export function HeroDay() {
  const [step, setStep] = useState(LAST);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const play = useCallback(() => {
    timers.current.forEach(clearTimeout);
    setStep(0);
    let t = 0;
    timers.current = TIMING.map((d, i) => { t += d; return setTimeout(() => setStep(i + 1), t); });
  }, []);
  useEffect(() => {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) play();
    return () => timers.current.forEach(clearTimeout);
  }, [play]);

  const on = (n: number) => cx("transition-[opacity,transform] duration-500 ease-out-soft motion-reduce:transition-none", step >= n ? "opacity-100" : "translate-y-1.5 opacity-0");
  return (
    <div className="flex h-full flex-col justify-center bg-signal px-4 py-8 sm:px-8 md:py-12 lg:px-10 xl:pr-16">
      <div className="mx-auto w-full max-w-[460px] rounded-frame bg-surface p-4 sm:p-5" role="img"
        aria-label="Exemple : à 10:42, le Salon Camille manque un appel. Veanio envoie un SMS avec le lien de réservation. Léa réserve elle-même le créneau libre de 14:00.">
        <div aria-hidden>
          <div className="mb-3 flex items-baseline justify-between border-b border-line pb-3">
            <span className="font-display text-lg font-semibold tracking-tight text-ink">Mardi</span>
            <span className="text-sm text-ink-muted">Salon Camille</span>
          </div>
          <ul className="space-y-1.5">
            <Row time="09:00" dim><Slot what="Coupe homme" who="Marc" /></Row>
            <Row time="10:30" dim><Slot what="Couleur" who="Sofia" busy /></Row>
            <li className={cx("relative grid grid-cols-[3.25rem_1.5rem_1fr] items-start", on(1))}>
              <span className="tabular pt-2 text-sm font-semibold text-ink">10:42</span>
              <span className="relative flex justify-center self-stretch">
                <i className="absolute top-[11px] z-10 h-3 w-3 rounded-full bg-signal" />
                {/* Le fil : de l'appel manqué au rendez-vous. */}
                <i className={cx("absolute bottom-[-14px] top-4 w-[2.5px] origin-top bg-ink transition-transform duration-[1800ms] ease-out-soft motion-reduce:transition-none", step >= 3 ? "scale-y-100" : step === 2 ? "scale-y-50" : "scale-y-0")} />
              </span>
              <span className="space-y-2 pb-3">
                <span className="block py-2 text-sm font-medium text-ink">Appel manqué, vous êtes occupée</span>
                <span className={cx("block rounded-[14px] rounded-tl-[4px] border border-line-strong px-3.5 py-2.5 text-sm leading-snug text-ink", on(2))}>
                  Bonjour, ici le Salon Camille. Désolée, j&apos;étais avec une cliente&nbsp;! Réservez ici&nbsp;: <span className="underline underline-offset-2">veanio.fr/r/salon-camille</span>
                </span>
                <span className={cx("block text-sm text-ink-muted", on(3))}>Léa ouvre le lien et choisit 14:00.</span>
              </span>
            </li>
            <li className="grid grid-cols-[3.25rem_1.5rem_1fr] items-start">
              <span className={cx("tabular pt-3 text-sm transition-colors duration-500", step >= LAST ? "font-semibold text-ink" : "text-ink-subtle")}>14:00</span>
              <span className="flex justify-center pt-[13px]"><i className={cx("h-4 w-4 rounded-full border-[2.5px] bg-surface transition-colors duration-500", step >= LAST ? "border-ink" : "border-line-strong")} /></span>
              <span className="relative block min-h-[56px]">
                <span className={cx("absolute inset-0 flex items-center rounded-control border border-dashed border-line-strong px-3 text-sm text-ink-subtle transition-opacity duration-500", step >= LAST && "opacity-0")}>Libre</span>
                <span className={cx("relative flex min-h-[56px] items-center justify-between gap-3 rounded-control bg-signal px-3 py-2 text-sm text-ink transition-[opacity,transform] duration-500 ease-out-soft motion-reduce:transition-none", step >= LAST ? "opacity-100" : "scale-[0.97] opacity-0")}>
                  <span><span className="font-semibold">Coupe et brushing</span> Léa</span><span className="shrink-0 text-xs font-medium">réservé en ligne</span>
                </span>
              </span>
            </li>
            <Row time="16:00" dim><Slot what="Brushing" who="Inès" /></Row>
          </ul>
        </div>
      </div>
      <div className="mx-auto mt-3 flex w-full max-w-[460px] items-center justify-between text-sm text-ink">
        <span>Exemple, noms fictifs</span>
        <button type="button" onClick={play} className="-mr-2 inline-flex h-10 items-center gap-1.5 rounded-control px-2 font-medium hover:bg-ink/10 motion-reduce:hidden"><RotateCcw aria-hidden className="h-4 w-4" />Revoir</button>
      </div>
    </div>
  );
}
