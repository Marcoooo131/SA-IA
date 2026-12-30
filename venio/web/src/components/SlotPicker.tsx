"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Spinner, cx } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import type { Photo } from "@/lib/page-design";
import { addDays, fmtDayLabel, todayIso } from "@/lib/format";

export type SlotsResponse = {
  from: string; to: string; has_more: boolean;
  days: { date: string; slots: Slot[] }[];
  service: { name: string; duration_min: number; meeting_type: string };
  staff?: { mode: "off" | "optional" | "required"; members: { id: string; name: string; job_title: string | null; color: string | null; photo?: Photo | null }[] };
};

type Slot = { start: string; time: string };

const WINDOW = 7;
const MANY = 12;

/** Matin, après-midi, soir : trente heures d'un coup ne se lisent pas. */
function parts(slots: Slot[]) {
  const at = (a: number, b: number) => slots.filter((s) => { const h = Number(s.time.slice(0, 2)); return h >= a && h < b; });
  const all = [["Matin", at(0, 12)], ["Après-midi", at(12, 18)], ["Soir", at(18, 24)]] as const;
  return all.filter(([, l]) => l.length);
}

/** Une heure par demi-heure : au-delà de douze, trente boutons ne se lisent pas. Le reste s'ouvre d'un geste. */
function halves(slots: Slot[], keep?: string | null) {
  const seen = new Set<string>();
  return slots.filter((s) => { const k = `${s.time.slice(0, 2)}${Number(s.time.slice(3, 5)) < 30 ? "a" : "b"}`; if (seen.has(k) && s.start !== keep) return false; seen.add(k); return true; });
}

/** `fresh` change quand une heure vient d'être prise : la liste se relit, sur le même jour. */
export function SlotPicker({ load, onPick, busyStart, selected, fresh = 0 }: {
  load: (from: string, days: number) => Promise<SlotsResponse>;
  onPick: (start: string) => void;
  busyStart?: string | null;
  selected?: string | null;
  fresh?: number;
}) {
  const [from, setFrom] = useState(todayIso());
  const [data, setData] = useState<SlotsResponse | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [every, setEvery] = useState(false);

  const fetchWindow = useCallback(async (start: string) => {
    setLoading(true);
    setError("");
    try {
      const res = await load(start, WINDOW);
      setData(res);
      setDay((d) => (res.days.some((x) => x.date === d) ? d : res.days[0]?.date ?? null));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [load]);

  useEffect(() => { fetchWindow(from); }, [from, fetchWindow, fresh]);

  const current = data?.days.find((d) => d.date === day);
  const canPrev = from > todayIso();
  const slots = current?.slots ?? [], few = slots.length > MANY ? halves(slots, selected) : slots, shown = every ? slots : few;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Button variant="ghost" disabled={!canPrev || loading} onClick={() => setFrom(addDays(from, -WINDOW))} aria-label="Semaine précédente"><ChevronLeft aria-hidden className="h-4 w-4" /></Button>
        <span className="text-sm text-ink-muted">
          {data ? `${fmtDayLabel(data.from).day} ${fmtDayLabel(data.from).month} – ${fmtDayLabel(data.to).day} ${fmtDayLabel(data.to).month}` : " "}
        </span>
        <Button variant="ghost" disabled={!data?.has_more || loading} onClick={() => setFrom(addDays(from, WINDOW))} aria-label="Semaine suivante"><ChevronRight aria-hidden className="h-4 w-4" /></Button>
      </div>
      {error && <Alert>{error}</Alert>}
      {loading ? (
        <div aria-busy="true" aria-label="Chargement des créneaux" className="space-y-4"><div className="flex gap-2 overflow-hidden">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="shimmer h-[76px] w-16 shrink-0 rounded-card bg-sunken" />)}</div><div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{Array.from({ length: 9 }, (_, i) => <span key={i} className="shimmer h-12 rounded-control bg-sunken" />)}</div></div>
      ) : data && data.days.length === 0 ? (
        <div className="rounded-card border border-dashed border-line p-6 text-center text-ink-muted">
          Aucun créneau disponible sur cette période.
          {data.has_more && <div className="mt-3"><Button variant="secondary" onClick={() => setFrom(addDays(from, WINDOW))}>Voir la semaine suivante</Button></div>}
        </div>
      ) : (
        <>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist">
            {data?.days.map((d) => {
              const l = fmtDayLabel(d.date);
              return (
                <button key={d.date} role="tab" aria-selected={day === d.date} onClick={() => setDay(d.date)}
                  className={cx("min-w-16 rounded-card border px-3 py-2 text-center press",
                    day === d.date ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-fg)]" : "border-line bg-surface hover:border-ink/40")}>
                  <span className={cx("block text-xs capitalize", day !== d.date && "text-ink-muted")}>{l.weekday}</span>
                  <span className="block text-lg font-semibold leading-tight">{l.day}</span>
                  <span className={cx("block text-xs", day !== d.date && "text-ink-muted")}>{l.month}</span>
                </button>
              );
            })}
          </div>
          <div key={day} className="space-y-4">{parts(shown).map(([title, list], _, all) => <section key={title} aria-label={title}>
            {all.length > 1 && <h3 className="mb-2 text-sm font-medium text-ink-muted">{title}</h3>}
            <div className="stagger grid grid-cols-3 gap-2 sm:grid-cols-4">
            {list.map((s) => (
              <button key={s.start} onClick={() => onPick(s.start)} disabled={!!busyStart}
                className={cx("rounded-control border py-3 text-[15px] font-medium press disabled:opacity-60",
                  selected === s.start ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-fg)]" : "border-line bg-surface hover:border-[var(--brand)]")}>
                {busyStart === s.start ? <Spinner /> : s.time}
              </button>
            ))}
            </div></section>)}
            {few.length < slots.length && <Button variant="secondary" className="w-full" aria-expanded={every} onClick={() => setEvery((v) => !v)}>{every ? "Moins d'heures" : "Voir toutes les heures"}</Button>}
          </div>
        </>
      )}
    </div>
  );
}
