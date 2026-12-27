"use client";
// Marketing : calendrier des publications et origine des inscriptions.
import { ChevronLeft, ChevronRight, ExternalLink, Film, Lightbulb, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { PageTitle, useStaff } from "@/components/crm/CrmShell";
import { Audience } from "@/components/pilot/Audience";
import { AssigneeField, NotReady, Segmented, useLoad } from "@/components/pilot/common";
import { Alert, Badge, Button, Card, CardHeader, Field, IconButton, Input, Select, Table, Td, Textarea, Th, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { eurExact, monthLabel } from "@/lib/crm";
import { type Acquisition, CHANNELS, CONTENT_STATUS, type Content, IDEAS, type Member, addDays, dayShort, weekday } from "@/lib/pilot";
import { PageSkeleton } from "@/components/motion";

type Data = { ready: boolean; today: string; items: Content[]; team: Member[]; acquisition: Acquisition[] };
type Draft = Omit<Content, "id" | "assignee" | "published_at"> & { id?: string };
const blank = (p: Partial<Draft>): Draft => ({ title: "", channel: "instagram", status: "a_faire", planned_on: null, url: null, notes: null, assignee_id: null, ...p });

export default function MarketingPage() {
  const staff = useStaff(), toast = useToast();
  const { data: d, error, load } = useLoad<Data>("/crm/pilotage/marketing");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [ideas, setIdeas] = useState<number | null>(null);
  const [month, setMonth] = useState("");
  if (error) return <Alert>{error}</Alert>;
  if (!d) return <PageSkeleton />;
  if (!d.ready) return <><PageTitle title="Marketing" /><NotReady /></>;
  const m = month || `${d.today.slice(0, 7)}-01`, edit = staff.can.edit;
  const done = (msg: string) => { setDraft(null); toast(msg); load(); };
  const open = d.items.filter((i) => i.status !== "publie");
  const sunday = addDays(d.today, 6 - weekday(d.today));
  const groups: [string, Content[]][] = [
    ["En retard", open.filter((i) => i.planned_on && i.planned_on < d.today)], ["Cette semaine", open.filter((i) => i.planned_on && i.planned_on >= d.today && i.planned_on <= sunday)],
    ["Plus tard", open.filter((i) => i.planned_on && i.planned_on > sunday)], ["Idées et sans date", open.filter((i) => !i.planned_on)], ["Publié", d.items.filter((i) => i.status === "publie").reverse().slice(0, 8)]];
  const taken = new Set(d.items.map((i) => i.title)), pool = IDEAS.filter(([, t]) => !taken.has(t));
  const shown = ideas === null ? [] : [0, 1, 2].map((k) => pool[(ideas + k) % Math.max(1, pool.length)]).filter((x, i, a) => x && a.indexOf(x) === i);
  const publish = async (i: Content) => {
    try { await api(`/crm/pilotage/contenus/${i.id}`, { method: "PUT", body: { ...i, status: "publie" } }); toast("Publié, bravo"); load(); } catch (e) { toast(errorMessage(e), "error"); }
  };
  return (
    <div className="space-y-6">
      <PageTitle title="Marketing" sub="Qui publie quoi, quand, et ce que ça rapporte." action={edit && <div className="flex flex-wrap gap-2"><Button variant="secondary" icon={<Lightbulb className="h-4 w-4" />} onClick={() => setIdeas(ideas === null ? new Date().getDate() % Math.max(1, pool.length) : ideas + 3)}>{ideas === null ? "Donner des idées" : "D'autres idées"}</Button><Button icon={<Plus className="h-4 w-4" />} onClick={() => setDraft(blank({ planned_on: d.today }))}>Prévoir une publication</Button></div>} />
      {shown.length > 0 && <Card className="border-signal/40 bg-signal-soft/40"><CardHeader title="Trois idées à tourner" action={<Button size="sm" variant="ghost" onClick={() => setIdeas(null)}>Fermer</Button>} />
        <ul className="grid gap-3 md:grid-cols-3">{shown.map(([channel, title]) => <li key={title} className="flex flex-col gap-2 rounded-control border border-line bg-surface p-3"><p className="text-xs text-ink-muted">{CHANNELS[channel]}</p><p className="flex-1 text-sm font-medium">{title}</p><Button size="sm" variant="secondary" onClick={() => setDraft(blank({ channel, title }))}>Ajouter au calendrier</Button></li>)}</ul></Card>}
      <Card className="hidden md:block" padded={false}><Month month={m} today={d.today} items={d.items} onMonth={setMonth} onOpen={(i) => setDraft(i)} onDay={edit ? (planned_on) => setDraft(blank({ planned_on })) : undefined} /></Card>
      <div className="grid items-start gap-4 lg:grid-cols-2">{groups.filter(([, l]) => l.length).map(([title, list]) => (
        <Card key={title}><CardHeader title={title} action={<span className="tabular text-sm text-ink-muted">{list.length}</span>} />
          <ul className="-my-1 divide-y divide-line">{list.map((i) => (
            <li key={i.id} className="flex items-center gap-3 py-2.5"><button type="button" onClick={() => setDraft(i)} className="min-w-0 flex-1 text-left hover:underline"><span className="block font-medium">{i.title}</span>
              <span className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-muted"><Badge tone={title === "En retard" ? "bad" : CONTENT_STATUS[i.status].tone}>{CONTENT_STATUS[i.status].label}</Badge>{CHANNELS[i.channel]}{i.planned_on && i.status !== "publie" && <span>{dayShort(i.planned_on)}</span>}{i.status === "publie" && i.published_at && <span>{dayShort(i.published_at)}</span>}{i.assignee && <span>{i.assignee}</span>}</span></button>
              {i.url && <a href={i.url} target="_blank" rel="noreferrer" aria-label={`Ouvrir ${i.title}`} className="rounded-control p-2 text-ink-muted hover:bg-sunken"><ExternalLink aria-hidden className="h-4 w-4" /></a>}
              {edit && i.status !== "publie" && i.planned_on && i.planned_on <= d.today && <Button size="sm" variant="secondary" onClick={() => publish(i)}>Publié</Button>}</li>))}</ul></Card>))}
        {d.items.length === 0 && <Card><p className="text-sm text-ink-muted">Le calendrier est vide. Prévoyez deux ou trois publications pour la semaine : elles apparaîtront ici et dans la synthèse.</p></Card>}
      </div>
      <Audience />
      <Card><CardHeader title="D'où viennent les inscriptions" description="90 derniers jours. L'origine est la réponse donnée à l'inscription, la dépense vient du budget marketing." />
        {d.acquisition.length === 0 ? <p className="text-sm text-ink-muted">Aucune inscription ni dépense marketing sur la période.</p>
          : <Table><thead><tr><Th>Canal</Th><Th className="text-right">Inscrits</Th><Th className="text-right">Abonnés</Th><Th className="text-right">Dépensé</Th><Th className="text-right">Par inscrit</Th></tr></thead>
            <tbody>{d.acquisition.map((a) => <tr key={a.label}><Td>{a.label}</Td><Td className="text-right font-medium">{a.signups}</Td><Td className="text-right">{a.paying}</Td><Td className="text-right">{a.spent_cents ? eurExact(a.spent_cents) : "—"}</Td><Td className="text-right">{eurExact(a.cost_cents)}</Td></tr>)}</tbody></Table>}
        <p className="mt-3 text-sm text-ink-muted">Astuce : mettez <strong className="break-all text-ink">veanio.fr/inscription?src=tiktok</strong> dans votre bio TikTok, ou <strong className="text-ink">src=instagram</strong> dans celle d&apos;Instagram. La réponse sera déjà cochée.</p></Card>
      {draft && <ContentSheet draft={draft} team={d.team} readOnly={!edit} onClose={() => setDraft(null)} onDone={done} />}
    </div>
  );
}

function Month({ month, today, items, onMonth, onOpen, onDay }: { month: string; today: string; items: Content[]; onMonth: (m: string) => void; onOpen: (i: Content) => void; onDay?: (d: string) => void }) {
  const start = addDays(month, -weekday(month)), next = addDays(month, 32).slice(0, 7);
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i)).filter((d, i) => i < 35 || addDays(start, 35).slice(0, 7) === month.slice(0, 7) || d === "");
  return (
    <div>
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5"><h2 className="font-semibold first-letter:uppercase">{monthLabel(month, true)}</h2><div className="flex gap-1"><IconButton label="Mois précédent" onClick={() => onMonth(`${addDays(month, -2).slice(0, 7)}-01`)}><ChevronLeft className="h-5 w-5" /></IconButton><IconButton label="Mois suivant" onClick={() => onMonth(`${next}-01`)}><ChevronRight className="h-5 w-5" /></IconButton></div></div>
      <div className="grid grid-cols-7 text-center text-xs text-ink-muted">{["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."].map((j) => <span key={j} className="py-2">{j}</span>)}</div>
      <div className="grid grid-cols-7">{days.map((d) => { const list = items.filter((i) => (i.status === "publie" && i.published_at ? i.published_at.slice(0, 10) : i.planned_on) === d); return (
        <div key={d} className={cx("group min-h-24 border-t border-l border-line p-1.5 [&:nth-child(7n+1)]:border-l-0", d.slice(0, 7) !== month.slice(0, 7) && "bg-paper")}>
          <div className="flex items-center justify-between"><span className={cx("tabular grid h-6 min-w-6 place-items-center rounded-full text-xs", d === today ? "bg-ink font-semibold text-white" : "text-ink-muted")}>{Number(d.slice(8))}</span>
            {onDay && <button type="button" aria-label={`Prévoir le ${dayShort(d)}`} onClick={() => onDay(d)} className="rounded p-0.5 text-ink-muted opacity-0 hover:bg-sunken focus-visible:opacity-100 group-hover:opacity-100"><Plus className="h-4 w-4" /></button>}</div>
          <ul className="mt-1 space-y-1">{list.map((i) => <li key={i.id}><button type="button" onClick={() => onOpen(i)} title={i.title} className={cx("w-full truncate rounded px-1.5 py-1 text-left text-xs", i.status === "publie" ? "bg-success-soft text-success" : d < today ? "bg-danger-soft text-danger" : "bg-info-soft text-info")}><strong>{CHANNELS[i.channel]}</strong> {i.title}</button></li>)}</ul>
        </div>); })}</div>
    </div>
  );
}

