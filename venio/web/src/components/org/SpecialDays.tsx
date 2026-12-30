"use client";
// Horaires exceptionnels : ouvrir un dimanche, finir plus tard, faire une demi-journée. Ils remplacent ceux du jour.
import { CalendarPlus, Plus, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Button, Card, CardHeader, Field, Input, Select, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useVeanio } from "@/lib/veanio";
import { withBase } from "@/lib/routes";

type Range = { start: string; end: string };
type Special = { day: string; resource_id: string | null; person: string | null; note: string | null; ranges: Range[] };
const label = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const hour = (t: string) => t.replace(":00", " h").replace(":", " h ").replace(/^0/, "");

export function SpecialDays({ people }: { people: { id: string; name: string }[] }) {
  const toast = useToast();
  const [list, setList] = useState<Special[] | null>(null);   // reste vide tant que la base n'a pas reçu la mise à jour : rien ne s'affiche
  const [edit, setEdit] = useState<Special | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<Special[]>("/settings/special-days").then(setList).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  useVeanio(load);
  if (!list) return null;
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try { await api("/settings/special-days", { method: "POST", body: { day: edit!.day, resource_id: edit!.resource_id, note: edit!.note, ranges: edit!.ranges } }); toast("Horaires enregistrés, vos clients peuvent réserver"); setEdit(null); await load(); }
    catch (err) { setError(errorMessage(err)); }
    setBusy(false);
  };
  const remove = async (s: Special) => { try { await api(`/settings/special-days/${s.day}${s.resource_id ? `?resource_id=${s.resource_id}` : ""}`, { method: "DELETE" }); toast("Horaires habituels rétablis"); await load(); } catch (e) { toast(errorMessage(e), "error"); } };
  const set = (p: Partial<Special>) => setEdit((x) => x && { ...x, ...p });
  const range = (i: number, p: Partial<Range>) => set({ ranges: edit!.ranges.map((r, k) => (k === i ? { ...r, ...p } : r)) });
  return (
    <Card>
      <CardHeader title="Horaires exceptionnels" description="Ouvrir un dimanche, finir plus tard un soir… Pour ce jour-là, ils remplacent vos horaires habituels, même si c'est férié."
        action={<Button size="sm" icon={<CalendarPlus className="h-4 w-4" />} onClick={() => { setError(""); setEdit({ day: "", resource_id: null, person: null, note: "", ranges: [{ start: "09:00", end: "12:00" }] }); }}>Ajouter</Button>} />
      {list.length === 0 ? <p className="text-sm text-ink-muted">Aucun jour particulier prévu. Pour fermer un jour, <a className="underline" href={withBase("/app/parametres?onglet=absences")}>bloquez une période</a>.</p> : (
        <ul className="-my-1 divide-y divide-line">{list.map((s) => (
          <li key={`${s.day}${s.resource_id}`} className="flex items-center gap-2 py-3"><button type="button" onClick={() => { setError(""); setEdit(s); }} className="press-soft min-w-0 flex-1 text-left"><span className="block font-medium first-letter:uppercase">{label(s.day)}</span><span className="block text-sm text-ink-muted">{s.ranges.map((r) => `${hour(r.start)} à ${hour(r.end)}`).join(", ")}, {s.person ?? "toute l'équipe"}{s.note && `. ${s.note}`}</span></button>
            <button type="button" aria-label={`Revenir aux horaires habituels le ${label(s.day)}`} onClick={() => remove(s)} className="press rounded-control p-2.5 text-danger hover:bg-danger-soft"><Trash2 aria-hidden className="h-4 w-4" /></button></li>))}</ul>)}
      {edit && <Sheet guard title="Horaires exceptionnels" subtitle="Ce jour-là seulement" onClose={() => setEdit(null)}><form onSubmit={save} className="space-y-5">
        {error && <Alert>{error}</Alert>}
        <Field label="Jour"><Input required type="date" min={new Date().toISOString().slice(0, 10)} value={edit.day} onChange={(e) => set({ day: e.target.value })} /></Field>
        {people.length > 1 && <Field label="Pour"><Select value={edit.resource_id ?? ""} onChange={(e) => set({ resource_id: e.target.value || null })}><option value="">Toute l&apos;équipe</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>}
        <fieldset className="space-y-3"><legend className="mb-1.5 text-sm font-medium">Ouvert</legend>{edit.ranges.map((r, i) => (
          <div key={i} className="flex items-center gap-2"><Input required type="time" aria-label={`Début de la plage ${i + 1}`} value={r.start} onChange={(e) => range(i, { start: e.target.value })} /><span className="text-ink-muted">à</span><Input required type="time" aria-label={`Fin de la plage ${i + 1}`} value={r.end} onChange={(e) => range(i, { end: e.target.value })} />
            {edit.ranges.length > 1 && <button type="button" aria-label={`Retirer la plage ${i + 1}`} onClick={() => set({ ranges: edit.ranges.filter((_, k) => k !== i) })} className="press rounded-control p-2.5 hover:bg-sunken"><X aria-hidden className="h-4 w-4" /></button>}</div>))}
          {edit.ranges.length < 3 && <Button size="sm" variant="ghost" icon={<Plus className="h-4 w-4" />} onClick={() => set({ ranges: [...edit.ranges, { start: "14:00", end: "18:00" }] })}>Ajouter une plage</Button>}</fieldset>
        <Field label="Pour quoi ?" optional hint="Visible par votre équipe."><Input maxLength={120} value={edit.note ?? ""} onChange={(e) => set({ note: e.target.value })} placeholder="Marché de Noël" /></Field>
        <Button type="submit" loading={busy}>Enregistrer</Button>
      </form></Sheet>}
    </Card>
  );
}
