"use client";
// Espace du salarié : ses congés, ses heures et ses horaires.
import { CalendarPlus, Clock } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Card, CardHeader, Skeleton, useToast } from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";
import { DAYS, type MySpace as Data } from "@/lib/hr";
import { Balances } from "./parts";
import { AbsenceRow, AbsenceSheet, EntryRow, HoursSheet } from "./Sheets";

export function MySpace() {
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [panel, setPanel] = useState<"absence" | "hours" | null>(null);
  const load = useCallback(() => api<Data>("/hr/me").then(setD).catch((e) => setError(e instanceof ApiError && e.code === "migration_needed" ? "Les demandes de congés arrivent bientôt dans votre espace." : errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);
  const withdraw = async (path: string) => { try { await api(path, { method: "DELETE" }); toast("Demande retirée."); load(); } catch (e) { toast(errorMessage(e), "error"); } };
  if (!d) return error ? <Alert kind="info">{error}</Alert> : <Skeleton className="h-64" />;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold tracking-tight max-md:w-full">Mes congés et mes heures</h1>
        <Button variant="secondary" icon={<Clock className="h-4 w-4" />} onClick={() => setPanel("hours")}>Déclarer des heures</Button>
        <Button icon={<CalendarPlus className="h-4 w-4" />} onClick={() => setPanel("absence")}>Demander un congé</Button>
      </div>
      <Balances b={d.balance} period={d.period} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Mes absences" />
          {d.absences.length ? <ul className="divide-y divide-line">{d.absences.map((a) => <AbsenceRow key={a.id} a={a} action={a.status === "pending" && <button type="button" className="shrink-0 text-sm underline underline-offset-2" onClick={() => withdraw(`/hr/me/absences/${a.id}`)}>Retirer</button>} />)}</ul> : <p className="text-sm text-ink-muted">Aucune absence. Votre responsable répond à chaque demande par e-mail.</p>}
        </Card>
        <Card>
          <CardHeader title="Mes heures" />
          {d.entries.length ? <ul className="divide-y divide-line">{d.entries.map((w) => <EntryRow key={w.id} w={w} onDelete={w.status === "pending" ? () => withdraw(`/hr/me/entries/${w.id}`) : undefined} />)}</ul> : <p className="text-sm text-ink-muted">Aucune heure supplémentaire déclarée.</p>}
        </Card>
        <Card>
          <CardHeader title="Ma semaine type" />
          <dl className="space-y-1.5 text-sm">{DAYS.map((label, i) => { const r = d.rules.filter((x) => x.weekday === i + 1); return <div key={label} className="flex justify-between gap-4"><dt className="text-ink-muted">{label}</dt><dd className="tabular">{r.length ? r.map((x) => `${x.start} – ${x.end}`).join(", ") : "Repos"}</dd></div>; })}</dl>
        </Card>
      </div>
      {panel === "absence" && <AbsenceSheet self onClose={() => setPanel(null)} onDone={load} />}
      {panel === "hours" && <HoursSheet self onClose={() => setPanel(null)} onDone={load} />}
    </div>
  );
}
