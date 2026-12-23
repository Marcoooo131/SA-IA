"use client";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button, IconButton, Input, cx } from "@/components/ui";
import { DAYS, type Balance, counterLabel, daysLabel, initials, monthLabel, shiftMonth } from "@/lib/hr";

export function Face({ name, color, size = "md" }: { name: string; color: string; size?: "sm" | "md" | "lg" }) {
  return (
    <span aria-hidden className={cx("grid shrink-0 place-items-center rounded-full font-semibold text-white", size === "sm" ? "h-7 w-7 text-[11px]" : size === "lg" ? "h-14 w-14 text-lg" : "h-10 w-10 text-sm")}
      style={{ background: color }}>{initials(name)}</span>
  );
}

export function MonthNav({ month, onChange, children }: { month: string; onChange: (m: string) => void; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <IconButton label="Mois précédent" onClick={() => onChange(shiftMonth(month, -1))}><ChevronLeft className="h-5 w-5" /></IconButton>
      <h2 className="min-w-36 text-center font-semibold first-letter:uppercase">{monthLabel(month)}</h2>
      <IconButton label="Mois suivant" onClick={() => onChange(shiftMonth(month, 1))}><ChevronRight className="h-5 w-5" /></IconButton>
      <div className="ml-auto flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

/** Congés restants et compteur d'heures, avec le détail du calcul. */
export function Balances({ b, period }: { b: Balance; period: { start: string; end: string } }) {
  const y = (d: string) => d.slice(0, 4);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-card bg-surface shadow-card p-4">
        <p className="text-sm text-ink-muted">Congés payés restants</p>
        <p className={cx("tabular mt-1 text-3xl font-semibold tracking-tight", b.leave_left < 0 && "text-danger")}>{daysLabel(b.leave_left)}</p>
        <p className="mt-2 text-sm text-ink-muted">{daysLabel(b.leave_allowance + b.leave_adjust)} de droits, {daysLabel(b.leave_taken)} posé{b.leave_taken >= 2 && "s"}{b.leave_pending > 0 && `, ${daysLabel(b.leave_pending)} en attente`}</p>
        <p className="mt-1 text-xs text-ink-subtle">Période {y(period.start)}-{y(period.end)}</p>
      </div>
      <div className="rounded-card bg-surface shadow-card p-4">
        <p className="text-sm text-ink-muted">Compteur d&apos;heures</p>
        <p className={cx("tabular mt-1 text-3xl font-semibold tracking-tight", b.overtime_minutes < 0 && "text-danger")}>{counterLabel(b.overtime_minutes)}</p>
        <p className="mt-2 text-sm text-ink-muted">Heures supplémentaires validées, moins les heures récupérées ou payées.</p>
      </div>
    </div>
  );
}

export type Rule = { weekday: number; start_time: string; end_time: string };
/** Horaires d'une semaine type : plusieurs plages par jour, et recopie d'un jour sur les autres. */
export function WeekEditor({ rules, onChange }: { rules: Rule[]; onChange: (r: Rule[]) => void }) {
  return (
    <div className="space-y-3">
      {DAYS.map((label, i) => {
        const wd = i + 1, mine = rules.filter((x) => x.weekday === wd), prev = rules.filter((x) => x.weekday === wd - 1);
        const set = (rule: Rule, patch: Partial<Rule>) => onChange(rules.map((x) => (x === rule ? { ...x, ...patch } : x)));
        return (
          <div key={wd} className="grid grid-cols-1 items-start gap-2 border-t border-line pt-3 sm:grid-cols-[120px_1fr]">
            <span className="pt-2 text-sm font-medium">{label}</span>
            <div className="space-y-2">
              {mine.length === 0 && <p className="pt-2 text-sm text-ink-muted">Repos</p>}
              {mine.map((rule, j) => (
                <div key={j} className="flex items-center gap-2">
                  <Input type="time" aria-label={`${label}, début`} className="min-w-0 max-w-32 max-sm:!px-2" value={rule.start_time.slice(0, 5)} onChange={(e) => set(rule, { start_time: e.target.value })} />
                  <span aria-hidden>–</span>
                  <Input type="time" aria-label={`${label}, fin`} className="min-w-0 max-w-32 max-sm:!px-2" value={rule.end_time.slice(0, 5)} onChange={(e) => set(rule, { end_time: e.target.value })} />
                  <Button type="button" variant="ghost" size="sm" onClick={() => onChange(rules.filter((x) => x !== rule))} aria-label={`${label} : supprimer la plage`}><X aria-hidden className="h-4 w-4" /></Button>
                </div>
              ))}
              <div className="flex flex-wrap gap-x-4 text-sm">
                <button type="button" className="py-1 underline underline-offset-2" onClick={() => {
                  const last = mine[mine.length - 1];
                  onChange([...rules, last ? { weekday: wd, start_time: last.end_time < "14:00" ? "14:00" : last.end_time.slice(0, 5), end_time: last.end_time < "18:00" ? "18:00" : "20:00" } : { weekday: wd, start_time: "09:00", end_time: "12:00" }]);
                }}>Ajouter une plage</button>
                {i > 0 && prev.length > 0 && mine.length === 0 && (
                  <button type="button" className="py-1 text-ink-muted underline underline-offset-2" onClick={() => onChange([...rules, ...prev.map((x) => ({ ...x, weekday: wd }))])}>Comme {DAYS[i - 1].toLowerCase()}</button>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
