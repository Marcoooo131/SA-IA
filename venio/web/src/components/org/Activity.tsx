"use client";
// Activité par personne : des constats, dans l'ordre de l'équipe, sans classement.
import { useEffect, useState } from "react";
import { Alert, Card, CardHeader, Select, Skeleton } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { money } from "@/lib/money";

type Row = { id: string; name: string; job_title: string | null; color: string | null; bookings: number; cancelled: number; no_shows: number; booked_min: number; open_min: number; fill: number | null; value_cents: number };
const hours = (m: number) => `${Math.round(m / 60)} h`;

export function Activity() {
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { let on = true; api<{ people: Row[] }>(`/team/activity?jours=${days}`).then((r) => { if (on) setRows(r.people); }).catch((e) => { if (on) setError(errorMessage(e)); }); return () => { on = false; }; }, [days]);
  if (error) return <Alert>{error}</Alert>;
  if (!rows) return <Skeleton className="h-64" />;
  return (
    <Card>
      <CardHeader title="Activité par personne" action={<Select aria-label="Période" className="!w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7, 30, 90].map((d) => <option key={d} value={d}>{d} derniers jours</option>)}</Select>} />
      <ul className="space-y-6">{rows.map((r) => { const pct = r.fill === null ? null : Math.round(r.fill * 100); return (
        <li key={r.id}>
          <div className="flex items-baseline justify-between gap-3"><p className="min-w-0 truncate font-medium"><span aria-hidden className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: r.color || "#2f6fed" }} />{r.name}{r.job_title && <span className="font-normal text-ink-muted">, {r.job_title}</span>}</p><p className="tabular shrink-0 text-sm">{pct === null ? "Horaires à régler" : <><span className="font-semibold">{pct} %</span> <span className="text-ink-muted">rempli</span></>}</p></div>
          {pct !== null && <div className="mt-2 h-2 overflow-hidden rounded-full bg-sunken" role="img" aria-label={`Agenda rempli à ${pct} %`}><div className="h-full rounded-full bg-ink" style={{ width: `${pct}%` }} /></div>}
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">{([["Rendez-vous", r.bookings], ["Heures prises", `${hours(r.booked_min)} sur ${hours(r.open_min)}`], ["Annulés, absents", `${r.cancelled}, ${r.no_shows}`], ["Prix affichés", money(r.value_cents)]] as const).map(([l, v]) => <div key={l}><dt className="text-ink-muted">{l}</dt><dd className="tabular font-medium">{v}</dd></div>)}</dl>
        </li>); })}</ul>
      <p className="mt-6 border-t border-line pt-4 text-sm text-ink-muted">Les heures ouvertes tiennent compte des congés et des jours fériés. Les prix affichés sont ceux des rendez-vous honorés, pas les encaissements.</p>
    </Card>
  );
}
