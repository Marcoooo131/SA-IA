"use client";
// Le cerveau de Veanio sur le site : le même que dans l'espace pro, avec des exemples fictifs. On touche une phrase, il montre ce qu'il ferait.
import { AlarmClockCheck, CalendarDays, Check, Gift, Inbox, Package, PhoneMissed, Star, Users, UsersRound, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Node, Scene } from "@/components/ai/core/scene";
import { cx } from "@/components/ui";
import { DEMOS, NODES, NODE_LINKS } from "@/content/assistant";
import { calm } from "@/lib/motion";

const ICONS: LucideIcon[] = [CalendarDays, Users, Inbox, PhoneMissed, Star, Package, Gift, UsersRound];
const nb = (t: string) => t.replace(/ ([?!:€»])/g, "\u00a0$1").replace(/« /g, "«\u00a0").replace(/(\d) (?=h\b)/g, "$1\u00a0");

export function Brain() {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), scene = useRef<Scene | null>(null), timers = useRef<number[]>([]), touched = useRef(false);
  const [area, setArea] = useState({ w: 0, h: 0 }), [ready, setReady] = useState(false), [i, setI] = useState(0), [step, setStep] = useState<"think" | "wait" | "done">("wait");
  const r = Math.max(44, Math.min(area.w * 0.2, area.h * 0.23, 150)), demo = DEMOS[i];
  const spots = useMemo<Node[]>(() => NODES.map((_, k) => { const a = Math.PI / 2 - (k / NODES.length) * Math.PI * 2; return { x: Math.cos(a) * Math.min(area.w / 2 - 40, 330), y: Math.sin(a) * (area.h / 2 - 44), on: true }; }), [area]);

  // Le décor 3D n'est chargé qu'à l'arrivée du bloc à l'écran, une fois la page affichée.
  useEffect(() => {
    const el = box.current!, ro = new ResizeObserver(() => setArea({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el);
    let off = false;
    const eye = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; eye.disconnect(); import("@/components/ai/core/scene").then(({ build }) => { if (off || !canvas.current) return; try { scene.current = build(canvas.current, calm()); setReady(true); } catch { /* sans WebGL : le halo dessiné en CSS reste */ } }).catch(() => {}); });
    eye.observe(el);
    const list = timers.current;
    return () => { off = true; ro.disconnect(); eye.disconnect(); list.forEach(clearTimeout); scene.current?.stop(); scene.current = null; };
  }, []);
  useEffect(() => { if (ready && area.w) { scene.current?.size(area.w, area.h, r); scene.current?.nodes(spots); } }, [ready, area, r, spots]);
  useEffect(() => { scene.current?.state(step === "think" ? "think" : step === "done" ? "done" : demo.ok ? "wait" : "idle"); }, [step, demo, ready]);

  const play = useCallback((k: number) => {
    timers.current.splice(0).forEach(clearTimeout);
    setI(k); setStep("think");
    DEMOS[k].uses.forEach((n) => scene.current?.flow(n));
    timers.current.push(window.setTimeout(() => { setStep("wait"); DEMOS[k].uses.forEach((n) => scene.current?.flow(n, true)); }, calm() ? 0 : 900));
  }, []);
  // Tant que personne n'a rien touché, les exemples se suivent.
  useEffect(() => {
    if (!ready || calm()) return;
    const t = setInterval(() => { if (!touched.current && !document.hidden) setI((k) => { const n = (k + 1) % DEMOS.length; queueMicrotask(() => play(n)); return k; }); }, 6500);
    return () => clearInterval(t);
  }, [ready, play]);
  const pick = (k: number) => { touched.current = true; play(k); };

  return (
    <div className="grid items-center gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <div ref={box} className="relative h-[380px] md:h-[520px]" onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); if (e.pointerType === "mouse") scene.current?.look(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2); }} onPointerLeave={() => scene.current?.look(0, 0)}>
        {!ready && <span aria-hidden className="absolute left-1/2 top-1/2 h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,#ffd9a8_0,#f28c28_7%,rgb(47_107_255/.45)_34%,transparent_70%)]" />}
        <canvas ref={canvas} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />
        <ul aria-label="Ce que Veanio relie">{area.w > 0 && spots.map((s, k) => { const I = ICONS[k], on = demo.uses.includes(k); return (
          <li key={NODES[k]} className="absolute w-20 -translate-x-1/2 -translate-y-[22px]" style={{ left: area.w / 2 + s.x, top: area.h / 2 - s.y }}><Link href={NODE_LINKS[k]} prefetch={false} data-zoom="" data-zoom-lueur="#1c4a86" className="group flex flex-col items-center gap-1 rounded-2xl">
            <span className={cx("grid h-11 w-11 place-items-center rounded-full border transition-[color,background-color,border-color,scale] duration-300 group-hover:scale-110", on ? "border-signal bg-signal text-ink" : "border-[#55d6ff]/50 bg-[#0c2350]/85 text-[#c9f1ff]")}><I aria-hidden className="h-5 w-5" /></span>
            <span className="text-center text-xs font-medium [text-shadow:0_0_6px_#040814,0_0_3px_#040814]">{NODES[k]}</span></Link></li>); })}</ul>
      </div>
      <div className="min-w-0">
        <p className="mb-3 text-sm text-white/70">Touchez une phrase. Exemples fictifs.</p>
        <div role="group" aria-label="Exemples de demandes" className="flex flex-wrap gap-2">{DEMOS.map((d, k) => <button key={d.ask} type="button" aria-pressed={k === i} onClick={() => pick(k)} className={cx("press min-h-11 rounded-[22px] border px-4 py-2 text-left text-[0.95rem] font-medium leading-snug", k === i ? "border-white bg-white text-ink" : "border-white/25 text-white hover:border-white/60")}>{d.auto ? nb(d.ask) : <>«&nbsp;{nb(d.ask)}&nbsp;»</>}</button>)}</div>
        <div aria-live={touched.current ? "polite" : "off"} className="mt-5 min-h-[310px]">
          {step === "think" ? <p className="flex items-center gap-2 text-white/75"><AlarmClockCheck aria-hidden className="h-4 w-4 text-signal" />Je regarde…</p> : (
            <div key={i} className="fade-in">
              <p className="text-pretty text-xl font-semibold leading-snug tracking-[-0.02em] md:text-2xl">{nb(demo.say)}</p>
              <div className="mt-4 rounded-frame bg-paper p-5 text-ink shadow-float">
                <p className="text-sm font-semibold text-signal-strong">{demo.kind}</p>
                <p className="mt-1 text-xl font-semibold tracking-[-0.02em]">{nb(demo.title)}</p>
                {demo.lines.length > 0 && <dl className="mt-3 divide-y divide-line border-y border-line">{demo.lines.map(([a, b]) => <div key={a} className="flex gap-4 py-2"><dt className="tabular w-20 shrink-0 font-semibold">{a}</dt><dd className="min-w-0 text-ink-muted">{nb(b)}</dd></div>)}</dl>}
                {demo.ok && (step === "done" ? <p role="status" className="mt-4 flex min-h-11 items-center gap-2 font-semibold text-success"><Check aria-hidden className="h-5 w-5" />{demo.done}</p>
                  : <button type="button" onClick={() => { touched.current = true; setStep("done"); demo.uses.forEach((n) => scene.current?.flow(n)); }} className="press mt-4 min-h-11 rounded-full bg-signal px-5 font-semibold text-ink">{demo.ok}</button>)}
              </div>
            </div>)}
        </div>
      </div>
    </div>
  );
}
