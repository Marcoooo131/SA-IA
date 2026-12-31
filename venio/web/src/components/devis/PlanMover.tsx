"use client";
// La vue de dessus, avec des meubles qui se déplacent au doigt, à la souris ou au clavier, comme dans l'Atelier. Le serveur redessine et contrôle après chaque déplacement.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cx } from "@/components/ui";
import type { Box, PlanDoc, PlanSpec, Thing } from "@/lib/devis";

const SNAP = 5; // cm : en deçà, le meuble se colle à son voisin ou au mur
const mm = (cm: number) => Math.round(cm * 10);
type Draft = { b: Box; a: number; recul: number; from: [number, number]; moved: boolean };

/** Le même plan avec un objet ailleurs. Ce qui est au-dessus ou derrière lui le suit ; ce qui était rangé à côté garde sa place. */
export function moved(p: PlanDoc, b: Box, a: number, recul: number): PlanSpec {
  const here = (o: Thing, x: Box, at: number): Thing => ({ ...o, mur: x.mur, depuis: "gauche", distance: at, repere: "", ...(["au_dessus", "sous", "derriere"].includes(x.depuis) ? { bas: x.z, ...(x.l ? { largeur: o.largeur ?? x.l } : {}) } : {}) });
  return { ...p.plan, objets: p.plan.objets.map((o, i) => {
    if (i === b.i) return { ...here(o, b, a), recul };
    const x = p.geo.objets.find((y) => y.i === i);
    return x && x.l > 0 && x.ref === b.i && (x.depuis === "apres" || x.depuis === "avant") ? here(o, x, x.a) : o;
  }) };
}

