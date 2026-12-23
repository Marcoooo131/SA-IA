"use client";
// « Votre journée sur un fil » : le vrai écran d'accueil de l'espace pro, rejoué heure par heure.
// On choisit son métier ; la journée avance toute seule quand elle est visible, jusqu'à ce que le visiteur prenne le curseur.
import { BellRing, CalendarCheck, CalendarX, MessageSquare, PhoneMissed, Star, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { DayThread, type Stop } from "@/components/dashboard/DayThread";
import { calm } from "@/lib/motion";
import { buttonClass, cx } from "@/components/ui";
import { DAYS, type DayEvent } from "@/content/journees";
import { SECTORS } from "@/content/secteurs";

const at = (min: number) => new Date(Date.UTC(2027, 0, 12, 0, min)).toISOString();
const LOOK: Record<DayEvent["kind"], [LucideIcon, string]> = {
  missed: [PhoneMissed, "bg-signal-soft text-signal-strong"], booked: [CalendarCheck, "bg-success-soft text-success"], review: [Star, "bg-signal-soft text-signal-strong"],
  cancelled: [CalendarX, "bg-danger-soft text-danger"], message: [MessageSquare, "bg-info-soft text-info"], reminder: [BellRing, "bg-info-soft text-info"],
};
const START = 495, END = 1150;
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(Math.floor(m) % 60).padStart(2, "0")}`;

export function DayPreview() {
  const box = useRef<HTMLDivElement>(null), touched = useRef(false);
  const [id, setId] = useState("coiffure");
  const day = DAYS.find((d) => d.id === id)!, sector = SECTORS.find((s) => s.id === id)!;
  const [now, setNow] = useState(630);
  const [auto, setAuto] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || calm()) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { if (!touched.current) { setNow(START); setAuto(true); } io.disconnect(); } }, { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => setNow((n) => { if (n + 5 >= END) { setAuto(false); return END; } return n + 5; }), 110);
    return () => clearInterval(t);
  }, [auto]);
  const booked = day.stops.filter((s) => s[3] <= now), next = booked.find((s) => s[0] > now), left = booked.filter((s) => s[0] > now).length;
  const stops: Stop[] = booked.map(([m, name, what]) => ({ id: `${m}`, at: at(m), name, what, done: m + 30 < now }));
  const news = day.events.filter((e) => e.at <= now).reverse().slice(0, 4);
  const pick = (x: string) => { touched.current = true; setId(x); if (calm()) setNow(END); else { setNow(START); setAuto(true); } };
  return (
    <div ref={box} className="space-y-5">
    <div role="group" aria-label="Choisissez un métier" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">{DAYS.map((d) => <button key={d.id} type="button" aria-pressed={d.id === id} onClick={() => pick(d.id)}
      className={cx("press min-h-11 shrink-0 rounded-full border px-4 font-medium transition-colors", d.id === id ? "border-ink bg-ink text-white" : "border-line-strong bg-surface text-ink hover:border-ink/40")}>{d.label}</button>)}
      <Link href="/secteurs" className="link-grow flex min-h-11 shrink-0 items-center gap-1 px-2 font-medium text-ink">Tous les métiers</Link></div>
    <div className="grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]">
      <div className="night-panel overflow-hidden rounded-frame shadow-float">
        <div className="px-5 pt-6 md:px-8 md:pt-8"><p className="font-display text-3xl font-semibold md:text-4xl">{day.hello}</p>
          <p className="mt-2 min-h-12 text-white/75 md:min-h-7">{next ? `Encore ${left} rendez-vous, le prochain à ${hm(next[0])} avec ${next[1]}.` : `Journée terminée : ${booked.length} rendez-vous. ${day.gained}`}</p></div>
        <div className="px-1 md:px-4"><DayThread key={id} stops={stops} tz="UTC" now={Date.parse(at(now))} label="Journée d'exemple" /></div>
        <label className="mt-3 flex items-center gap-4 border-t border-white/10 bg-white/[0.04] px-5 py-3 md:px-8"><span className="tabular w-16 text-2xl font-semibold">{hm(now)}</span><span className="sr-only">Heure de la journée</span>
          <input type="range" min={START} max={END} step={5} value={now} onPointerDown={() => setAuto(false)} onKeyDown={() => setAuto(false)} onChange={(e) => { touched.current = true; setAuto(false); setNow(Number(e.target.value)); }} className="range flex-1" style={{ "--v": `${((now - START) / (END - START)) * 100}%`, "--color-line": "rgb(255 255 255 / 0.18)" } as React.CSSProperties} /></label>
      </div>
      <div className="min-h-[356px] rounded-frame bg-surface p-5 shadow-card md:p-6">
        <p className="font-semibold">Activité</p>
        <ul className="mt-3 space-y-1">{news.map(({ at: m, kind, title, text }) => { const [Icon, look] = LOOK[kind]; return (
          <li key={`${id}${m}`} className="slab-in flex items-start gap-3 py-2.5"><span className={cx("grid h-10 w-10 shrink-0 place-items-center rounded-full", look)}><Icon aria-hidden className="h-[18px] w-[18px]" /></span><span className="min-w-0 flex-1"><span className="flex justify-between gap-2"><span className="font-medium">{title}</span><span className="tabular text-xs text-ink-subtle">{hm(m)}</span></span><span className="text-sm text-ink-muted">{text}</span></span></li>); })}
          {news.length === 0 && <li className="py-2 text-sm text-ink-muted">La journée commence.</li>}</ul>
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-frame bg-surface p-5 shadow-card md:p-6">
      <div className="min-w-0 max-w-2xl"><p className="font-semibold text-ink">Avant chaque rendez-vous, Veanio demande</p><p className="mt-1 text-ink-muted">{sector.questions.filter((q) => q.includes("?")).slice(0, 3).map((q) => q.replace(/ \((?:avec|en cas).*?\)/, "").replace(" ?", "\u00a0?")).join(" ")}</p></div>
      <div className="flex flex-wrap gap-3 max-sm:w-full"><Link href={`/demo?metier=${id}`} className={buttonClass("primary", "lg", "max-sm:w-full")}>Jouer cette journée</Link><Link href={`/inscription?metier=${sector.metier}`} className={buttonClass("secondary", "lg", "max-sm:w-full")}>Partir de ce modèle</Link></div></div>
    <p className="text-xs text-ink-subtle">Journée simulée, avec des noms fictifs. Faites glisser l&apos;heure.</p>
    </div>
  );
}
