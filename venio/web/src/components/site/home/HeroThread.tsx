"use client";
// Le fil du logo raconte Veanio : de l'appel manqué au rappel de la veille. Le visiteur choisit son métier.
// Joué une fois à l'ouverture, puis immobile. Sur téléphone, le fil descend au lieu de traverser l'écran.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useGlide } from "@/components/motion";
import { cx } from "@/components/ui";
import { calm } from "@/lib/motion";

const TRADES = [
  { label: "Coiffure", who: "Manon", need: "Couleur racines", busy: "Vous êtes en pleine coupe." },
  { label: "Artisan", who: "Mme Morel", need: "Visite pour la cuisine", busy: "Vous êtes sur le chantier." },
  { label: "Garage", who: "Julie", need: "Pneus hiver", busy: "Vous êtes sous une voiture." },
  { label: "Ongles", who: "Nina", need: "Remplissage gel", busy: "Vous êtes en pleine pose." },
  { label: "Coach sportif", who: "Sarah", need: "Séance d'essai", busy: "Vous comptez les répétitions." },
  { label: "Ménage", who: "Élodie", need: "Première visite", busy: "Vous êtes chez un client." },
];
const PATH = "M60 262C190 262 190 112 320 112C455 112 455 226 590 226C725 226 725 96 860 96C975 96 975 212 1090 212";
const OFF = [1, 0.735, 0.475, 0.215, 0];
// Position de l'anneau, puis de sa carte, dans un cadre de 1180 sur 296.
const PLACE = [[60, 262, 0, 120], [320, 112, 236, 150], [590, 226, 490, 74], [860, 96, 760, 132], [1090, 212, 980, 60]];

export function HeroThread() {
  const [trade, setTrade] = useState(0);
  const [i, setI] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { box, style } = useGlide<HTMLDivElement>(trade);
  const t = TRADES[trade];
  const play = useCallback(() => {
    clearTimeout(timer.current);
    if (calm()) { setI(4); return; }
    setI(0);
    const step = (n: number) => { if (n < 5) timer.current = setTimeout(() => { setI(n); step(n + 1); }, 1800); };
    step(1);
  }, []);
  useEffect(() => {
    const el = root.current;
    if (!el || calm()) { setI(4); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { play(); io.disconnect(); } }, { threshold: 0.3 });
    io.observe(el);
    return () => { io.disconnect(); clearTimeout(timer.current); };
  }, [play]);
  const stops: [string, string, string][] = [["10:42", "Appel manqué", t.busy], ["10:42", "Le SMS part tout seul", "Avec votre lien de réservation."], ["10:47", `${t.who} réserve`, `${t.need}, jeudi à 14:00.`], ["10:47", "C'est dans l'agenda", "La confirmation est partie."], ["La veille", "Rappel envoyé", "Vous n'avez rien eu à faire."]];
  const card = (k: number) => cx("rounded-card px-4 py-3 text-left transition-colors duration-300", k === i ? "bg-white text-ink" : k < i ? "text-white" : "text-[#b4bccd]");
  const time = (k: number) => cx("block text-[15px] font-semibold", k === i ? "text-signal-strong" : k < i && "text-signal");
  const ring = (k: number) => cx("block rounded-full border-[6px] transition-colors duration-300", k === 0 ? "border-signal bg-signal" : k === i ? "border-white bg-signal" : k < i ? "border-white bg-[#040814]" : "border-[#6d7a97] bg-[#040814]");
  const text = ([a, b, c]: [string, string, string], k: number) => <><span className={time(k)}>{a}</span><span className="block font-semibold leading-tight">{b}</span><span className="mt-0.5 block text-[15px] leading-snug">{c}</span></>;
  const go = (k: number) => { clearTimeout(timer.current); setI(k); };
  return (
    <div ref={root}>
      <div className="flex items-center gap-2">
        <div ref={box} role="group" aria-label="Choisissez votre métier" className="relative -mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
          <span aria-hidden className="glide absolute rounded-full bg-white" style={style} />
          {TRADES.map((x, k) => <button key={x.label} type="button" aria-pressed={k === trade} data-on={k === trade || undefined} onClick={() => { setTrade(k); play(); }} className={cx("press relative min-h-11 shrink-0 rounded-full border px-4 font-medium", k === trade ? "border-transparent text-ink" : "border-white/35 text-white hover:bg-white/10")}>{x.label}</button>)}
          <Link href="/secteurs" className="press flex min-h-11 shrink-0 items-center px-3 font-medium underline decoration-white/40 underline-offset-4 hover:decoration-white">Tous les métiers</Link>
        </div>
        <button type="button" onClick={play} className="press ml-auto hidden min-h-11 shrink-0 px-3 font-medium underline decoration-white/40 underline-offset-4 hover:decoration-white lg:block">Rejouer</button>
      </div>

      <div className="relative mt-3 hidden h-[296px] lg:block">
        <svg viewBox="0 0 1180 296" preserveAspectRatio="none" aria-hidden className="absolute inset-0 h-full w-full overflow-visible" fill="none">
          <path d={PATH} stroke="rgb(255 255 255 / .24)" strokeWidth={4} vectorEffect="non-scaling-stroke" />
          <path d={PATH} pathLength={1} stroke="var(--color-signal)" strokeWidth={6} strokeLinecap="round" strokeDasharray="1 1" style={{ strokeDashoffset: OFF[i], transition: "stroke-dashoffset 1100ms cubic-bezier(.45,0,.2,1)" }} />
        </svg>
        {stops.map((s, k) => { const [x, y, cx0, cy] = PLACE[k]; return (
          <button key={k} type="button" onClick={() => go(k)} aria-current={k === i ? "step" : undefined} className="contents">
            <span aria-hidden className="absolute -ml-[22px] -mt-[22px] h-11 w-11" style={{ left: `${x / 11.8}%`, top: y }}><span className={cx(ring(k), "h-full w-full")} /></span>
            <span className={cx("absolute w-[200px]", card(k))} style={{ left: `min(${cx0 / 11.8}%, calc(100% - 200px))`, top: cy }}>{text(s, k)}</span>
          </button>); })}
      </div>

      <ol className="mt-6 lg:hidden">
        {stops.map((s, k) => <li key={k} className="relative pb-3 pl-[58px]">
          {k < 4 && <span aria-hidden className={cx("absolute -bottom-3 left-4 top-6 w-[5px] transition-colors duration-500", k < i ? "bg-signal" : "bg-white/25")} />}
          <button type="button" onClick={() => go(k)} aria-current={k === i ? "step" : undefined} className="block w-full"><span aria-hidden className={cx("absolute left-0 top-3 h-[37px] w-[37px]", ring(k))} /><span className={cx("block", card(k))}>{text(s, k)}</span></button></li>)}
      </ol>
      <p className="mt-2 text-sm text-white/70">Exemple simulé, noms fictifs.</p>
    </div>
  );
}
