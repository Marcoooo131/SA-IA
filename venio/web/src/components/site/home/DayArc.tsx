"use client";
// La journée : on fait glisser l'heure, le point orange suit la courbe du logo jusqu'à l'anneau, les rendez-vous
// se posent, et la page passe à la nuit le soir. Mêmes journées d'exemple que la démonstration (content/journees).
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useWidth } from "@/components/crm/BarChart";
import { useGlide } from "@/components/motion";
import { cx } from "@/components/ui";
import { DAYS } from "@/content/journees";
import { SECTORS } from "@/content/secteurs";
import { calm } from "@/lib/motion";
import { Cta, LineButton } from "../Cta";

const START = 480, END = 1200;
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(Math.floor(m) % 60).padStart(2, "0")}`;
type P = [number, number];
const bez = (p: P[], t: number): P => { const u = 1 - t, f = (a: 0 | 1) => u ** 3 * p[0][a] + 3 * u * u * t * p[1][a] + 3 * u * t * t * p[2][a] + t ** 3 * p[3][a]; return [f(0), f(1)]; };

export function DayArc() {
  const root = useRef<HTMLElement>(null), touched = useRef(false), at0 = useRef(START), raf = useRef(0);
  const [box, W] = useWidth<HTMLDivElement>(1100);
  const [id, setId] = useState("coiffure");
  const [now, setNow] = useState(660);
  const [playing, setPlaying] = useState(false);
  const { box: chips, style } = useGlide<HTMLDivElement>(id);
  const day = DAYS.find((d) => d.id === id)!, sector = SECTORS.find((s) => s.id === id)!;

  const stop = () => { cancelAnimationFrame(raf.current); setPlaying(false); };
  const play = (from: number) => {
    cancelAnimationFrame(raf.current);
    if (calm()) { setNow(END); return; }
    let last = 0, at = from;
    setPlaying(true); setNow(at);
    const tick = (t: number) => { at = Math.min(END, at + (last ? Math.min(t - last, 60) : 0) * 0.045); last = t; at0.current = at; setNow(at); if (at < END) raf.current = requestAnimationFrame(tick); else setPlaying(false); };
    raf.current = requestAnimationFrame(tick);
  };
  useEffect(() => {
    const el = box.current;
    if (!el || calm()) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !touched.current && at0.current < END) play(at0.current); if (!e.isIntersecting) stop(); }, { threshold: 0.25 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const night = now >= 1080, k = Math.min(1, Math.max(0, (now - START) / (END - START))), full = now >= END - 5;
  const small = W < 760, H = small ? 190 : 330, r = small ? 32 : 66, s = small ? 8 : 12, dot = small ? 16 : 29;
  const pts: P[] = [[dot + 4, H - dot - 8], [W * 0.44, H - dot - 8], [W * 0.36, r + s], [W - 2 * r - s, r + s]];
  const [dx, dy] = full ? [W - r - s / 2, r + s] : bez(pts, k);
  // Longueur parcourue : le trait plein doit s'arrêter exactement sous le point.
  let len = 0, part = 0, prev = pts[0];
  for (let n = 1; n <= 48; n++) { const c = bez(pts, n / 48), d = Math.hypot(c[0] - prev[0], c[1] - prev[1]); len += d; if (n / 48 <= k) part += d; else if ((n - 1) / 48 < k) part += d * (k * 48 - n + 1); prev = c; }
  const path = `M${pts[0]}C${pts[1]} ${pts[2]} ${pts[3]}`;
  const booked = day.stops.filter((x) => x[3] <= now), news = day.events.filter((e) => e.at <= now).at(-1);
  const [title, text] = full ? ["Journée bouclée.", `${booked.length} rendez-vous. ${day.gained}`] : news ? [`${hm(news.at)}, ${news.title.charAt(0).toLowerCase()}${news.title.slice(1)}`, news.text] : [`${day.hello}.`, `${booked.length} rendez-vous vous attendent.`];
  const ink = night ? "#fff" : "#14213d";
  const pick = (x: string) => { touched.current = true; setId(x); play(START); };

  return (
    <section ref={root} className={cx("overflow-hidden transition-colors duration-700", night ? "bg-[#040814] text-white" : "bg-paper text-ink")}>
      <div className="mx-auto max-w-6xl px-5 py-16 md:py-24">
        <h2 className="max-w-3xl text-balance font-display text-4xl font-semibold leading-tight md:text-5xl">Votre journée, sans rien laisser passer.</h2>
        <p className={cx("mt-4 max-w-2xl text-lg transition-colors", night ? "text-white/80" : "text-ink-muted")}>Choisissez votre métier et faites glisser l&apos;heure.</p>
        <div ref={chips} role="group" aria-label="Choisissez un métier" className="relative -mx-5 mt-8 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0"><span aria-hidden className={cx("glide absolute rounded-full", night ? "bg-white" : "bg-ink")} style={style} />{DAYS.map((d) => <button key={d.id} type="button" aria-pressed={d.id === id} data-on={d.id === id || undefined} onClick={() => pick(d.id)}
          className={cx("press relative min-h-11 shrink-0 rounded-full border px-4 font-medium", d.id === id ? (night ? "border-transparent text-ink" : "border-transparent text-white") : night ? "border-white/35 text-white" : "border-line-strong text-ink hover:border-ink/50")}>{d.label}</button>)}</div>

        <div ref={box} className="relative mt-8">
          <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden fill="none" strokeWidth={s} strokeLinecap="round" className="block overflow-visible">
            <path d={path} stroke={night ? "#2a3b63" : "#e3dfd6"} className="transition-colors duration-700" /><path d={path} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - part / len} stroke={ink} />
            <circle cx={W - r - s / 2} cy={r + s} r={r - s / 2} stroke={ink} />
            <circle r={dot} fill="var(--color-signal)" style={{ transform: `translate(${dx}px, ${dy}px)` }} />
          </svg>
          <div className={small ? "mt-5 min-h-[190px]" : "absolute bottom-0 right-0 h-[188px] w-[42%] pl-6"}>
            <p className="tabular font-display text-6xl font-semibold leading-none tracking-tight md:text-[5.5rem]">{hm(Math.floor(now / 5) * 5)}</p>
            <div key={title} className="fade-in"><p className="mt-3 text-xl font-semibold leading-snug">{title}</p><p className={cx("mt-1", night ? "text-white/80" : "text-ink-muted")}>{text}</p></div>
          </div>
        </div>

        <label className="mt-6 block"><span className="flex justify-between font-medium"><span>8 h</span><span className="sr-only">Heure de la journée</span><span>20 h</span></span>
          <input type="range" min={START} max={END} step={5} value={Math.floor(now / 5) * 5} aria-valuetext={hm(now)} onPointerDown={() => { touched.current = true; stop(); }} onKeyDown={stop} onChange={(e) => { touched.current = true; stop(); setNow(Number(e.target.value)); }}
            className="range w-full" style={{ "--v": `${k * 100}%`, "--color-line": night ? "rgb(255 255 255 / .22)" : "#ddd8cd" } as React.CSSProperties} /></label>
        <ol aria-label="Rendez-vous de la journée" className={small ? "mt-2 grid grid-cols-2 gap-2" : "relative mt-2 h-[68px]"}>{day.stops.map(([at, name, what, from], j) => {
          const on = from <= now, cur = now >= at && now < at + 60, next = day.stops[j + 1]?.[0] ?? END, w = Math.min(120, next - at);
          return <li key={`${id}${at}`} aria-hidden={!on} className={cx("rounded-control border border-dashed", night ? "border-white/40" : "border-line-strong", !small && "absolute top-0 h-[62px]")}
            style={small ? undefined : { left: `${((at - START) / (END - START)) * 100}%`, width: `calc(${(w / (END - START)) * 100}% - 6px)` }}><div className={cx("-m-px h-[calc(100%+2px)] overflow-hidden rounded-control px-3 py-2 text-[15px] leading-snug transition-[opacity,transform,background-color,color] duration-500 ease-out-soft", on ? "opacity-100" : "-translate-y-5 opacity-0", cur ? "bg-signal text-ink" : from ? (night ? "bg-[#1b3263] text-white ring-1 ring-inset ring-signal" : "bg-signal-soft text-ink ring-1 ring-inset ring-signal") : night ? "bg-[#22335a] text-white" : "bg-surface text-ink ring-1 ring-inset ring-line-strong")}><span className="block truncate font-semibold">{small && <span className="tabular mr-1.5">{hm(at)}</span>}{name}</span><span className="block truncate">{what}</span></div></li>; })}</ol>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Cta href={`/demo?metier=${id}`} tone={night ? "signal" : "ink"} className="max-sm:w-full">Jouer cette journée</Cta>
          <LineButton href={`/inscription?metier=${sector.metier}`} night={night} className="max-sm:w-full">Essai gratuit</LineButton>
          <button type="button" onClick={() => { touched.current = true; if (playing) stop(); else play(full ? START : now); }} className="press min-h-11 px-3 font-medium underline decoration-current/40 underline-offset-4">{playing ? "Pause" : full ? "Revoir la journée" : "Lire la journée"}</button>
        </div>
        <p className={cx("mt-6 max-w-3xl", night ? "text-white/80" : "text-ink-muted")}><span className={cx("font-semibold", night ? "text-white" : "text-ink")}>Avant chaque rendez-vous, Veanio demande&nbsp;: </span>{sector.questions.filter((q) => q.includes("?")).slice(0, 3).map((q) => q.replace(/ \((?:avec|en cas|com|em caso).*?\)/, "").replace(" ?", "\u00a0?")).join(" ")}</p>
        <p className={cx("mt-3 text-sm", night ? "text-white/70" : "text-ink-subtle")}>Journée simulée, avec des noms fictifs. <Link href="/secteurs" className="underline underline-offset-2">Tous les métiers</Link></p>
      </div>
    </section>
  );
}
