"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { type Row } from "@/components/BookingRow";
import { BookingItem, Empty, List } from "@/components/mobile/parts";
import { Alert, Spinner, cx } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { addDays, todayIso } from "@/lib/format";

/** Agenda jour par jour : une bande de 7 jours à faire défiler, puis la liste des rendez-vous du jour choisi. */
export default function MobileAgenda() {
  const me = useMe();
  const today = todayIso();
  const [day, setDay] = useState(today);
  const [start, setStart] = useState(today);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setRows(null); setError("");
    api<Row[]>(`/bookings?from=${day}&to=${day}`).then(setRows).catch((e) => setError(errorMessage(e)));
  }, [day]);

  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const label = (iso: string) => {
    const d = new Date(`${iso}T12:00:00`);
    return { wd: d.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", ""), n: d.getDate() };
  };
  const long = new Date(`${day}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1">
        <button type="button" aria-label="Semaine précédente" onClick={() => setStart(addDays(start, -7))} className="rounded-full p-2 text-ink-muted active:bg-sunken"><ChevronLeft className="h-5 w-5" /></button>
        <div className="grid flex-1 grid-cols-7 gap-1">
          {days.map((iso) => {
            const { wd, n } = label(iso);
            const on = iso === day;
            return (
              <button key={iso} type="button" onClick={() => setDay(iso)} aria-pressed={on}
                className={cx("flex flex-col items-center rounded-control py-1.5 text-xs", on ? "bg-ink text-white" : "text-ink-muted active:bg-sunken")}>
                <span className="capitalize">{wd}</span>
                <span className={cx("text-base font-semibold", !on && iso === today && "text-signal")}>{n}</span>
              </button>
            );
          })}
        </div>
        <button type="button" aria-label="Semaine suivante" onClick={() => setStart(addDays(start, 7))} className="rounded-full p-2 text-ink-muted active:bg-sunken"><ChevronRight className="h-5 w-5" /></button>
      </div>

      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-ink first-letter:uppercase">{long}</h2>
        {day !== today && <button type="button" className="text-xs font-medium text-ink-muted underline" onClick={() => { setDay(today); setStart(today); }}>Aujourd&apos;hui</button>}
      </div>
      {error && <Alert>{error}</Alert>}
      {!rows ? <Spinner /> : rows.length === 0 ? <Empty>Aucun rendez-vous ce jour-là.</Empty>
        : <List>{rows.map((b) => <BookingItem key={b.id} b={b} tz={me.tenant.timezone} />)}</List>}
    </div>
  );
}