function ContentSheet({ draft, team, readOnly, onClose, onDone }: { draft: Draft; team: Member[]; readOnly: boolean; onClose: () => void; onDone: (m: string) => void }) {
  const router = useRouter();
  const [c, setC] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (p: Partial<Draft>) => setC((x) => ({ ...x, ...p }));
  const run = async (method: "POST" | "PUT" | "DELETE") => {
    setBusy(true); setError("");
    const body = { title: c.title, channel: c.channel, status: c.status, planned_on: c.planned_on || null, url: c.url || null, notes: c.notes || null, assignee_id: c.assignee_id };
    try { await api(`/crm/pilotage/contenus${c.id ? `/${c.id}` : ""}`, { method, body: method === "DELETE" ? undefined : body }); onDone(method === "DELETE" ? "Supprimé" : "Enregistré"); } catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  return (
    <Sheet title={c.id ? "Publication" : "Prévoir une publication"} onClose={onClose} footer={!readOnly && <div className="space-y-2">{error && <Alert>{error}</Alert>}<Button form="content" type="submit" size="lg" className="w-full" loading={busy}>Enregistrer</Button></div>}>
      <form id="content" className="space-y-5" onSubmit={(e) => { e.preventDefault(); run(c.id ? "PUT" : "POST"); }}>
        <Field label="Sujet"><Input required maxLength={160} value={c.title} onChange={(e) => set({ title: e.target.value })} placeholder="Avant, après : la page d'un salon" /></Field>
        <Field label="Où"><Select value={c.channel} onChange={(e) => set({ channel: e.target.value })}>{Object.entries(CHANNELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Segmented label="Avancement" value={c.status} onChange={(status) => set({ status })} options={[["idee", "Idée"], ["a_faire", "À faire"], ["programme", "Programmé"], ["publie", "Publié"]]} />
        <Field label="Date prévue" optional><Input type="date" value={c.planned_on ?? ""} onChange={(e) => set({ planned_on: e.target.value || null })} /></Field>
        <AssigneeField team={team} value={c.assignee_id} onChange={(assignee_id) => set({ assignee_id })} />
        <Field label="Texte, script, matériel" optional><Textarea rows={5} maxLength={4000} value={c.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} /></Field>
        <Field label="Lien de la publication" optional><Input type="url" maxLength={500} value={c.url ?? ""} onChange={(e) => set({ url: e.target.value })} placeholder="https://" /></Field>
        {c.id && !readOnly && (c.channel === "instagram" || c.channel === "tiktok") && (draft.status === "a_faire" || draft.status === "idee") && <Button type="button" variant="secondary" className="w-full" icon={<Film className="h-4 w-4" />} onClick={() => router.push(`/crm/reseaux?contenu=${c.id}`)}>Préparer la vidéo et le texte</Button>}
        {c.id && !readOnly && <Button variant="ghost" className="w-full !text-danger" disabled={busy} onClick={() => run("DELETE")}>Supprimer</Button>}
      </form>
    </Sheet>
  );
}
