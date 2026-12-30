"use client";
// Déplacer un rendez-vous : depuis sa fiche (choix du créneau) ou après un glisser-déposer (simple confirmation).
import { useState } from "react";
import { useMe } from "@/components/AppShell";
import { Alert, Button, Checkbox, Field, Select, useToast } from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";
import { type Booking, type Resource, clientName, dayOf, fromHm, hm, longDay, minutesOf, toInstant } from "@/lib/agenda";
import { Sheet } from "./Sheet";
import { When } from "./When";

export function MoveSheet({ booking: b, target, resources, onClose, onMoved }: {
  booking: Booking; target?: { day: string; minutes: number; resourceId?: string }; resources: Resource[]; onClose: () => void; onMoved: () => void;
}) {
  const me = useMe();
  const toast = useToast();
  const tz = me.tenant.timezone;
  const [day, setDay] = useState(target?.day ?? dayOf(b.starts_at, tz));
  const [time, setTime] = useState(hm(target?.minutes ?? minutesOf(b.starts_at, tz)));
  const [who, setWho] = useState(target?.resourceId ?? b.resource_id ?? "");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; force: boolean } | null>(null);
  const people = resources.filter((r) => r.is_active);
  const start = toInstant(day, fromHm(time || "0:0"), tz);
  const moved = start.getTime() !== Date.parse(b.starts_at);

  const submit = async (force = false) => {
    setBusy(true); setError(null);
    try {
      const r = await api<{ emailed: boolean }>(`/agenda/bookings/${b.id}`, { method: "PATCH", body: { was: b.starts_at, start: start.toISOString(), resource_id: who || null, notify, force } });
      toast(!moved ? "Rendez-vous confié. Le client garde son heure." : r.emailed ? "Rendez-vous déplacé, client prévenu." : "Rendez-vous modifié.");
      onMoved();
    } catch (e) { setError({ text: errorMessage(e), force: e instanceof ApiError && !!e.extra.forceable }); setBusy(false); }
  };
  return (
    <Sheet title={people.length > 1 ? `Déplacer ou confier ${clientName(b)}` : `Déplacer ${clientName(b)}`} subtitle={b.service_name} onClose={onClose} footer={
      <div className="space-y-2">
        {error && <Alert kind={error.force ? "warning" : "error"}>{error.text}{error.force && <button type="button" className="ml-1 font-semibold underline" onClick={() => submit(true)}>Placer quand même</button>}</Alert>}
        <Button size="lg" className="w-full" loading={busy} disabled={!moved && who === (b.resource_id ?? "")} onClick={() => submit()}>{!moved ? (who === (b.resource_id ?? "") ? "Choisissez une autre heure" : `Confier à ${people.find((r) => r.id === who)?.name ?? "cette personne"}`) : `Déplacer au ${longDay(day)} à ${time}${who !== (b.resource_id ?? "") ? `, avec ${people.find((r) => r.id === who)?.name}` : ""}`}</Button>
      </div>}>
      <div className="space-y-5">
        <p className="text-sm text-ink-muted">Actuellement : {longDay(dayOf(b.starts_at, tz))} à {hm(minutesOf(b.starts_at, tz))}{people.length > 1 && `, avec ${b.resource_name}`}</p>
        {people.length > 1 && <Field label="Avec"><Select value={who} onChange={(e) => { setWho(e.target.value); setError(null); }}>{people.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select></Field>}
        <When day={day} time={time} serviceId={b.service_id} resourceId={who} ignore={b.id} onDay={(d) => { setDay(d); setError(null); }} onTime={(t) => { setTime(t); setError(null); }} />
        {moved && <Checkbox checked={notify} onChange={(e) => setNotify(e.target.checked)} label="Prévenir le client par e-mail" description="Si vous avez son adresse. Son rappel suit automatiquement la nouvelle heure." />}
      </div>
    </Sheet>
  );
}
