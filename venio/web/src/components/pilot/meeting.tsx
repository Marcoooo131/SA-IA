"use client";
// Blocs de la synthèse, communs à la page et au mode réunion.
import { CircleAlert, CircleCheck, CircleDot } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert, Button, Checkbox, Textarea, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { type Task, type Week, amount, dayShort } from "@/lib/pilot";
import { type TaskDraft, taskBody } from "./TaskSheet";
import { Delta, Figure } from "./common";

export function Numbers({ d, big }: { d: Week; big?: boolean }) {
  return <section aria-label="Chiffres de la semaine"><p className="mb-3 text-sm text-ink-muted">Les écarts comparent à la semaine d&apos;avant.</p><div className={cx("grid grid-cols-2 gap-3 lg:grid-cols-4", big && "md:gap-5 [&_p.tabular]:md:text-4xl")}>{d.numbers.map((x) => (
    <Figure key={x.key} label={x.label} value={amount(x.value, x.unit)}><Delta value={x.value} previous={x.previous} unit={x.unit} down={x.key === "cancellations"} /></Figure>))}</div></section>;
}

const TONE = { good: [CircleCheck, "text-success"], bad: [CircleAlert, "text-danger"], todo: [CircleDot, "text-warning"] } as const;
const WORD = { good: "Bonne nouvelle", bad: "Problème", todo: "À décider" };
export function Highlights({ d, big, onLeave }: { d: Week; big?: boolean; onLeave?: () => void }) {
  return <ul className={cx("divide-y divide-line", big ? "text-lg md:text-xl" : "-my-1")}>{(["bad", "todo", "good"] as const).flatMap((t) => d.highlights.filter((h) => h.tone === t)).map((h) => { const [Icon, color] = TONE[h.tone]; return (
    <li key={h.text}><Link href={h.href} onClick={onLeave} className="flex gap-3 py-2.5 hover:underline"><Icon aria-label={WORD[h.tone]} className={cx("mt-0.5 shrink-0", big ? "h-6 w-6" : "h-5 w-5", color)} /><span>{h.text}</span></Link></li>); })}</ul>;
}

export function Actions({ d, canEdit, reload, onOpen }: { d: Week; canEdit: boolean; reload: () => Promise<unknown>; onOpen: (t: TaskDraft) => void }) {
  const toast = useToast();
  const toggle = async (t: Task) => { try { await api(`/crm/pilotage/taches/${t.id}`, { method: "PUT", body: { ...taskBody(t), status: t.status === "done" ? "todo" : "done" } }); await reload(); } catch (e) { toast(errorMessage(e), "error"); } };
  if (!d.actions.length) return <p className="text-sm text-ink-muted">Aucune action. Ce que vous décidez ici reste affiché de semaine en semaine tant que ce n&apos;est pas fait.</p>;
  return <ul className="-my-1 divide-y divide-line">{d.actions.map((t) => { const late = t.status !== "done" && !!t.due_on && t.due_on < d.today; return (
    <li key={t.id} className="flex items-start justify-between gap-3 py-2.5"><Checkbox checked={t.status === "done"} disabled={!canEdit} onChange={() => toggle(t)} label={<span className={cx(t.status === "done" && "text-ink-muted line-through")}>{t.title}</span>}
      description={(t.assignee || t.due_on) ? <span className={cx(late && "font-medium text-danger")}>{[t.assignee, t.due_on && `${late ? "en retard, prévu" : "pour"} le ${dayShort(t.due_on)}`].filter(Boolean).join(", ")}</span> : undefined} />
      {canEdit && <button type="button" onClick={() => onOpen(t)} className="shrink-0 py-0.5 text-sm text-ink-muted underline underline-offset-2 print:hidden">Modifier</button>}</li>); })}</ul>;
}

export function Notes({ d, canEdit, onSaved, rows = 6 }: { d: Week; canEdit: boolean; onSaved?: () => void; rows?: number }) {
  const [text, setText] = useState(d.meeting.notes);
  const [saved, setSaved] = useState(d.meeting.notes);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Notes enregistrées ailleurs (mode réunion, autre appareil) : reprises tant que rien n'est en cours de frappe ici.
  useEffect(() => { setText((t) => (t === saved ? d.meeting.notes : t)); setSaved(d.meeting.notes); }, [d.meeting.notes]);  // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    if (text === saved) return;
    setBusy(true); setError("");
    try { await api(`/crm/pilotage/semaine/${d.week}`, { method: "PUT", body: { notes: text } }); setSaved(text); onSaved?.(); } catch (e) { setError(errorMessage(e)); }
    setBusy(false);
  };
  if (!canEdit) return <p className="whitespace-pre-line text-sm">{text || <span className="text-ink-muted">Pas de notes.</span>}</p>;
  return <div className="space-y-2">{error && <Alert>{error}</Alert>}
    <Textarea aria-label="Notes et décisions" rows={rows} maxLength={8000} value={text} onChange={(e) => setText(e.target.value)} onBlur={save} placeholder="Ce qu'on retient, ce qu'on décide" />
    <div className="flex items-center justify-between text-xs text-ink-muted print:hidden"><span aria-live="polite">{busy ? "Enregistrement…" : text === saved ? (saved ? "Enregistré" : "") : "Non enregistré"}</span>{text !== saved && <Button size="sm" variant="secondary" loading={busy} onClick={save}>Enregistrer</Button>}</div></div>;
}
