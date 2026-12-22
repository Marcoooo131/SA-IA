"use client";
// Simulateur : uniquement les chiffres du visiteur, aucune statistique inventée.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/ui";

const euros = (n: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(n);

function Slider({ label, value, set, min, max, step, show }: { label: string; value: number; set: (n: number) => void; min: number; max: number; step: number; show: string }) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between gap-4"><span className="font-medium text-ink">{label}</span><span className="tabular whitespace-nowrap text-xl font-semibold text-ink">{show}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={show} onChange={(e) => set(Number(e.target.value))}
        className="range mt-2 w-full" style={{ "--v": `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} />
    </label>
  );
}

/** Le montant glisse vers sa nouvelle valeur (immédiat si les animations sont réduites). */
function useGlide(target: number) {
  const [v, setV] = useState(target);
  const cur = useRef(target);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { cur.current = target; setV(target); return; }
    let raf = 0;
    const tick = () => {
      const d = target - cur.current;
      cur.current = Math.abs(d) < 1 ? target : cur.current + d * 0.18;
      setV(cur.current);
      if (cur.current !== target) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}

export function MissedCallsSimulator() {
  const [calls, setCalls] = useState(6);
  const [rate, setRate] = useState(3);
  const [price, setPrice] = useState(50);
  const monthly = Math.round((calls * 52) / 12 * (rate / 10) * price);
  const shown = useGlide(monthly);
  const months = Math.ceil(39 / price);
  return (
    <div className="grid overflow-hidden rounded-frame border border-line bg-surface lg:grid-cols-[1.15fr_1fr]">
      <div className="space-y-8 p-6 md:p-9">
        <Slider label="Appels manqués par semaine" value={calls} set={setCalls} min={1} max={40} step={1} show={String(calls)} />
        <Slider label={"Sur 10 de ces appels, combien auraient réservé\u00a0?"} value={rate} set={setRate} min={1} max={10} step={1} show={`${rate} sur 10`} />
        <Slider label="Prix moyen d'un rendez-vous" value={price} set={setPrice} min={15} max={500} step={5} show={`${price} €`} />
      </div>
      <div className="flex flex-col justify-center bg-ink p-6 text-white md:p-9">
        <p className="text-white/75">Ce qui vous échappe chaque mois</p>
        <p className="tabular mt-1 font-display text-6xl font-semibold leading-none md:text-7xl" aria-hidden>{euros(shown)} €</p>
        <p className="sr-only" aria-live="polite">{euros(monthly)} euros par mois</p>
        <p className="mt-5 text-white/75">Veanio coûte 39 € par mois&nbsp;: {months === 1 ? "un seul rendez-vous récupéré suffit" : `${months} rendez-vous récupérés suffisent`} à le payer.</p>
        <Link href="/inscription" className={buttonClass("secondary", "lg", "mt-7 w-fit border-white bg-white")}>Essayer 14 jours gratuitement</Link>
        <p className="mt-5 text-xs text-white/60">Calcul fait avec vos chiffres, à titre d&apos;estimation. Tous les appels manqués ne se récupèrent pas.</p>
      </div>
    </div>
  );
}
