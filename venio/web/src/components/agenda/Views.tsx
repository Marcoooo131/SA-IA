"use client";
import { Check } from "lucide-react";
import { Badge, cx } from "@/components/ui";
import { type Agenda, type Booking, clientName, clientTags, colorOf, dayOf, isOn, longDay, minutesOf, hm, serviceTitle, stats } from "@/lib/agenda";
import { BOOKING_STATUS, priceLabel } from "@/lib/format";

/** Mois : combien de rendez-vous, et à quel point chaque journée est remplie. */
export function MonthView({ data, days, month, today, tz, who, onDay }: { data: Agenda; days: string[]; month: string; today: string; tz: string; who: string | null; onDay: (d: string) => void }) {
  return (
    <div className="overflow-hidden rounded-card bg-surface shadow-card">
      <div className="grid grid-cols-7 border-b border-line text-center text-xs font-medium text-ink-muted">{["lun", "mar", "mer", "jeu", "ven", "sam", "dim"].map((d) => <span key={d} className="py-2">{d}</span>)}</div>
      <div className="grid grid-cols-7">
        {days.map((day, i) => {
          const rows = data.bookings.filter((b) => ["confirmed", "completed"].includes(b.status) && dayOf(b.starts_at, tz) === day && isOn(b, who));
          const s = stats(data, [day], tz, who);
          const out = day.slice(0, 7) !== month.slice(0, 7);
          return (
            <button key={day} type="button" onClick={() => onDay(day)} aria-label={`${longDay(day)}, ${rows.length} rendez-vous${s.fill !== null ? `, rempli à ${s.fill} %` : ", fermé"}`}
              className={cx("flex min-h-16 flex-col items-stretch gap-1 border-line p-1.5 text-left hover:bg-paper md:min-h-28 md:p-2", i % 7 !== 0 && "border-l", i > 6 && "border-t", out && "opacity-45", s.open === 0 && !rows.length && "agenda-closed")}>
              <span className="flex items-center justify-between">
                <span className={cx("tabular grid h-6 min-w-6 place-items-center rounded-full px-1 text-sm", day === today ? "bg-ink font-semibold text-white" : "font-medium")}>{Number(day.slice(8))}</span>
                {rows.length > 0 && <span className="tabular text-xs font-semibold text-ink-muted md:hidden">{rows.length}</span>}
              </span>
              <span className="hidden flex-1 space-y-0.5 md:block">
                {rows.slice(0, 3).map((b) => <span key={b.id} className="flex items-center gap-1 text-xs"><span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: colorOf(b, data) }} /><span className="tabular text-ink-muted">{hm(minutesOf(b.starts_at, tz))}</span><span className="truncate">{clientName(b)}</span></span>)}
                {rows.length > 3 && <span className="block text-xs text-ink-muted">et {rows.length - 3} de plus</span>}
              </span>
              {s.fill !== null && s.open > 0 && <span aria-hidden className="mt-auto h-1 overflow-hidden rounded-full bg-sunken"><span className="block h-full rounded-full bg-signal" style={{ width: `${s.fill}%` }} /></span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Liste : la semaine à lire ou à imprimer, avec tout ce qui compte sur chaque ligne. */
export function ListView({ data, days, today, tz, who, cancelled, onOpen }: { data: Agenda; days: string[]; today: string; tz: string; who: string | null; cancelled: boolean; onOpen: (b: Booking) => void }) {
  const rows = data.bookings.filter((b) => isOn(b, who) && (cancelled || b.status !== "cancelled"));
  return (
    <div className="space-y-6">
      {days.map((day) => {
        const items = rows.filter((b) => dayOf(b.starts_at, tz) === day);
        if (!items.length && day !== today) return null;
        return (
          <section key={day}>
            <h2 className="mb-1.5 text-sm font-semibold first-letter:uppercase">{longDay(day)}{day === today && <span className="font-normal text-ink-muted"> (aujourd&apos;hui)</span>}</h2>
            {!items.length ? <p className="text-sm text-ink-muted">Rien de prévu.</p> : (
              <ul className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card">
                {items.map((b) => (
                  <li key={b.id}><button type="button" onClick={() => onOpen(b)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-paper">
                    <span className="tabular w-12 shrink-0 text-sm"><span className="block font-semibold">{hm(minutesOf(b.starts_at, tz))}</span><span className="block text-ink-muted">{hm(minutesOf(b.ends_at, tz))}</span></span>
                    <span aria-hidden className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colorOf(b, data) }} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5"><span className={cx("text-sm font-medium", ["cancelled", "no_show"].includes(b.status) && "text-ink-muted line-through")}>{clientName(b)}</span>
                        {b.status === "completed" && <Check aria-label="Terminé" className="h-4 w-4 text-success" />}
                        {["cancelled", "no_show"].includes(b.status) && <Badge tone="bad">{BOOKING_STATUS[b.status]}</Badge>}
                        {clientTags(b).filter((t) => t.key !== "known").map((t) => <Badge key={t.key} tone={t.tone}>{t.label}</Badge>)}</span>
                      <span className="block truncate text-sm text-ink-muted">{serviceTitle(b)}{data.resources.length > 1 && `, avec ${[b.resource_name, ...(b.people ?? []).map((x) => x.name)].join(", ")}`}</span>
                      {b.note && <span className="mt-0.5 block text-sm italic text-ink-muted">{b.note}</span>}
                    </span>
                    {b.price_cents != null && <span className="tabular shrink-0 text-sm">{priceLabel({ duration_min: 0, price_cents: b.price_cents, price_from: b.price_from })}</span>}
                  </button></li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      {rows.length === 0 && !days.includes(today) && <p className="rounded-card border border-dashed border-line-strong px-4 py-10 text-center text-sm text-ink-muted">Aucun rendez-vous sur cette période.</p>}
    </div>
  );
}
