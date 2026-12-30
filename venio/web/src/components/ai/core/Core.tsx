"use client";
// Le cœur de l'assistant : la sphère, et autour les modules de l'espace. Chaque module dit son état réel et ouvre sa page.
import { ArrowRight, Bot, Brain, CalendarDays, Inbox, Laptop, ListChecks, Mic, Phone, Plug, Repeat, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cx } from "@/components/ui";
import { api } from "@/lib/api";
import { calm } from "@/lib/motion";
import { useVeanio } from "@/lib/veanio";
import { isOpen, type Talk, type Turn } from "../conversation";
import { Orb, type Mood } from "../Orb";
import type { Node, Scene, State } from "./scene";

export type Module = { key: string; label: string; on: boolean; detail: string; count: number; href: string };
const ICONS: Record<string, LucideIcon> = { agenda: CalendarDays, clients: Users, messages: Inbox, telephone: Phone, memoire: Brain, missions: ListChecks, automatisations: Repeat, connexions: Plug, ordinateur: Laptop, ia: Bot };
const SAY: Record<State, string> = { idle: "En veille", listen: "Je vous écoute", think: "Je réfléchis", act: "Je m'en occupe", wait: "J'attends votre accord", done: "C'est fait", trouble: "Je n'ai pas pu" };
const PLAIN: Record<State, Mood> = { idle: "idle", listen: "listen", think: "think", act: "act", wait: "idle", done: "done", trouble: "trouble" };

export function useModules() {
  const [list, setList] = useState<Module[] | null>(null);
  const load = useCallback(() => api<Module[]>("/connect/modules").then(setList).catch(() => setList((l) => l ?? [])), []);
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, 60_000); return () => clearInterval(t); }, [load]);
  useVeanio(load);
  return { list, load };
}

/** Les modules dont une réponse s'est vraiment servie, d'après les pages vers lesquelles elle renvoie et le modèle qui a répondu. */
const PATHS: [string, string][] = [["/app/agenda", "agenda"], ["/app/clients", "clients"], ["/app/messages", "messages"], ["/app/appels", "telephone"], ["/app/assistant?vue=missions", "missions"], ["/app/assistant?vue=automatisations", "automatisations"], ["/app/assistant?vue=connexions", "connexions"]];
export function usedBy(t: Turn): string[] {
  const seen = new Set<string>();
  for (const href of [...(t.rows ?? []).map((r) => r.href), ...(t.actions ?? []).map((a) => a.href), t.go]) for (const [p, k] of PATHS) if (href?.startsWith(p)) seen.add(k);
  if (t.actions?.some((a) => a.path?.startsWith("missions/"))) seen.add("missions");
  if (t.actions?.some((a) => /^(Ouvrir «|Créer «.*sur «)/.test(a.summary))) seen.add("ordinateur");
  if (t.actions?.some((a) => /^(SMS|E-mail) à/.test(a.summary))) seen.add("clients");
  if (t.model?.name) seen.add(t.model.place?.startsWith("votre ordinateur") ? "ordinateur" : "ia");
  return [...seen];
}

/** L'état affiché vient de la conversation : une question en cours, une carte en attente, une action confirmée ou refusée par le serveur. */
function useMood(talk: Talk): State {
  const last = talk.turns[talk.turns.length - 1], acts = last?.actions ?? [], done = acts.filter((a) => a.state === "done").length;
  const [flash, setFlash] = useState(false), was = useRef(done);
  useEffect(() => { if (done > was.current) { setFlash(true); const t = setTimeout(() => setFlash(false), 2200); was.current = done; return () => clearTimeout(t); } was.current = done; }, [done]);
  if (acts.some((a) => a.state === "busy")) return "act";
  if (talk.busy) return "think";
  if (flash) return "done";
  if (last?.error || acts.some((a) => a.state === "failed")) return "trouble";
  return acts.some(isOpen) ? "wait" : "idle";
}

/** Une demande que Veanio comprend vraiment, pour les modules où elle a un sens. */
const TRY: Record<string, string> = { agenda: "Mes créneaux libres", clients: "Qui n'est pas revenu ?", messages: "Qui attend une réponse ?", automatisations: "Quand un client annule, préviens-moi", connexions: "Qu'est-ce qui est relié ?" };

