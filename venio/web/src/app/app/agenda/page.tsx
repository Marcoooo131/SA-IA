"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { BookingRow, type Row, type TeamMember } from "@/components/BookingRow";
import { Alert, Button, Card, Spinner, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { addDays, fmtDayLabel, todayIso } from "@/lib/format";

function monday(iso: string) {
  const d = new Date(`${iso}T12:00:00`);
  return addDays(iso, -((d.getDay() + 6) % 7));
}

export default function AgendaPage() {
  const me = useMe();
  const [from, setFrom] = useState(monday(todayIso()));
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [who, setWho] = useState<string | null>(null);
  const toast = useToast();
  const employee = me.role === "employee";
  const to = addDays(from, 6);

  useEffect(() => {
    setRows(null);
    api<Row[]>(`/bookings?from=${from}&to=${to}`).then(setRows).catch((e) => setError(errorMessage(e)));
  }, [from, to]);
  useEffect(() => { if (!employee) api<TeamMember[]>("/settings/resources").then(setTeam).catch(() => {}); }, [employee]);

  const assign = async (b: Row, resourceId: string) => {
    try {
      const r = await api<{ resource_id: string; resource_name: string }>(`/bookings/${b.id}`, { method: "PATCH", body: { resource_id: resourceId } });
      const m = team.find((t) => t.id === resourceId);
      setRows((rs) => rs && rs.map((x) => (x.id === b.id ? { ...x, resource_id: r.resource_id, resource_name: r.resource_name, resource_color: m?.color ?? null } : x)));
      toast(`Rendez-vous attribué à ${r.resource_name}`);
    } catch (e) { toast(errorMessage(e)); }
  };
  const shown = rows && who ? rows.filter((r) => r.resource_id === who) : rows;

  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const dayOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: me.tenant.timezone }).format(new Date(iso));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Agenda</h1>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => setFrom(addDays(from, -7))} aria-label="Semaine précédente"><ChevronLeft aria-hidden className="h-4 w-4" /></Button>
          <Button variant="secondary" onClick={() => setFrom(monday(todayIso()))}>Cette semaine</Button>
          <Button variant="secondary" onClick={() => setFrom(addDays(from, 7))} aria-label="Semaine suivante"><ChevronRight aria-hidden className="h-4 w-4" /></Button>
        </div>
      </div>
      {team.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Collaborateur">
          {[{ id: null as string | null, name: "Toute l'équipe", color: null as string | null }, ...team.filter((m) => m.is_active)].map((m) => (
            <button key={m.id ?? "tous"} type="button" onClick={() => setWho(m.id)} aria-pressed={who === m.id}
              className={cx("flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm", who === m.id ? "border-ink bg-ink text-white" : "border-line bg-surface")}>
              {m.color && <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />}{m.name}
            </button>
          ))}
        </div>
      )}
      {error && <Alert>{error}</Alert>}
      {!shown ? <Spinner /> : (
        <div className="space-y-3">
          {days.map((day) => {
            const items = shown.filter((r) => dayOf(r.starts_at) === day);
            const l = fmtDayLabel(day);
            return (
              <Card key={day} className="py-3">
                <h2 className="text-sm font-semibold capitalize">{l.weekday} {l.day} {l.month}{day === todayIso() && " · aujourd'hui"}</h2>
                {items.length === 0 ? <p className="py-1 text-sm text-ink-muted">—</p> :
                  <ul className="divide-y divide-line">{items.map((b) => <BookingRow key={b.id} b={b} tz={me.tenant.timezone} timeOnly team={employee ? undefined : team} onAssign={assign} hideCase={employee} />)}</ul>}
              </Card>
            );
          })}
        </div>
      )}
      {!employee && <p className="text-xs text-ink-muted">Pour bloquer une période (chantier, congés), rendez-vous dans Paramètres → Absences. Pour ajouter un salarié : Paramètres → Équipe.</p>}
    </div>
  );
}
