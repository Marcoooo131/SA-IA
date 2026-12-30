"use client";
// Choix du jour et de l'heure, avec les créneaux réellement libres proposés en un toucher.
import { useEffect, useState } from "react";
import { Field, Input, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { fromHm, longDay, plusDays } from "@/lib/agenda";

type Slots = { days: { date: string; slots: { start: string; time: string }[] }[] };

export function When({ day, time, serviceId, resourceId, ignore, auto, onDay, onTime }: {
  day: string; time: string; serviceId?: string; resourceId?: string; ignore?: string; auto?: boolean; onDay: (d: string) => void; onTime: (t: string, picked: boolean) => void;
}) {
  const [found, setFound] = useState<Slots["days"] | null>(null);
  useEffect(() => {
    if (!serviceId || !/^\d{4}-\d{2}-\d{2}$/.test(day)) { setFound(null); return; }
    let live = true;
    setFound(null);
    const t = setTimeout(() => api<Slots>(`/agenda/slots?service_id=${serviceId}&from=${day}&days=14${resourceId ? `&resource_id=${resourceId}` : ""}${ignore ? `&ignore=${ignore}` : ""}`)
      .then((r) => { if (live) setFound(r.days); }).catch(() => { if (live) setFound([]); }), 200);
    return () => { live = false; clearTimeout(t); };
  }, [day, serviceId, resourceId, ignore]);
  const here = found?.find((d) => d.date === day)?.slots ?? [];
  // Ouvert par le bouton « + » : on propose d'emblée le premier créneau libre du jour, jusqu'à ce que le pro choisisse.
  const first = here[0]?.time;
  useEffect(() => { if (auto && first) onTime(first, false); }, [auto, first]); // eslint-disable-line react-hooks/exhaustive-deps
  const next = found?.find((d) => d.date > day && d.slots.length);
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Jour"><Input type="date" required value={day} onChange={(e) => e.target.value && onDay(e.target.value)} /></Field>
        <Field label="Heure"><Input type="time" required step={300} value={time} onChange={(e) => onTime(e.target.value, true)} /></Field>
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Créneaux libres">
        {!found ? serviceId && <span className="py-1.5 text-sm text-ink-muted">Recherche des créneaux libres…</span> : here.length > 0 ? here.map((x) => (
          <button key={x.start} type="button" aria-pressed={fromHm(x.time) === fromHm(time || "0:0")} onClick={() => onTime(x.time, true)}
            className={cx("tabular shrink-0 rounded-full border px-3 py-1.5 text-sm", x.time === time ? "border-ink bg-ink text-white" : "border-line hover:border-ink/40")}>{x.time}</button>
        )) : (
          <span className="py-1 text-sm text-ink-muted">Aucun créneau libre ce jour-là.{next && <> <button type="button" className="font-medium text-ink underline" onClick={() => { onDay(next.date); onTime(next.slots[0].time, true); }}>Prochain : {longDay(next.date)} à {next.slots[0].time}</button></>}</span>
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 text-sm">{[[7, "+ 1 semaine"], [28, "+ 4 semaines"]].map(([n, l]) => <button key={n} type="button" className="inline-flex min-h-11 items-center text-ink-muted underline" onClick={() => onDay(plusDays(day, n as number))}>{l}</button>)}</div>
    </div>
  );
}
