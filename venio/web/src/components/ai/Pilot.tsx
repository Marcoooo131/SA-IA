"use client";
// Veanio Autonome, côté écran : ce qu'il a remarqué, les tâches, et les réglages (niveau d'autonomie, mémoire, journal).
// Rien n'est décoratif : chaque bouton appelle le serveur, et seuls les niveaux qui existent vraiment sont proposés.
import { ArrowRight, Check, Copy, Hand, Pause, Phone, Play, Plus, RotateCcw, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Button, Card, IconButton, Skeleton, Tabs, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { announce, useVeanio } from "@/lib/veanio";

type Choice = { level: number; label: string; short: string };
type Level = { key: string; label: string; what: string; level: number; choices: Choice[]; limit: string };
export type Initiative = { id: string; kind: string; label: string; title: string; why: string; level: number; href: string | null; tel: string | null; messages: { name: string; channel: "email" | "sms"; text: string }[]; action: string | null; alone: boolean; verb?: string };
export type Task = { id: string; title: string; due_on: string | null; due_at: string | null; urgent: boolean; done: boolean };
export type PilotState = { ready: false } | { ready: true; pause: boolean; can_set: boolean; by: string | null; initiatives: Initiative[]; tasks: Task[]; levels: Level[] };
type Entry = { id: string; kind: string; label: string; title: string; result: string | null; status: "done" | "undone" | "failed"; auto: boolean; at: string | null; undo: boolean; who: string | null };
type Note = { id: string; text: string; updated_at: string };
const PILOT = "/assistant/pilot";

export function usePilot(every = 120_000) {
  const [state, setState] = useState<PilotState | null>(null);
  const load = useCallback(() => api<PilotState>(PILOT).then(setState).catch(() => setState({ ready: false })), []);
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, every); return () => clearInterval(t); }, [load, every]);
  useVeanio(load);
  return { state, load };
}
/** `call` : qui répond à la place du serveur. Seule la démonstration du site s'en sert. */
export type Pilot = ReturnType<typeof usePilot> & { call?: typeof api };

const VERB: Record<string, string> = { automatisation: "Envoyer", creneau: "Envoyer", relance: "Envoyer", reponse: "Envoyer", bilan: "Marquer « terminé »", tache: "Remettre à aujourd'hui", avis: "Publier la réponse", conge: "Accepter", tampon: "Ajouter les tampons" };

export function Noticed({ pilot, className }: { pilot: Pilot; className?: string }) {
  const s = pilot.state;
  if (!s?.ready || s.pause || !s.initiatives.length) return null;
  return (
    <section aria-labelledby="remarque" className={className}>
      <h2 id="remarque" className="mb-3 text-lg font-semibold">{s.initiatives.length > 1 ? `J'ai remarqué ${s.initiatives.length} choses` : "J'ai remarqué une chose"}</h2>
      <ul className="space-y-3">{s.initiatives.map((i) => <li key={i.id}><Proposal i={i} onChange={pilot.load} call={pilot.call ?? api} /></li>)}</ul>
    </section>
  );
}

function Proposal({ i, onChange, call }: { i: Initiative; onChange: () => void; call: typeof api }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false), [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const go = async (what: "confirm" | "cancel") => {
    setBusy(true);
    try { const r = await call<{ result?: string }>(`${PILOT}/initiatives/${i.id}/${what}`, { method: "POST" }); if (what === "confirm") { setResult({ ok: true, text: r.result ?? "C'est fait." }); setTimeout(() => { onChange(); announce(); }, 3500); } else onChange(); }
    catch (e) { setResult({ ok: false, text: errorMessage(e) }); }
    setBusy(false);
  };
  const copy = async () => { try { await navigator.clipboard.writeText(i.messages[0].text); toast("Texte copié"); } catch { toast("Copie impossible", "error"); } };
  if (result) return <Card className="fade-in flex items-center gap-3"><span className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-full", result.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")}>{result.ok ? <Check aria-hidden className="h-5 w-5" /> : <X aria-hidden className="h-5 w-5" />}</span><p role="status">{result.text}</p></Card>;
  return (
    <Card>
      <p className="font-semibold leading-snug">{i.title}</p>
      {i.why && <p className="mt-1 text-sm text-ink-muted">{i.why}</p>}
      {i.messages.length > 0 && <div className="mt-3 rounded-control bg-sunken px-4 py-3 text-sm"><p className="font-medium">{i.messages[0].channel === "sms" ? "SMS" : "E-mail"} à {i.messages.map((m) => m.name).join(", ")}</p><p className="mt-1 break-words text-ink-muted">{i.messages[0].text}</p></div>}
      {i.action && !i.messages.length && !i.alone && ["avis", "conge"].includes(i.kind) && <p className="mt-3 break-words rounded-control bg-sunken px-4 py-3 text-sm text-ink-muted">{i.action}</p>}
      {i.alone ? <p className="mt-3 text-sm text-ink-muted">Je m&apos;en occupe dans les dix minutes, entre 8&nbsp;h et 20&nbsp;h.</p> : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {i.action && !i.alone && <Button size="sm" loading={busy} onClick={() => go("confirm")}>{i.verb ?? VERB[i.kind] ?? "Confirmer"}</Button>}
        {i.tel && <a href={`tel:${i.tel}`} className="press inline-flex min-h-9 items-center gap-2 rounded-control bg-ink px-4 text-sm font-medium text-white"><Phone aria-hidden className="h-4 w-4" />Appeler</a>}
        {!i.action && i.messages.length > 0 && <Button size="sm" variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={copy}>Copier le texte</Button>}
        {i.href && <Link href={i.href} className="press inline-flex min-h-9 items-center rounded-control border border-line-strong px-4 text-sm font-medium">Voir</Link>}
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => go("cancel")}>{i.action ? "Non merci" : "C'est vu"}</Button>
      </div>
    </Card>
  );
}

