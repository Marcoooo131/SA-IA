"use client";
// Éléments partagés des écrans de pilotage.
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Alert, Card, Field, Select, cx } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { type Goal, type Member, amount, signed } from "@/lib/pilot";

export function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try { setData(await api<T>(path)); setError(""); } catch (e) { setError(errorMessage(e)); }
  }, [path]);
  useEffect(() => { load(); }, [load]);
  return { data, error, load, setData };
}

export const NotReady = () => <Alert kind="warning" title="Encore une étape">Collez le script SQL 0037 dans Supabase : le budget, le marketing, les réseaux, le développement et les réunions s&apos;ouvriront aussitôt.</Alert>;

/** Écart avec la période d'avant. « down » : une hausse est une mauvaise nouvelle (résiliations). */
export function Delta({ value, previous, unit, down, suffix }: { value: number; previous: number; unit?: "eur" | null; down?: boolean; suffix?: string }) {
  const d = value - previous, Icon = d > 0 ? ArrowUpRight : d < 0 ? ArrowDownRight : Minus;
  return <span className={cx("inline-flex items-center gap-1 text-xs font-medium", d === 0 ? "text-ink-muted" : (d > 0) === !down ? "text-success" : "text-danger")}>
    <Icon aria-hidden className="h-3.5 w-3.5" />{d === 0 ? "stable" : signed(d, unit)}{suffix && <span className="font-normal text-ink-muted">/ {suffix}</span>}</span>;
}

export function Figure({ label, value, children }: { label: string; value: React.ReactNode; children?: React.ReactNode }) {
  return <Card className="!p-4"><p className="text-sm text-ink-muted">{label}</p><p className="tabular mt-1 text-2xl font-semibold tracking-tight">{value}</p>{children && <div className="mt-1 text-xs text-ink-muted">{children}</div>}</Card>;
}

export function GoalBars({ goals }: { goals: Goal[] }) {
  return <ul className="space-y-3">{goals.map((g) => (
    <li key={g.key}>
      <div className="flex items-baseline justify-between gap-3 text-sm"><span>{g.label}</span><span className="tabular"><strong>{amount(g.value, g.unit)}</strong> <span className="text-ink-muted">sur {amount(g.target, g.unit)}</span></span></div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-sunken" role="meter" aria-label={g.label} aria-valuenow={g.value} aria-valuemin={0} aria-valuemax={g.target}>
        <div className={cx("grow-x h-full rounded-full", g.ratio >= 1 ? "bg-success" : "bg-[#3a6fb5]")} style={{ width: `${Math.min(100, g.ratio * 100)}%` }} /></div>
      {(g.ratio >= 1 || g.late) && <p className={cx("mt-1 text-xs font-medium", g.ratio >= 1 ? "text-success" : "text-warning")}>{g.ratio >= 1 ? "Atteint" : "En retard sur le rythme du mois"}</p>}
    </li>))}</ul>;
}

export function AssigneeField({ team, value, onChange }: { team: Member[]; value: string | null; onChange: (v: string | null) => void }) {
  return <Field label="Qui s'en occupe" optional><Select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}><option value="">Personne pour l&apos;instant</option>{team.map((m) => <option key={m.user_id} value={m.user_id}>{m.full_name}</option>)}</Select></Field>;
}

/** Choix exclusif compact (2 à 4 options). */
export function Segmented<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-control bg-sunken p-1">{options.map(([v, t]) => (
      <button key={String(v)} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={cx("min-h-10 rounded-[calc(var(--radius-control)-2px)] px-1.5 text-sm font-medium leading-tight", value === v ? "bg-surface text-ink shadow-sm" : "text-ink-muted hover:text-ink")}>{t}</button>))}</div>
  );
}
