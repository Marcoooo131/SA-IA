"use client";
// Courbe à une seule série, avec repère et valeur au survol ou au toucher. Même bleu que les histogrammes.
import { useRef, useState } from "react";
import { useWidth } from "@/components/crm/BarChart";
import { dayShort } from "@/lib/pilot";

export function LineChart({ title, points }: { title: string; points: { day: string; value: number }[] }) {
  const [at, setAt] = useState<number | null>(null);
  const box = useRef<SVGSVGElement>(null);
  const [fig, W] = useWidth<HTMLElement>();
  if (points.length < 2) return <figure ref={fig} className="m-0"><figcaption className="text-sm font-medium">{title}</figcaption><p className="mt-2 text-sm text-ink-muted">La courbe apparaît à partir de deux relevés.</p></figure>;
  const H = 180, L = 48, R = 12, T = 10, B = 22;
  const t0 = Date.parse(points[0].day), t1 = Date.parse(points[points.length - 1].day);
  const lo = Math.min(...points.map((p) => p.value)), hi = Math.max(...points.map((p) => p.value));
  const pad = Math.max(1, (hi - lo) * 0.15), min = Math.max(0, Math.floor(lo - pad)), max = Math.ceil(hi + pad);
  const x = (d: string) => L + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * (W - L - R), y = (v: number) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(p.day).toFixed(1)},${y(p.value).toFixed(1)}`).join("");
  const move = (clientX: number) => {
    const r = box.current!.getBoundingClientRect(), px = ((clientX - r.left) / r.width) * W;
    setAt(points.reduce((b, p, i) => (Math.abs(x(p.day) - px) < Math.abs(x(points[b].day) - px) ? i : b), 0));
  };
  const cur = at === null ? null : points[at], last = points[points.length - 1];
  const ticks = [...new Set([min, Math.round((min + max) / 2), max])];
  return (
    <figure ref={fig} className="m-0">
      <figcaption className="mb-2 flex items-baseline justify-between gap-3 text-sm font-medium"><span>{title}</span><span className="tabular text-ink-muted">{cur ? `${dayShort(cur.day)} : ${cur.value.toLocaleString("fr-FR")}` : last.value.toLocaleString("fr-FR")}</span></figcaption>
      <svg ref={box} viewBox={`0 0 ${W} ${H}`} height={H} className="w-full touch-pan-y" role="img" aria-label={`${title} : de ${points[0].value} à ${last.value}`} onPointerMove={(e) => move(e.clientX)} onPointerDown={(e) => move(e.clientX)} onPointerLeave={() => setAt(null)}>
        {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--color-line)" /><text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--color-ink-subtle)">{t.toLocaleString("fr-FR")}</text></g>)}
        <text x={L} y={H - 5} fontSize={11} fill="var(--color-ink-subtle)">{dayShort(points[0].day)}</text><text x={W - R} y={H - 5} textAnchor="end" fontSize={11} fill="var(--color-ink-subtle)">{dayShort(last.day)}</text>
        <path d={path} fill="none" stroke="#3a6fb5" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" pathLength={1} className="trace" />
        {cur && <line x1={x(cur.day)} x2={x(cur.day)} y1={T} y2={H - B} stroke="var(--color-line-strong)" />}
        <circle cx={x((cur ?? last).day)} cy={y((cur ?? last).value)} r={5} fill="#3a6fb5" stroke="var(--color-surface)" strokeWidth={2} />
      </svg>
    </figure>
  );
}