const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function due(t: Task): { text: string; late: boolean } {
  if (!t.due_on) return { text: "Sans date", late: false };
  const now = new Date(), today = day(now), tomorrow = day(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)), at = t.due_at ? ` à ${t.due_at}` : "";
  if (t.due_on === today) return { text: `Aujourd'hui${at}`, late: false };
  if (t.due_on === tomorrow) return { text: `Demain${at}`, late: false };
  const label = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" }).format(new Date(`${t.due_on}T12:00`));
  return t.due_on < today ? { text: `En retard, ${label}`, late: true } : { text: `${label}${at}`, late: false };
}

export function Tasks({ pilot, className }: { pilot: Pilot; className?: string }) {
  const toast = useToast(), s = pilot.state, call = pilot.call ?? api;
  const [title, setTitle] = useState(""), [when, setWhen] = useState("");
  if (!s?.ready) return null;
  const act = async (f: () => Promise<unknown>) => { try { await f(); await pilot.load(); } catch (e) { toast(errorMessage(e), "error"); } };
  const add = (e: FormEvent) => { e.preventDefault(); const t = title.trim(); if (!t) return; setTitle(""); act(() => call(`${PILOT}/tasks`, { method: "POST", body: { title: t, due_on: when || null } })); };
  return (
    <section aria-labelledby="taches" className={className}>
      <h2 id="taches" className="mb-3 text-lg font-semibold">Mes tâches</h2>
      <Card className="!p-0">
        <ul className="divide-y divide-line">{s.tasks.map((t) => { const d = due(t); return (
          <li key={t.id} className="flex items-center gap-1 pl-2 pr-2">
            <button type="button" role="checkbox" aria-checked={t.done} aria-label={t.title} onClick={() => act(() => call(`${PILOT}/tasks/${t.id}`, { method: "PATCH", body: { done: !t.done } }))} className="press grid h-12 w-12 shrink-0 place-items-center"><span className={cx("grid h-6 w-6 place-items-center rounded-full border-2", t.done ? "border-success bg-success text-white" : "border-line-strong")}>{t.done && <Check aria-hidden className="h-4 w-4" />}</span></button>
            <span className="min-w-0 flex-1 py-3"><span className={cx("block break-words", t.done && "text-ink-muted line-through")}>{t.title}</span><span className={cx("text-sm", d.late && !t.done ? "font-medium text-danger" : "text-ink-muted")}>{d.text}{t.urgent && ", urgente"}</span></span>
            <IconButton label={`Supprimer « ${t.title} »`} onClick={() => act(() => call(`${PILOT}/tasks/${t.id}`, { method: "DELETE" }))}><Trash2 aria-hidden className="h-4 w-4" /></IconButton>
          </li>); })}
          <li><form onSubmit={add} className="flex flex-wrap items-center gap-2 p-3">
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} aria-label="Nouvelle tâche" placeholder="Rappeler le fournisseur" className="h-11 min-w-0 flex-1 basis-44 rounded-control bg-sunken px-4 placeholder:text-ink-subtle" />
            <input type="date" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Pour quand" className="h-11 rounded-control bg-sunken px-3 text-sm" />
            <button type="submit" disabled={!title.trim()} aria-label="Ajouter la tâche" className="press grid h-11 w-11 place-items-center rounded-control bg-ink text-white disabled:opacity-40"><Plus aria-hidden className="h-5 w-5" /></button>
          </form></li></ul>
      </Card>
    </section>
  );
}

