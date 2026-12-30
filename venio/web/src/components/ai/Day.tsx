"use client";
// À gauche du cerveau : l'heure, le prochain rendez-vous et la journée. Les mêmes chiffres que l'accueil.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Skeleton, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { caseFilePath } from "@/lib/routes";
import { useVeanio } from "@/lib/veanio";

type Row = { id: string; starts_at: string; ends_at: string; status: string; case_file_id: string | null; service_name: string; first_name: string | null; last_name: string | null };
export type Today = { today: Row[]; upcoming: Row[]; counts: Record<string, number> };

export function useToday() {
  const [d, setD] = useState<Today | null>(null), [off, setOff] = useState(false);
  const load = useCallback(() => api<Today>("/dashboard").then((r) => { setD(r); setOff(false); }).catch(() => setOff(true)), []);
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, 120_000); return () => clearInterval(t); }, [load]);
  useVeanio(load);
  return { d, off };
}

/** L'heure, à la minute près. Vide au premier rendu : le serveur ne connaît pas l'heure de la personne. */
export function useNow() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const t = setInterval(() => setNow(new Date()), 5000); return () => clearInterval(t); }, []);
  return now;
}

const hour = (s: string | Date, zone: string) => new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: zone }).format(new Date(s));
const who = (b: Row) => [b.first_name, b.last_name].filter(Boolean).join(" ") || "Client";
function soon(ms: number) { const m = Math.max(1, Math.round(ms / 60_000)); return m < 60 ? `dans ${m} min` : `dans ${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`; }

export function Clock({ now, zone, className }: { now: Date | null; zone: string; className?: string }) {
  return (
    <div className={className}>
      <p className="tabular text-[2.6rem] font-semibold leading-none tracking-[-0.045em] lg:text-[4.2rem]">{now ? hour(now, zone) : "\u00a0"}</p>
      <p className="mt-1 text-sm text-ink-muted first-letter:uppercase lg:text-base">{now ? new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: zone }).format(now) : "\u00a0"}</p>
    </div>
  );
}

export function DayPanel({ d, off, now, zone, className }: { d: Today | null; off: boolean; now: Date | null; zone: string; className?: string }) {
  if (off && !d) return null;
  const at = now?.getTime() ?? 0, live = d?.today.filter((b) => b.status === "confirmed") ?? [], next = live.find((b) => Date.parse(b.starts_at) > at), here = live.find((b) => Date.parse(b.starts_at) <= at && Date.parse(b.ends_at) > at);
  return (
    <section aria-labelledby="journee" className={className}>
      <h2 id="journee" className="mb-3 text-lg font-semibold">Votre journée</h2>
      {!d ? <Skeleton className="h-48" /> : <div className="space-y-3">
        {(here || next) && <div className="rounded-card bg-signal p-4 text-[#14213d]"><p className="text-sm font-medium">{here ? "En ce moment" : `Prochain rendez-vous, ${soon(Date.parse(next!.starts_at) - at)}`}</p><p className="mt-1 text-xl font-semibold leading-tight tracking-[-0.02em]">{who(here ?? next!)}</p><p className="text-sm">{(here ?? next!).service_name}, {here ? `jusqu'à ${hour(here.ends_at, zone)}` : hour(next!.starts_at, zone)}</p></div>}
        <div className="overflow-hidden rounded-card bg-surface shadow-card">
          {d.today.length === 0 ? <p className="p-4 text-ink-muted">Aucun rendez-vous aujourd&apos;hui.</p> : <ul className="divide-y divide-line">{d.today.slice(0, 8).map((b) => { const past = Date.parse(b.ends_at) <= at, inner = <><span className="tabular w-12 shrink-0 font-semibold">{hour(b.starts_at, zone)}</span><span className="min-w-0 flex-1"><span className="block truncate font-medium">{who(b)}</span><span className="block truncate text-sm text-ink-muted">{b.service_name}</span></span></>, row = cx("flex min-h-12 items-center gap-3 px-4 py-2", past && "opacity-70");
            return <li key={b.id}>{b.case_file_id ? <Link href={caseFilePath(b.case_file_id)} className={cx(row, "hover:bg-sunken")}>{inner}</Link> : <div className={row}>{inner}</div>}</li>; })}</ul>}
          {d.today.length > 8 && <Link href="/app/agenda" className="block border-t border-line px-4 py-3 text-sm font-medium text-signal-strong">Voir les {d.today.length} rendez-vous</Link>}
        </div>
        <div className="grid grid-cols-2 gap-3">{([["À venir", d.counts.coming ?? d.upcoming.length, "/app/agenda"], ["Attendent une réponse", d.counts.to_answer ?? 0, "/app/messages"]] as const).map(([k, n, href]) => <Link key={k} href={href} className="press-soft rounded-card bg-surface p-4 shadow-card"><span className="block text-sm text-ink-muted">{k}</span> <span className="tabular block text-2xl font-semibold tracking-[-0.03em]">{n}</span></Link>)}</div>
      </div>}
    </section>
  );
}

/** Grand écran : trois colonnes. Sinon, une seule, qui défile. */
export function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => { const q = window.matchMedia("(min-width: 1024px)"), on = () => setWide(q.matches); on(); q.addEventListener("change", on); return () => q.removeEventListener("change", on); }, []);
  return wide;
}
