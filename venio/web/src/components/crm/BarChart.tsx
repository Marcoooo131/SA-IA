"use client";
import { useEffect, useRef, useState } from "react";
import { cx } from "@/components/ui";

// Histogramme mensuel du back-office. Couleurs validées (contraste ≥ 3:1, séparation daltonisme) :
// bleu = série principale, orange = série de comparaison. Une seule échelle (jamais deux axes).
export const SERIES = ["#3a6fb5", "#e07a12"] as const;

/** Largeur réelle du graphique : les textes gardent leur taille sur téléphone. */
export function useWidth<T extends Element>(initial = 640) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => { const w = Math.round(el.getBoundingClientRect().width); if (w > 0) setWidth(w); };
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, width] as const;
}

type Series = { key: string; label: string };
type Props<R> = {
  rows: R[];
  series: Series[];
  label: (r: R) => string;
  value: (r: R, key: string) => number;
  format?: (n: number) => string;
  title: string;
  height?: number;
  unit?: string;    // première colonne du tableau
  floor?: number;   // plus petite échelle possible (1, ou moins pour des montants minuscules)
};

export function BarChart<R>({ rows, series, label, value, format = (n) => n.toLocaleString("fr-FR"), title, height = 160, unit = "Mois", floor = 1 }: Props<R>) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const [box, W] = useWidth<HTMLElement>();
  const max = Math.max(floor, ...rows.flatMap((r) => series.map((s) => value(r, s.key))));
  const nice = niceMax(max);
  const H = height, padL = 58, padB = 22, padT = 8;
  const plotW = W - padL - 4, plotH = H - padB - padT;
  const slot = plotW / Math.max(rows.length, 1);
  const gap = 2, every = Math.ceil(34 / slot);   // un mois sur deux ou trois quand la place manque
  const barW = Math.max(3, Math.min(28, (slot * 0.7 - gap * (series.length - 1)) / series.length));
  const y = (v: number) => padT + plotH - (v / nice) * plotH;
  const ticks = [0, nice / 2, nice];

  return (
    <figure ref={box} className="m-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <figcaption className="text-sm font-medium text-ink">{title}</figcaption>
        <div className="flex items-center gap-3 text-xs text-ink-muted">
          {series.length > 1 && series.map((s, i) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[i] }} />{s.label}
            </span>
          ))}
          <button type="button" onClick={() => setTable(!table)} className="underline underline-offset-2 hover:text-ink">
            {table ? "Graphique" : "Tableau"}
          </button>
        </div>
      </div>
      {table ? (
        <div className="max-h-64 overflow-auto rounded-control border border-line">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-surface text-ink-muted"><tr><th className="px-2 py-1.5">{unit}</th>{series.map((s) => <th key={s.key} className="px-2 py-1.5 text-right">{s.label}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((r, i) => <tr key={i}><td className="px-2 py-1">{label(r)}</td>{series.map((s) => <td key={s.key} className="tabular px-2 py-1 text-right">{format(value(r, s.key))}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} height={H} className="w-full" role="img" aria-label={title} onMouseLeave={() => setHover(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={W - 4} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeWidth={1} />
                <text x={padL - 6} y={y(t) + 3} textAnchor="end" fontSize={11} fill="var(--color-ink-subtle)">{format(t)}</text>
              </g>
            ))}
            {rows.map((r, i) => {
              const x0 = padL + i * slot + (slot - (barW * series.length + gap * (series.length - 1))) / 2;
              return (
                <g key={i} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${label(r)} : ${series.map((s) => `${s.label} ${format(value(r, s.key))}`).join(", ")}`}>
                  <rect x={padL + i * slot} y={padT} width={slot} height={plotH} fill={hover === i ? "var(--color-sunken)" : "transparent"} />
                  {series.map((s, k) => {
                    const v = value(r, s.key);
                    const h = Math.max(v > 0 ? 2 : 0, (v / nice) * plotH);
                    return <path key={s.key} d={roundedTop(x0 + k * (barW + gap), padT + plotH - h, barW, h)} fill={SERIES[k]} className="grow-y" style={{ animationDelay: `${i * 30}ms` }} />;
                  })}
                  {i % every === 0 && (
                    <text x={padL + i * slot + slot / 2} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--color-ink-subtle)">{label(r)}</text>
                  )}
                </g>
              );
            })}
            <line x1={padL} x2={W - 4} y1={padT + plotH} y2={padT + plotH} stroke="var(--color-line-strong)" strokeWidth={1} />
          </svg>
          {hover !== null && rows[hover] && (
            <div className={cx("pointer-events-none absolute top-0 z-10 rounded-control border border-line bg-surface px-2.5 py-1.5 text-xs shadow-float",
              hover > rows.length / 2 ? "-translate-x-full" : "")}
              style={{ left: `${((padL + hover * slot + slot / 2) / W) * 100}%` }}>
              <p className="font-medium text-ink">{label(rows[hover])}</p>
              {series.map((s, k) => (
                <p key={s.key} className="tabular flex items-center gap-1.5 text-ink-muted">
                  {series.length > 1 && <span aria-hidden className="h-2 w-2 rounded-sm" style={{ background: SERIES[k] }} />}
                  {series.length > 1 && `${s.label} : `}<span className="text-ink">{format(value(rows[hover], s.key))}</span>
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </figure>
  );
}

function roundedTop(x: number, y: number, w: number, h: number): string {
  if (h <= 0) return "";
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

function niceMax(v: number): number {
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

/** Barre de progression simple (quota SMS, comparaison avec la moyenne). */
export function Meter({ value, max, tone = "signal" }: { value: number; max: number; tone?: "signal" | "danger" | "success" }) {
  const pctv = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const color = { signal: "bg-[#3a6fb5]", danger: "bg-danger", success: "bg-success" }[tone];
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-sunken" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
      <div className={cx("h-full rounded-full", color)} style={{ width: `${pctv}%` }} />
    </div>
  );
}