export function PilotSheet({ pilot, first = "autonomie", onClose }: { pilot: Pilot; first?: string; onClose: () => void }) {
  const [tab, setTab] = useState(first);
  return (
    <Sheet title="Autonomie et mémoire" subtitle="Vous décidez de ce que Veanio fait, et de ce qu'il retient" onClose={onClose}>
      <Tabs label="Réglages de Veanio" value={tab} onChange={setTab} items={[{ value: "autonomie", label: "Autonomie" }, { value: "memoire", label: "Mémoire" }, { value: "journal", label: "Journal" }]} />
      <div className="mt-5">{tab === "autonomie" ? <Levels pilot={pilot} /> : tab === "memoire" ? <Memory /> : <Journal onUndo={pilot.load} />}</div>
    </Sheet>
  );
}

function Levels({ pilot }: { pilot: Pilot }) {
  const toast = useToast(), s = pilot.state;
  if (!s) return <Skeleton className="h-64" />;
  if (!s.ready) return <Alert kind="info">Cette partie sera disponible dans quelques minutes (mise à jour en cours).</Alert>;
  const send = async (path: string, body: object, said: string) => { try { await api(`${PILOT}/${path}`, { method: "PUT", body }); await pilot.load(); toast(said); } catch (e) { toast(errorMessage(e), "error"); } };
  return (
    <div className="space-y-5">
      <Card className={cx("flex flex-wrap items-center gap-3", s.pause && "border border-signal/50")}>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-signal-soft text-signal-strong">{s.pause ? <Hand aria-hidden className="h-5 w-5" /> : <Play aria-hidden className="h-5 w-5" />}</span>
        <p className="min-w-0 flex-1 basis-40"><span className="block font-semibold">{s.pause ? "Veanio est en pause" : "Veanio est actif"}</span><span className="text-sm text-ink-muted">{s.pause ? "Il n'observe rien et ne fait rien seul." : "Il regarde votre activité toutes les dix minutes."}</span></p>
        <Button size="sm" variant={s.pause ? "primary" : "secondary"} icon={s.pause ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />} onClick={() => send("pause", { pause: !s.pause }, s.pause ? "Veanio reprend" : "Tout est arrêté")}>{s.pause ? "Relancer" : "Tout arrêter"}</Button>
      </Card>
      {!s.can_set && <p className="text-sm text-ink-muted">Seul un responsable peut changer ces réglages.</p>}
      <p className="text-sm text-ink-muted">«&nbsp;Demande&nbsp;» : il prépare et attend votre oui. «&nbsp;Fait seul&nbsp;» : entre 8&nbsp;h et 20&nbsp;h, 20 actions par jour au plus, avec {s.by ? `l'autorisation de ${s.by}` : "votre autorisation"}. Tout est noté dans le journal, et ce qui peut l&apos;être s&apos;annule.</p>
      <ul className="space-y-5">{s.levels.map((l) => (
        <li key={l.key}>
          <p className="font-semibold">{l.label}</p><p className="mb-2.5 text-sm text-ink-muted">{l.what}</p>
          <div role="radiogroup" aria-label={l.label} className="flex flex-wrap gap-1.5">{l.choices.map((c) => <button key={c.level} type="button" role="radio" aria-checked={c.level === l.level} disabled={!s.can_set} title={c.label} onClick={() => c.level !== l.level && send("levels", { key: l.key, level: c.level }, `${l.label} : ${c.label.toLowerCase()}`)}
            className={cx("press min-h-11 rounded-full border px-4 text-sm font-medium disabled:opacity-60", c.level === l.level ? "border-ink bg-ink text-white" : "border-line-strong bg-surface")}>{c.short}</button>)}</div>
          {l.limit && <p className="mt-2 text-sm text-ink-muted">{l.limit}</p>}
        </li>))}</ul>
    </div>
  );
}

