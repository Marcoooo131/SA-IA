"use client";
// « Votre journée sur un fil » : le vrai écran d'accueil de l'espace pro, rejoué heure par heure.
// Il avance tout seul quand il est visible, jusqu'à ce que le visiteur prenne le curseur.
import { CalendarCheck, CalendarX, MessageSquare, PhoneMissed, Star, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DayThread, type Stop } from "@/components/dashboard/DayThread";
import { calm } from "@/lib/motion";
import { cx } from "@/components/ui";

const at = (min: number) => new Date(Date.UTC(2027, 0, 12, 0, min)).toISOString();
const STOPS: [number, string, string, number][] = [[540, "Inès", "Coupe et brushing", 0], [660, "Hugo", "Coupe homme", 0], [750, "Manon", "Couleur", 610], [900, "Karim", "Coupe homme", 0], [1020, "Emma", "Balayage", 0], [1110, "Léa", "Coupe femme", 845]];
const EVENTS: [number, LucideIcon, string, string, string][] = [
  [598, PhoneMissed, "Appel manqué", "06 12 34 56 78, SMS envoyé", "bg-signal-soft text-signal-strong"], [610, CalendarCheck, "Nouveau rendez-vous", "Manon, Couleur à 12:30", "bg-success-soft text-success"],
  [735, Star, "Avis 5 sur 5", "Inès : « Réservé en deux minutes. »", "bg-signal-soft text-signal-strong"], [820, CalendarX, "Rendez-vous annulé", "18:30 se libère, la liste d'attente est prévenue", "bg-danger-soft text-danger"],
  [845, CalendarCheck, "Nouveau rendez-vous", "Léa prend la place, Coupe femme à 18:30", "bg-success-soft text-success"], [985, MessageSquare, "Message de Paul", "« Vous faites les cartes cadeaux ? »", "bg-info-soft text-info"]];
const START = 495, END = 1150;
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(Math.floor(m) % 60).padStart(2, "0")}`;

export function DayPreview() {
  const box = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(630);
  const [auto, setAuto] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || calm()) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNow(START); setAuto(true); io.disconnect(); } }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => setNow((n) => { if (n + 5 >= END) { setAuto(false); return END; } return n + 5; }), 110);
    return () => clearInterval(t);
  }, [auto]);
  const booked = STOPS.filter((s) => s[3] <= now), next = booked.find((s) => s[0] > now), left = booked.filter((s) => s[0] > now).length;
  const stops: Stop[] = booked.map(([m, name, what]) => ({ id: `${m}`, at: at(m), name, what, done: m + 30 < now }));
  const news = EVENTS.filter((e) => e[0] <= now).reverse().slice(0, 4);
  return (
    <div ref={box} className="grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]">
      <div className="night-panel overflow-hidden rounded-frame shadow-float">
        <div className="px-5 pt-6 md:px-8 md:pt-8"><p className="font-display text-3xl font-semibold md:text-4xl">Bonjour Camille</p>
          <p className="mt-2 min-h-12 text-white/75 md:min-h-7">{next ? `Encore ${left} rendez-vous, le prochain à ${hm(next[0])} avec ${next[1]}.` : `Journée terminée : ${booked.length} rendez-vous.`}</p></div>
        <div className="px-1 md:px-4"><DayThread stops={stops} tz="UTC" now={Date.parse(at(now))} label="Journée d'exemple" /></div>
        <label className="mt-3 flex items-center gap-4 border-t border-white/10 bg-white/[0.04] px-5 py-3 md:px-8"><span className="tabular w-16 text-2xl font-semibold">{hm(now)}</span><span className="sr-only">Heure de la journée</span>
          <input type="range" min={START} max={END} step={5} value={now} onPointerDown={() => setAuto(false)} onKeyDown={() => setAuto(false)} onChange={(e) => { setAuto(false); setNow(Number(e.target.value)); }} className="range flex-1" style={{ "--v": `${((now - START) / (END - START)) * 100}%`, "--color-line": "rgb(255 255 255 / 0.18)" } as React.CSSProperties} /></label>
      </div>
      <div className="min-h-[356px] rounded-frame bg-surface p-5 shadow-card md:p-6">
        <p className="font-semibold">Activité</p>
        <ul className="mt-3 space-y-1">{news.map(([m, Icon, title, text, look]) => (
          <li key={m} className="slab-in flex items-start gap-3 py-2.5"><span className={cx("grid h-10 w-10 shrink-0 place-items-center rounded-full", look)}><Icon aria-hidden className="h-[18px] w-[18px]" /></span><span className="min-w-0 flex-1"><span className="flex justify-between gap-2"><span className="font-medium">{title}</span><span className="tabular text-xs text-ink-subtle">{hm(m)}</span></span><span className="text-sm text-ink-muted">{text}</span></span></li>))}
          {news.length === 0 && <li className="py-2 text-sm text-ink-muted">La journée commence.</li>}</ul>
      </div>
      <p className="text-xs text-ink-subtle lg:col-span-2">Journée d&apos;exemple, avec des noms fictifs. Faites glisser l&apos;heure.</p>
    </div>
  );
}
