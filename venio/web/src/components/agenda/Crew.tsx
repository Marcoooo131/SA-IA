"use client";
// Un rendez-vous à plusieurs : qui vient en plus. Leur agenda est pris au même moment, et suit le rendez-vous s'il bouge.
import { Users } from "lucide-react";
import { useState } from "react";
import { Alert, Button, Checkbox, useToast } from "@/components/ui";
import type { Detail, Resource } from "@/lib/agenda";
import { ApiError, api, errorMessage } from "@/lib/api";

export function CrewPicker({ title, people, value, onChange, disabled }: { title: string; people: { id: string; name: string }[]; value: string[]; onChange: (ids: string[]) => void; disabled?: boolean }) {
  if (!people.length) return null;
  return (
    <fieldset className="space-y-2.5" disabled={disabled}>
      <legend className="mb-2 text-sm font-semibold">{title}</legend>
      <div className="grid gap-2.5 sm:grid-cols-2">{people.map((r) => <Checkbox key={r.id} label={r.name} checked={value.includes(r.id)} onChange={(e) => onChange(e.target.checked ? [...value, r.id] : value.filter((i) => i !== r.id))} />)}</div>
    </fieldset>
  );
}

export function Crew({ d, resources, onChanged }: { d: Detail; resources: Resource[]; onChanged: () => Promise<unknown> | void }) {
  const toast = useToast(), now = (d.people ?? []).map((x) => x.id), others = resources.filter((r) => r.is_active && r.id !== d.resource_id);
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState<{ text: string; ids: string[]; force: boolean } | null>(null);
  if (!others.length || d.status !== "confirmed") return d.people?.length ? <p className="text-sm text-ink-muted">Avec aussi {d.people.map((x) => x.name).join(", ")}</p> : null;
  const save = async (ids: string[], force = false) => {
    setBusy(true); setError(null);
    try { await api(`/agenda/bookings/${d.id}/equipe`, { method: "PUT", body: { people: ids, force } }); await onChanged(); toast("Équipe du rendez-vous enregistrée."); }
    catch (e) { setError({ text: errorMessage(e), ids, force: e instanceof ApiError && !!e.extra.forceable }); }
    setBusy(false);
  };
  return (
    <section className="space-y-2">
      {error && <Alert kind={error.force ? "warning" : "error"}>{error.text}{error.force && <button type="button" className="ml-1 min-h-11 font-semibold underline" onClick={() => save(error.ids, true)}>Ajouter quand même</button>}</Alert>}
      {open || now.length > 0 ? <CrewPicker title="Viennent aussi" people={others} value={now} onChange={(ids) => save(ids)} disabled={busy} />
        : <Button size="sm" variant="secondary" className="min-h-11" icon={<Users className="h-4 w-4" />} onClick={() => setOpen(true)}>Ajouter quelqu&apos;un de l&apos;équipe</Button>}
    </section>
  );
}