export function PlanMover({ plan, busy, onMove }: { plan: PlanDoc; busy: boolean; onMove: (next: PlanSpec) => void }) {
  const g = plan.geo, svg = useRef<SVGSVGElement>(null), [d, setD] = useState<Draft | null>(null);
  useEffect(() => { // un doigt posé sur un meuble le déplace ; ailleurs sur le plan, il fait défiler la page
    const el = svg.current, hold = (e: TouchEvent) => { if (e.cancelable && (e.target as Element).getAttribute("role") === "button") e.preventDefault(); };
    el?.addEventListener("touchstart", hold, { passive: false });
    return () => el?.removeEventListener("touchstart", hold);
  }, []);
  const top = plan.views[plan.views.length - 1];
  const size = (b: Box) => (b.mur === "gauche" || b.mur === "droite" ? g.wide ?? 0 : g.long);
  const place = (b: Box, a: number, recul: number): [number, number] => {
    const at = (a + b.l / 2) * g.k;
    if (b.mur === "sol") return [g.x0 + at - b.w / 2, g.y0 + (recul + b.p / 2) * g.k - b.h / 2];
    if (b.mur === "fond") return [g.x0 + at - b.w / 2, b.y];
    if (b.mur === "face") return [g.x0 + g.w - at - b.w / 2, b.y];
    return b.mur === "droite" ? [b.x, g.y0 + at - b.h / 2] : [b.x, g.y0 + g.h - at - b.h / 2];
  };
  const fit = (b: Box, a: number) => {
    const max = size(b) - b.l, near = g.objets.filter((o) => o.i !== b.i && o.mur === b.mur && o.l > 0 && o.bas === b.bas);
    const stops = b.l > 0 ? [0, max, ...(b.mur === "sol" ? [] : near.flatMap((o) => [o.a + o.l, o.a - b.l]))] : [];
    const stop = stops.filter((s) => s >= 0 && s <= max && Math.abs(s - a) <= SNAP).sort((x, y) => Math.abs(x - a) - Math.abs(y - a))[0];
    return stop ?? Math.min(max, Math.max(0, Math.round(a)));
  };
  const deep = (b: Box, r: number) => (b.mur === "sol" ? Math.max(0, Math.min((g.wide ?? 1000) - b.p, Math.round(r))) : b.recul);
  const point = (e: PointerEvent): [number, number] => { const m = svg.current!.getScreenCTM()!.inverse(); return [e.clientX * m.a + m.e, e.clientY * m.d + m.f]; };
  const start = (e: PointerEvent, b: Box) => { if (busy) return; e.preventDefault(); (e.currentTarget as Element).setPointerCapture(e.pointerId); setD({ b, a: b.a, recul: b.recul, from: point(e), moved: false }); };
  const drag = (e: PointerEvent) => {
    if (!d || busy) return;
    const [x, y] = point(e), dx = (x - d.from[0]) / g.k, dy = (y - d.from[1]) / g.k;
    if (!d.moved && Math.hypot(dx, dy) * g.k < 1.2) return; // un doigt qui tremble n'est pas un déplacement
    setD({ ...d, moved: true, a: fit(d.b, d.b.a + { fond: dx, sol: dx, face: -dx, droite: dy, gauche: -dy }[d.b.mur]), recul: deep(d.b, d.b.recul + dy) });
  };
  const commit = (x: Draft) => { if (Math.abs(x.a - x.b.a) > 0.05 || Math.abs(x.recul - x.b.recul) > 0.05) onMove(moved(plan, x.b, x.a, x.recul)); else setD(null); };
  const key = (e: KeyboardEvent, b: Box) => {
    const step = e.shiftKey ? 10 : 1, now = d?.b.i === b.i ? d : { b, a: b.a, recul: b.recul, from: [0, 0] as [number, number], moved: true };
    if (e.key === "Escape") return setD(null);
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (d) commit(d); return; }
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!way || busy) return;
    e.preventDefault();
    const along = { fond: way[0], sol: way[0], face: -way[0], droite: way[1], gauche: -way[1] }[b.mur] * step;
    setD({ ...now, a: Math.min(size(b) - b.l, Math.max(0, now.a + along)), recul: deep(b, now.recul + way[1] * step) });
  };
  const live = d && (d.moved || busy) ? d : null, spot = live && place(live.b, live.a, live.recul), rest = live ? size(live.b) - live.a - live.b.l : 0;
  return (
    <div>
      <div className={cx("relative overflow-hidden rounded-field bg-white", busy && "opacity-60")} aria-busy={busy}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={top.svg} alt="" className="block h-auto w-full select-none" draggable={false} />
        <svg ref={svg} viewBox={g.box.join(" ")} className="absolute inset-0 h-full w-full" aria-label="Vue de dessus, meubles déplaçables" role="group">
          {[...g.objets].sort((a, b) => Number(b.bas) - Number(a.bas) || b.w * b.h - a.w * a.h).map((b) => {
            const on = d?.b.i === b.i, pad = Math.max(0, (5 - Math.min(b.w, b.h)) / 2);
            return <rect key={b.i} x={b.x - pad} y={b.y - pad} width={b.w + 2 * pad} height={b.h + 2 * pad} rx={0.8} tabIndex={0} role="button" aria-label={`${b.nom}, repère ${b.code}, à ${mm(on && d ? d.a : b.a)} mm de la gauche`}
              onPointerDown={(e) => start(e, b)} onPointerMove={drag} onPointerUp={() => d && (d.moved ? commit(d) : setD(null))} onPointerCancel={() => setD(null)} onKeyDown={(e) => key(e, b)} style={{ touchAction: "none", cursor: "grab" }}
              className={cx("outline-none transition-[fill] focus-visible:stroke-[#b45309] focus-visible:[stroke-width:0.8]", on ? "fill-[#b45309]/15" : "fill-transparent hover:fill-[#b45309]/10")} />; })}
          {live && spot && <g pointerEvents="none">
            <rect x={spot[0]} y={spot[1]} width={live.b.w} height={live.b.h} rx={live.b.l ? 0 : live.b.w / 2} fill="#b45309" fillOpacity={0.25} stroke="#b45309" strokeWidth={0.8} />
          </g>}
        </svg>
      </div>
      <p aria-live="polite" className="mt-2 min-h-5 text-sm text-ink-muted">{busy ? "Je redessine le plan…" : live ? <><span className="font-medium text-ink">{live.b.nom}</span> : {mm(live.a)} mm à gauche, {mm(rest)} mm à droite{live.b.mur === "sol" && `, ${mm(live.recul)} mm du mur du fond`}</> : "Touchez un meuble ou une lettre, puis glissez. Il se colle à son voisin."}</p>
    </div>
  );
}