function Memory() {
  const toast = useToast();
  const [notes, setNotes] = useState<Note[] | null>(null), [text, setText] = useState(""), [edit, setEdit] = useState<Note | null>(null);
  const load = useCallback(() => api<Note[]>(`${PILOT}/memory`).then(setNotes).catch((e) => { setNotes([]); toast(errorMessage(e), "error"); }), [toast]);
  useEffect(() => { load(); }, [load]);
  const act = async (f: () => Promise<unknown>) => { try { await f(); await load(); } catch (e) { toast(errorMessage(e), "error"); } };
  const save = (e: FormEvent) => { e.preventDefault(); const t = text.trim(); if (t.length < 2) return; const id = edit?.id; setText(""); setEdit(null); act(() => (id ? api(`${PILOT}/memory/${id}`, { method: "PUT", body: { text: t } }) : api(`${PILOT}/memory`, { method: "POST", body: { text: t } }))); };
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted">Ce que vous lui avez demandé de retenir, dans vos mots. Vous seul le voyez. N&apos;y mettez pas d&apos;information de santé ni de mot de passe.</p>
      <form onSubmit={save} className="flex gap-2"><input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} aria-label={edit ? "Corriger la note" : "Nouvelle note"} placeholder="Je ne travaille pas le mercredi" className="h-11 min-w-0 flex-1 rounded-control bg-sunken px-4 placeholder:text-ink-subtle" /><Button type="submit" disabled={text.trim().length < 2}>{edit ? "Corriger" : "Retenir"}</Button></form>
      {!notes ? <Skeleton className="h-32" /> : notes.length === 0 ? <p className="text-ink-muted">Rien en mémoire. Vous pouvez aussi dire «&nbsp;Retiens que…&nbsp;».</p> : (
        <ul className="divide-y divide-line">{notes.map((n) => <li key={n.id} className="flex items-center gap-2 py-1"><button type="button" onClick={() => { setEdit(n); setText(n.text); }} className="press-soft min-h-11 min-w-0 flex-1 py-2 text-left">{n.text}</button><IconButton label={`Oublier « ${n.text} »`} onClick={() => act(() => api(`${PILOT}/memory/${n.id}`, { method: "DELETE" }))}><Trash2 aria-hidden className="h-4 w-4" /></IconButton></li>)}</ul>)}
    </div>
  );
}

function Journal({ onUndo }: { onUndo: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<Entry[] | null>(null);
  const load = useCallback(() => api<Entry[]>(`${PILOT}/journal`).then(setRows).catch((e) => { setRows([]); toast(errorMessage(e), "error"); }), [toast]);
  useEffect(() => { load(); }, [load]);
  const back = async (r: Entry) => { try { const x = await api<{ result: string }>(`${PILOT}/initiatives/${r.id}/undo`, { method: "POST" }); toast(x.result); await load(); onUndo(); } catch (e) { toast(errorMessage(e), "error"); } };
  if (!rows) return <Skeleton className="h-48" />;
  if (!rows.length) return <p className="text-ink-muted">Rien pour l&apos;instant. Chaque action de Veanio sera notée ici, avec son résultat.</p>;
  return (
    <ol className="relative space-y-5 border-l-2 border-line pl-5">{rows.map((r) => (
      <li key={`${r.kind}${r.id}`} className="relative">
        <span aria-hidden className={cx("absolute -left-[27px] top-1.5 h-3 w-3 rounded-full border-2 border-paper", r.status === "failed" ? "bg-danger" : r.status === "undone" ? "bg-line-strong" : r.auto ? "bg-signal" : "bg-ink")} />
        <p className={cx("break-words", r.status === "undone" && "text-ink-muted")}>{r.result ?? r.title}</p>
        <p className="text-sm text-ink-muted">{r.at && new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(r.at))}, {r.status === "failed" ? "pas abouti" : r.status === "undone" ? "annulé" : r.auto ? `fait seul, autorisé par ${r.who ?? "un responsable"}` : `avec l'accord de ${r.who ?? "l'équipe"}`}</p>
        {r.undo && <Button size="sm" variant="ghost" className="-ml-3 mt-1" icon={<RotateCcw className="h-4 w-4" />} onClick={() => back(r)}>Annuler cette action</Button>}
      </li>))}</ol>
  );
}

/** Sur l'accueil : la chose la plus utile à savoir, en une ligne. */
export function PilotTeaser() {
  const { state: s } = usePilot();
  if (!s?.ready || s.pause || !s.initiatives.length) return null;
  const n = s.initiatives.length;
  return (
    <Link href="/app/assistant" className="press-soft night fade-in flex items-center gap-4 rounded-card px-5 py-4 text-white shadow-card">
      <span aria-hidden className="h-3 w-3 shrink-0 rounded-full bg-signal" />
      <span className="min-w-0 flex-1"><span className="block text-sm text-white/75">Veanio a remarqué {n > 1 ? `${n} choses` : "une chose"}</span><span className="line-clamp-2 font-semibold leading-snug">{s.initiatives[0].title}</span></span>
      <ArrowRight aria-hidden className="h-5 w-5 shrink-0 text-white/70" />
    </Link>
  );
}
