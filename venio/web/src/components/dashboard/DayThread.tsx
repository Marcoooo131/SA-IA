"use client";
// La journée sur un fil : le motif du logo devient une ligne du temps. Chaque anneau est un rendez-vous,
// le point orange avance avec l'heure et relie ce qui est fait.
import Link from "next/link";
import { useEffect, useState } from "react";
import { useWidth } from "@/components/crm/BarChart";
import { cx } from "@/components/ui";
import { calm } from "@/lib/motion";

export type Stop = { id: string; at: string; name: string; what: string; done?: boolean; missed?: boolean; href?: string };
const H = 132, TOP = 34, LOW = 92, PAD = 22;
const smooth = (t: number) => t * t * t * (t * (6 * t - 15) + 10);

/** Minutes depuis minuit, dans l'heure de l'entreprise. */
export function minutes(iso: string | number, tz: string) {
  const [h, m] = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(new Date(iso)).split(":");
  return Number(h) * 60 + Number(m);
}

export function DayThread({ stops, tz, now, label = "Votre journée" }: { stops: Stop[]; tz: string; now: number; label?: string }) {
  const [box, W] = useWidth<HTMLDivElement>(620);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => { const t = setTimeout(() => setDrawn(true), 1200); return () => clearTimeout(t); }, []);
  const at = stops.map((s) => minutes(s.at, tz)), cur = minutes(now, tz);
  const from = Math.floor(Math.min(480, ...at.map((m) => m - 15)) / 60) * 60, to = Math.ceil(Math.max(1140, ...at.map((m) => m + 45)) / 60) * 60;
  const x = (m: number) => PAD + ((m - from) / (to - from)) * (W - PAD * 2), y = (m: number) => LOW - smooth(Math.min(1, Math.max(0, (m - from) / (to - from)))) * (LOW - TOP);
  const line = (a: number, b: number) => Array.from({ length: 41 }, (_, i) => a + ((b - a) * i) / 40).map((m, i) => `${i ? "L" : "M"}${x(m).toFixed(1)},${y(m).toFixed(1)}`).join("");
  const here = Math.min(to, Math.max(from, cur)), nextI = at.findIndex((m, i) => m >= cur && !stops[i].done);
  // Étiquettes : la prochaine d'abord, puis celles qui ont la place.
  const shown = new Set<number>(), order = [...(nextI >= 0 ? [nextI] : []), ...stops.map((_, i) => i).filter((i) => i !== nextI)];
  for (const i of order) if ([...shown].every((k) => Math.abs(x(at[k]) - x(at[i])) > 74)) shown.add(i);
  const hours = [from, Math.round((from + to) / 120) * 60, to];
  return (
    <div ref={box} data-tour="fil" className="relative w-full" style={{ height: H }} role="group" aria-label={`${label} : ${stops.length} rendez-vous`}>
      <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden className="absolute inset-0 overflow-visible">
        <defs><linearGradient id="fil" gradientUnits="userSpaceOnUse" x1={PAD} x2={Math.max(PAD + 1, x(here))} y1="0" y2="0"><stop offset="0" stopColor="#f28c28" stopOpacity="0.15" /><stop offset="1" stopColor="#f28c28" /></linearGradient></defs>
        <path d={line(from, to)} fill="none" stroke="rgb(255 255 255 / 0.2)" strokeWidth={2} strokeLinecap="round" pathLength={1} className="trace" />
        {here > from && <path d={line(from, here)} fill="none" stroke="url(#fil)" strokeWidth={3} strokeLinecap="round" pathLength={1} className="trace" />}
        <g style={{ transform: `translate(${x(here)}px, ${y(here)}px)`, transition: drawn && !calm() ? "transform 1s linear" : undefined }}>
          <circle r={7} fill="#f28c28" className="now-dot" /><circle r={7} fill="#f28c28" stroke="#111113" strokeWidth={3} /></g>
        {hours.map((m, i) => <text key={m} x={i === 0 ? PAD - 6 : i === 2 ? W - PAD + 6 : x(m)} y={H - 4} fontSize={12} textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"} fill="rgb(255 255 255 / 0.5)">{m / 60} h</text>)}
      </svg>
      {stops.map((s, i) => {
        const past = s.done || at[i] < cur, next = i === nextI;
        const ring = <span className={cx("block rounded-full border-[3px] transition-transform", next ? "h-[22px] w-[22px] border-white bg-[#111113] shadow-[0_0_0_5px_rgb(255_255_255/0.14)]" : "h-4 w-4", s.missed ? "border-[#ff7a68] bg-[#111113]" : past ? "border-white/85 bg-white/85" : "border-white bg-[#111113]")} />;
        const cls = "press group absolute grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full", pos = { left: x(at[i]), top: y(at[i]) };
        const hour = `${String(Math.floor(at[i] / 60)).padStart(2, "0")}:${String(at[i] % 60).padStart(2, "0")}`;
        const text = <span className={cx("pointer-events-none absolute left-1/2 top-[-14px] max-w-24 -translate-x-1/2 truncate whitespace-nowrap text-center text-xs transition-opacity", next ? "font-semibold text-white" : "text-white/65", !shown.has(i) && "z-10 rounded-full bg-white px-2 py-0.5 !text-[#14120f] opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100")}>{hour} {s.name}</span>;
        const name = `${hour}, ${s.name}, ${s.what}`;
        return <span key={s.id} className={drawn ? undefined : "pop"} style={{ animationDelay: `${300 + i * 60}ms` }}>{s.href ? <Link href={s.href} aria-label={name} className={cls} style={pos}>{ring}{text}</Link> : <span aria-label={name} role="img" className={cls} style={pos}>{ring}{text}</span>}</span>;
      })}
    </div>
  );
}
