"use client";
// Les automatisations : créées en une phrase, essayées à blanc, mises en pause ou supprimées ici.
import { FlaskConical, Repeat, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ago } from "@/components/shell/ActivityList";
import { Alert, Badge, Button, Card, ConfirmDialog, EmptyState, IconButton, Skeleton, Switch, Toggle, cx, useToast, type BadgeTone } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { announce, useVeanio } from "@/lib/veanio";
import type { Row, Talk } from "./conversation";

type Rule = { id: string; name: string; when: string; what: string; active: boolean; alone: boolean; can_alone: boolean; why_not: string | null; runs: number; last: string | null };
type Run = { id: string; name: string; title: string; status: "prevu" | "demande" | "cours" | "fait" | "echec" | "ignore"; result: string | null; due_at: string; done_at: string | null };
type Data = { ready: boolean; pause: boolean; can_set: boolean; examples: string[]; events: string[]; automations: Rule[]; runs: Run[] };
const RUN: Record<Run["status"], [string, BadgeTone]> = { prevu: ["Prévu", "info"], demande: ["Attend votre accord", "warning"], cours: ["En cours", "info"], fait: ["Fait", "good"], echec: ["Pas abouti", "bad"], ignore: ["Rien fait", "neutral"] };
const at = (iso: string) => new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export function Automations({ talk }: { talk: Talk }) {
  const toast = useToast(), [d, setD] = useState<Data | null>(null), [error, setError] = useState(""), [drop, setDrop] = useState<Rule | null>(null), [tried, setTried] = useState<Record<string, { text: string; rows: Row[] }>>({});
  const load = useCallback(() => api<Data>("/assistant/automations").then((x) => { setD(x); setError(""); }).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);
  useVeanio(load);
  const act = async (f: () => Promise<unknown>, said?: string) => { try { await f(); await load(); announce(); if (said) toast(said); } catch (e) { toast(errorMessage(e), "error"); } };
  const test = async (r: Rule) => { try { const x = await api<{ text: string; rows: Row[] }>(`/assistant/automations/${r.id}/test`, { method: "POST" }); setTried((t) => ({ ...t, [r.id]: x })); } catch (e) { toast(errorMessage(e), "error"); } };
  if (error) return <Alert>{error}</Alert>;
  if (!d) return <Skeleton className="h-72" />;
  if (!d.ready) return <Alert kind="info">Les automatisations seront disponibles dans quelques minutes (mise à jour en cours).</Alert>;
  return (
    <div className="space-y-5">
      <p className="text-ink-muted">Dites-moi une fois ce que je dois faire à chaque fois. Cela marche aussi quand Veanio est fermé.</p>
      {d.pause && <Alert kind="warning" title="Veanio est en pause">Aucune automatisation ne tourne. Reprenez dans «&nbsp;Autonomie et mémoire&nbsp;».</Alert>}
      <section aria-labelledby="exemples"><h2 id="exemples" className="mb-2.5 font-semibold">Pour commencer</h2>
        <ul className="flex flex-wrap gap-2">{d.examples.map((x) => <li key={x}><button type="button" disabled={talk.busy} onClick={() => talk.ask(x)} className="press min-h-11 rounded-full border border-line-strong bg-surface px-4 py-2 text-left text-sm font-medium disabled:opacity-60">{x}</button></li>)}</ul>
        <p className="mt-3 text-sm text-ink-muted">Je peux réagir quand {d.events.slice(0, -1).join(", ")} ou {d.events[d.events.length - 1]}, et à heure fixe.</p></section>
      {d.automations.length === 0 ? <EmptyState icon={<Repeat className="h-8 w-8" />} title="Aucune automatisation">Touchez un exemple, ou écrivez la vôtre en bas de l&apos;écran.</EmptyState> : (
        <ul className="space-y-4">{d.automations.map((r) => (
          <li key={r.id}><Card>
            <div className="flex items-start gap-3"><div className={cx("min-w-0 flex-1", !r.active && "opacity-60")}><p className="break-words font-semibold leading-snug">{r.when}</p><p className="mt-1 break-words text-sm text-ink-muted">{r.what}</p></div>
              <Toggle checked={r.active} label={r.active ? `Mettre en pause : ${r.name}` : `Remettre en route : ${r.name}`} onChange={(v) => act(() => api(`/assistant/automations/${r.id}`, { method: "PATCH", body: { active: v } }), v ? "Remise en route" : "Mise en pause")} /></div>
            {(r.can_alone || r.why_not) && <div className="mt-4 rounded-control bg-sunken px-4 py-3">{r.can_alone ? <Switch checked={r.alone} disabled={!d.can_set} onChange={(v) => act(() => api(`/assistant/automations/${r.id}`, { method: "PATCH", body: { alone: v } }), v ? "Partira sans vous demander" : "Je vous demanderai avant")} label="Envoyer sans me demander" description={r.alone ? "Le message part tout seul, entre 7 h et 21 h." : "Pour l'instant, je vous montre chaque message avant."} /> : <p className="text-sm text-ink-muted">{r.why_not}</p>}</div>}
            {tried[r.id] && <div role="status" className="fade-in mt-4 rounded-control border border-line px-4 py-3 text-sm"><p className="font-medium">Essai à blanc, rien n&apos;est parti</p><p className="mt-1 break-words text-ink-muted">{tried[r.id].text}</p>{tried[r.id].rows.length > 0 && <ul className="mt-1.5 list-disc pl-5 text-ink-muted">{tried[r.id].rows.map((x, i) => <li key={i}>{x.title}{x.sub && `, ${x.sub}`}</li>)}</ul>}</div>}
            <div className="mt-4 flex flex-wrap items-center gap-2"><Button size="sm" variant="secondary" icon={<FlaskConical className="h-4 w-4" />} onClick={() => test(r)}>Essayer à blanc</Button>
              <span className="flex-1 text-sm text-ink-muted">{r.runs ? `Faite ${r.runs} fois${r.last ? `, ${ago(r.last)}` : ""}` : "Pas encore déclenchée"}</span><IconButton label={`Supprimer : ${r.name}`} onClick={() => setDrop(r)}><Trash2 aria-hidden className="h-4 w-4" /></IconButton></div>
          </Card></li>))}</ul>)}
      {d.runs.length > 0 && <section aria-labelledby="passages"><h2 id="passages" className="mb-3 text-lg font-semibold">Ce qui s&apos;est passé</h2>
        <Card className="!p-0"><ul className="divide-y divide-line">{d.runs.map((r) => <li key={r.id} className="flex items-start gap-3 px-4 py-3"><p className="min-w-0 flex-1 text-sm"><span className="block break-words font-medium">{r.title}</span><span className="block break-words text-ink-muted">{r.result ? `${r.result} ` : ""}{at(r.done_at ?? r.due_at)}</span></p><Badge tone={RUN[r.status][1]}>{RUN[r.status][0]}</Badge></li>)}</ul></Card></section>}
      <ConfirmDialog open={!!drop} safe title="Supprimer cette automatisation ?" confirmLabel="Supprimer" onCancel={() => setDrop(null)} onConfirm={() => { const r = drop!; setDrop(null); act(() => api(`/assistant/automations/${r.id}`, { method: "DELETE" }), "Automatisation supprimée"); }}>{drop?.name}</ConfirmDialog>
    </div>
  );
}