export function Core({ talk, modules, ideas, onTalk, alone = false, className }: { talk: Talk; modules: Module[] | null; ideas: number; onTalk: () => void; alone?: boolean; className?: string }) {   // `alone` : la sphère sans ses modules, quand la place manque
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), scene = useRef<Scene | null>(null), slot = useRef<HTMLSpanElement>(null);
  const [flat, setFlat] = useState(false), [ready, setReady] = useState(false), [area, setArea] = useState({ w: 0, h: 0 }), [pick, setPick] = useState<string | null>(null);
  const big = typeof window !== "undefined" && parseFloat(getComputedStyle(document.documentElement).fontSize) >= 20 && area.w < 600;   // grands caractères : les noms se toucheraient
  const list = useMemo(() => (alone || big ? [] : modules ?? []), [modules, alone, big]), state = useMood(talk);

  // Les modules sur une ellipse, le premier en haut. Sur téléphone, elle est plus haute que large.
  const r = Math.max(40, Math.min(area.w * 0.19, area.h * 0.21, 150));
  const spots = useMemo<Node[]>(() => list.map((m, i) => { const a = Math.PI / 2 - (i / list.length) * Math.PI * 2; return { x: Math.cos(a) * Math.min(area.w / 2 - 44, 430), y: Math.sin(a) * Math.min(area.h / 2 - 48, 330), on: m.on }; }), [list, area]);

  useEffect(() => {
    const el = box.current!, ro = new ResizeObserver(() => setArea({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); setArea({ w: el.clientWidth, h: el.clientHeight });
    let off = false;
    import("./scene").then(({ build }) => { if (off || !canvas.current) return; try { scene.current = build(canvas.current, calm()); setReady(true); } catch { setFlat(true); } }).catch(() => setFlat(true));   // pas de WebGL : l'orbe dessinée prend la place
    return () => { off = true; ro.disconnect(); scene.current?.stop(); scene.current = null; };
  }, []);
  useEffect(() => { if (ready && area.w) { scene.current?.size(area.w, area.h, r); scene.current?.nodes(spots); } }, [ready, area, r, spots]);
  useEffect(() => { scene.current?.state(state); }, [state, ready]);

  // Un flux part vers les modules réellement consultés, puis en revient avec la réponse.
  const n = talk.turns.length, last = talk.turns[n - 1];
  useEffect(() => {
    if (!last || last.role !== "assistant" || last.error) return;
    const hits = usedBy(last).map((k) => list.findIndex((m) => m.key === k)).filter((i) => i >= 0);
    hits.forEach((i) => scene.current?.flow(i));
    const t = setTimeout(() => hits.forEach((i) => scene.current?.flow(i, true)), 950);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);

  const shown = list.find((m) => m.key === pick), Icon = shown ? ICONS[shown.key] : null;
  return (
    <section aria-label="Cerveau de Veanio" className={cx("relative flex flex-col text-white", className)}>
      <div ref={box} className="relative min-h-0 flex-1" onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); if (e.pointerType === "mouse") scene.current?.look(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2); }} onPointerLeave={() => scene.current?.look(0, 0)}>
        {flat ? <Orb mood={PLAIN[state]} slot={slot} threads={false} turns={20} /> : <canvas ref={canvas} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />}
        <span ref={slot} aria-hidden className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ width: r * 2.6, height: r * 2.6 }} />
        <button type="button" onClick={onTalk} aria-label="Parler à Veanio" className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ width: r * 2, height: r * 2 }} />
        <ul>{spots.map((s, i) => { const m = list[i], I = ICONS[m.key] ?? Plug, on = pick === m.key; return (
          <li key={m.key} className="absolute" style={{ left: area.w / 2 + s.x, top: area.h / 2 - s.y }}>
            <button type="button" onClick={() => setPick(on ? null : m.key)} aria-pressed={on} aria-label={`${m.label} : ${m.detail}`} className="press absolute flex w-20 -translate-x-1/2 -translate-y-[22px] flex-col items-center gap-1">
              <span className={cx("relative grid h-11 w-11 place-items-center rounded-full border backdrop-blur-sm transition-colors", on ? "border-white bg-white text-ink" : m.on ? "border-[#55d6ff]/60 bg-[#0c2350]/80 text-[#c9f1ff]" : "border-dashed border-white/30 bg-[#070d1f]/80 text-white/60")}><I aria-hidden className="h-5 w-5" />
                {m.count > 0 && <span aria-hidden className="tabular absolute -right-1.5 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-signal px-1 text-[11px] font-bold text-ink">{m.count > 99 ? "99+" : m.count}</span>}</span>
              <span className={cx("text-center text-[11px] font-medium leading-tight [text-shadow:0_0_6px_#040814,0_0_3px_#040814] md:text-xs", m.on || on ? "text-white" : "text-white/65")}>{m.label}</span>
            </button>
          </li>); })}</ul>
      </div>
      <div className="relative mx-auto flex min-h-[70px] w-full max-w-xl items-center gap-3 rounded-frame border border-white/12 bg-[#0b1430]/80 px-4 py-3">
        {shown && Icon ? (
          <><Icon aria-hidden className={cx("h-5 w-5 shrink-0", shown.on ? "text-[#55d6ff]" : "text-white/60")} /><p className="min-w-0 flex-1"><span className="block font-semibold leading-tight">{shown.label}</span><span className="block text-sm leading-snug text-white/75">{shown.detail}</span>
              {shown.on && TRY[shown.key] && <button type="button" disabled={talk.busy} onClick={() => { setPick(null); talk.ask(TRY[shown.key]); }} className="press mt-1 text-left text-sm font-medium text-signal underline decoration-signal/40 underline-offset-4">«&nbsp;{TRY[shown.key].replace(" ?", "\u00a0?")}&nbsp;»</button>}</p>
            <Link href={shown.href} onClick={() => setPick(null)} className="press inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-white/30 px-4 text-sm font-medium">Ouvrir<ArrowRight aria-hidden className="h-4 w-4" /></Link></>
        ) : (
          <><p role="status" className="min-w-0 flex-1"><span className="block font-semibold leading-tight">{state === "idle" && ideas ? `J'ai ${ideas > 1 ? `${ideas} propositions` : "une proposition"} pour vous` : SAY[state]}</span><span className="block text-sm leading-snug text-white/75">Dites-moi ce qu&apos;il vous faut, avec vos mots.</span></p>
            <button type="button" onClick={onTalk} className="press inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-signal px-5 text-sm font-semibold text-ink"><Mic aria-hidden className="h-4 w-4" />Parler</button></>
        )}
      </div>
    </section>
  );
}
