"use client";
// Mes autres agendas : bloquer les créneaux déjà pris ailleurs, et voir Veanio dans son agenda habituel.
import { CalendarPlus, Copy, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { PageSkeleton } from "@/components/motion";
import { ago } from "@/components/shell/ActivityList";
import { Alert, Button, Card, CardHeader, Field, Input, Select, Tabs, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

type Link = { id: string; label: string; resource_id: string; person: string; synced_at: string | null; events: number; error: string | null };
type Data = { links: Link[]; feeds: { resource_id: string | null; person: string | null; created_at: string; used_at: string | null }[]; people: { id: string; name: string }[] };
const STEPS = {
  google: ["Sur un ordinateur, ouvrez Google Agenda.", "À gauche, touchez les trois points à côté de votre agenda, puis « Paramètres et partage ».", "Tout en bas, dans « Intégrer l'agenda », copiez « Adresse secrète au format iCal »."],
  apple: ["Ouvrez l'app Calendrier de votre iPhone.", "Touchez « Calendriers » puis le « i » à côté de votre agenda iCloud.", "Activez « Calendrier public », puis « Partager le lien » et copiez-le. Attention : toute personne qui a ce lien peut lire l'agenda."],
  outlook: ["Ouvrez Outlook sur le web, puis Paramètres, Calendrier, « Calendriers partagés ».", "Dans « Publier un calendrier », choisissez l'agenda et publiez-le.", "Copiez le lien ICS."],
};

export function Calendars() {
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState("");
  const [who, setWho] = useState("");
  const [url, setUrl] = useState("");
  const load = useCallback(() => api<Data>("/calendars").then(setD).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);
  const act = async (name: string, fn: () => Promise<unknown>, done?: string) => { setBusy(name); setError(""); try { await fn(); if (done) toast(done); await load(); } catch (e) { setError(errorMessage(e)); } setBusy(""); };
  if (!d) return error ? <Alert>{error}</Alert> : <PageSkeleton rows={3} />;
  const feed = d.feeds.find((f) => (f.resource_id ?? "") === who);
  return (
    <div className="space-y-5">
      {error && <Alert>{error}</Alert>}
      <Card><CardHeader title="Bloquer les créneaux pris ailleurs" description="Un rendez-vous dans votre agenda Google, Apple ou Outlook ferme le créneau sur Veanio. Seuls les horaires sont lus, jamais le titre." action={<Button size="sm" icon={<CalendarPlus className="h-4 w-4" />} onClick={() => setAdding(true)}>Relier</Button>} />
        {d.links.length === 0 ? <p className="text-sm text-ink-muted">Aucun agenda relié pour l&apos;instant.</p> : <ul className="-my-1 divide-y divide-line">{d.links.map((l) => (
          <li key={l.id} className="flex items-center gap-2 py-3"><div className="min-w-0 flex-1"><p className="truncate font-medium">{l.label}<span className="font-normal text-ink-muted">, {l.person}</span></p><p className={l.error ? "text-sm text-danger" : "text-sm text-ink-muted"}>{l.error ? `Lecture impossible : ${l.error}. Les derniers créneaux connus restent bloqués.` : `${l.events} ${l.events > 1 ? "créneaux bloqués" : "créneau bloqué"}${l.synced_at ? `, relu ${ago(l.synced_at)}` : ""}`}</p></div>
            <button type="button" aria-label={`Relire ${l.label}`} disabled={!!busy} onClick={() => act(l.id, () => api(`/calendars/links/${l.id}/sync`, { method: "POST" }), "Agenda relu")} className="press rounded-control p-2.5 hover:bg-sunken"><RefreshCw aria-hidden className={`h-4 w-4 ${busy === l.id ? "animate-spin" : ""}`} /></button>
            <button type="button" aria-label={`Retirer ${l.label}`} disabled={!!busy} onClick={() => act(`x${l.id}`, () => api(`/calendars/links/${l.id}`, { method: "DELETE" }), "Agenda retiré, ses créneaux sont rouverts")} className="press rounded-control p-2.5 text-danger hover:bg-danger-soft"><Trash2 aria-hidden className="h-4 w-4" /></button></li>))}</ul>}
        <p className="mt-4 text-sm text-ink-muted">Relu toutes les 15 minutes environ. Pour une urgence, bloquez le créneau directement dans Veanio.</p></Card>
      <Card><CardHeader title="Voir Veanio dans mon agenda habituel" description="Une adresse à ajouter dans Google, Apple ou Outlook. Vos rendez-vous s'y affichent, en lecture seule." />
        <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto]"><Field label="Rendez-vous de"><Select value={who} onChange={(e) => { setWho(e.target.value); setUrl(""); }}><option value="">Toute l&apos;équipe</option>{d.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
          <Button variant="secondary" loading={busy === "feed"} onClick={() => act("feed", async () => setUrl((await api<{ url: string }>("/calendars/feeds", { method: "POST", body: { resource_id: who || null } })).url))}>{feed ? "Créer une nouvelle adresse" : "Créer l'adresse"}</Button></div>
        {url ? <div className="mt-4 space-y-3"><div className="flex gap-2"><Input readOnly value={url} aria-label="Adresse de l'agenda" onFocus={(e) => e.target.select()} /><Button variant="secondary" aria-label="Copier l'adresse" onClick={() => navigator.clipboard.writeText(url).then(() => toast("Adresse copiée")).catch(() => {})}><Copy aria-hidden className="h-4 w-4" /></Button></div>
          <Alert kind="warning">Copiez-la maintenant : elle ne sera plus affichée. Gardez-la pour vous, elle donne accès aux rendez-vous.</Alert>
          <p className="text-sm text-ink-muted">Google Agenda : « Autres agendas », +, « À partir de l&apos;URL ». iPhone : Calendrier, « Ajouter un calendrier », « Ajouter un calendrier avec abonnement ». Google peut mettre plusieurs heures à se mettre à jour.</p></div>
          : feed && <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-muted">Adresse active{feed.used_at ? `, lue ${ago(feed.used_at)}` : ", pas encore utilisée"}. <button type="button" className="underline" onClick={() => act("rm", () => api(`/calendars/feeds${who ? `?resource_id=${who}` : ""}`, { method: "DELETE" }), "Adresse désactivée")}>Désactiver</button></p>}</Card>
      {adding && <AddLink people={d.people} onClose={() => setAdding(false)} onDone={() => { setAdding(false); load(); }} />}
    </div>
  );
}

function AddLink({ people, onClose, onDone }: { people: Data["people"]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [kind, setKind] = useState<keyof typeof STEPS>("google");
  const [f, setF] = useState({ url: "", label: "Agenda personnel", resource_id: people[0]?.id ?? "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setError(""); try { await api("/calendars/links", { method: "POST", body: f }); toast("Agenda relié"); onDone(); } catch (err) { setError(errorMessage(err)); setBusy(false); } };
  return (
    <Sheet guard title="Relier un agenda" onClose={onClose}><form onSubmit={save} className="space-y-5">
      <Tabs label="Type d'agenda" value={kind} onChange={setKind} items={[{ value: "google", label: "Google" }, { value: "apple", label: "Apple" }, { value: "outlook", label: "Outlook" }]} />
      <ol className="space-y-3 text-sm">{STEPS[kind].map((s, i) => <li key={s} className="flex gap-3"><span className="tabular grid h-6 w-6 shrink-0 place-items-center rounded-full bg-sunken text-xs font-semibold">{i + 1}</span>{s}</li>)}</ol>
      {error && <Alert>{error}</Alert>}
      <Field label="Collez l'adresse ici"><Input required value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://…" autoComplete="off" /></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Nom"><Input required maxLength={60} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field><Field label="Agenda de"><Select value={f.resource_id} onChange={(e) => setF({ ...f, resource_id: e.target.value })}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field></div>
      <Button type="submit" loading={busy}>Relier cet agenda</Button>
    </form></Sheet>
  );
}
