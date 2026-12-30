"use client";
// Simulateur : uniquement les chiffres du visiteur, aucune statistique inventée.
import { useEffect, useRef, useState } from "react";
import { Cta } from "../Cta";
import { Clip } from "./Stage";
import { calm } from "@/lib/motion";
import { LANGUE } from "@/langues/langue";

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
    if (calm()) { cur.current = target; setV(target); return; }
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
    <div className="grid overflow-hidden rounded-frame bg-surface lg:grid-cols-[1.05fr_1fr]">
      <div className="flex flex-col justify-center gap-8 p-6 md:gap-12 md:p-10">
        <Slider label="Appels manqués par semaine" value={calls} set={setCalls} min={1} max={40} step={1} show={String(calls)} />
        <Slider label={"Sur 10 de ces appels, combien auraient réservé\u00a0?"} value={rate} set={setRate} min={1} max={10} step={1} show={`${rate} sur 10`} />
        <Slider label="Prix moyen d'un rendez-vous" value={price} set={setPrice} min={15} max={500} step={5} show={`${price} €`} />
      </div>
      <div className="relative flex flex-col bg-black text-white">
        {/* Les cartes de la vidéo portent des mots français : elle ne sert que dans la version française. */}
        {LANGUE === "fr" ? <Clip name="dominos-nuit" ratio="900 / 683" replay={monthly} label="Des cartes bleu nuit « appel manqué », « demande oubliée » et « devis en attente » tombent comme des dominos" /> : <span aria-hidden className="block h-20" />}
        <div className="relative -mt-14 bg-gradient-to-b from-transparent via-black/90 via-20% to-black p-6 pt-8 md:p-9 md:pt-10">
        <p className="text-white/75">Ce qui vous échappe chaque mois</p>
        <p className="tabular mt-1 text-6xl font-extrabold leading-none tracking-[-0.05em] text-signal md:text-7xl" aria-hidden>{euros(shown)} €</p>
        <p className="sr-only" aria-live="polite">{euros(monthly)} euros par mois</p>
        <p className="mt-5 text-white/75">{monthly < 39 ? "Avec ces chiffres, les appels manqués ne suffisent pas à payer les 39 € par mois. Veanio vaut alors surtout pour la réservation en ligne, l'agenda et les rappels." : <>Veanio coûte 39 € par mois&nbsp;: {months === 1 ? "un seul rendez-vous récupéré suffit" : `${months} rendez-vous récupérés suffisent`} à le payer.</>}</p>
        <Cta href="/inscription" tone="light" className="mt-7">Essai gratuit</Cta>
        <p className="mt-5 text-xs text-white/60">Calcul fait avec vos chiffres, à titre d&apos;estimation. Tous les appels manqués ne se récupèrent pas.</p>
        </div>
      </div>
    </div>
  );
}
