"use client";
// Les missions : ce qui est prévu, ce qui est fait, ce qui attend un accord. Chaque état vient du serveur.
import { Check, Circle, CircleSlash2, FileText, ListChecks, LoaderCircle, RotateCcw, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ago } from "@/components/shell/ActivityList";
import { Alert, Badge, Button, Card, EmptyState, Skeleton, cx, useToast, type BadgeTone } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { announce, useVeanio } from "@/lib/veanio";
import type { Row, Talk } from "./conversation";

type Step = { key: string; label: string; state: "attente" | "cours" | "fait" | "echec" | "passe"; detail: string };
export type Mission = { id: string; kind: string; goal: string; status: string; label: string; steps: Step[]; result: string | null; at: string; people: { name: string; channel: "sms" | "email"; text: string }[]; tasks: { title: string; why: string }[]; files: Row[]; summary: string | null; can_retry: boolean };
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const TONE: Record<string, BadgeTone> = { termine: "good", echec: "bad", validation: "warning", annule: "neutral" };
const OPEN = ["execution", "verification", "analyse", "planification", "attente"];

export function useMissions() {
  const [list, setList] = useState<Mission[] | null>(null), [late, setLate] = useState(false);
  const load = useCallback(() => api<{ ready: boolean; missions: Mission[] }>("/assistant/missions").then((d) => { setList(d.missions); setLate(!d.ready); }).catch(() => setList((l) => l ?? [])), []);
  useEffect(() => { load(); }, [load]);
  // Une mission en cours se suit de près ; sinon, rien n'est redemandé pour rien.
  const busy = !!list?.some((m) => OPEN.includes(m.status));
  useEffect(() => { if (!busy) return; const t = setInterval(() => { if (!document.hidden) load(); }, 4000); return () => clearInterval(t); }, [busy, load]);
  useVeanio(load);
  return { list, load, late };
}

const Mark = ({ s }: { s: Step["state"] }) => s === "fait" ? <span className="grid h-6 w-6 place-items-center rounded-full bg-success text-white"><Check aria-hidden className="h-3.5 w-3.5" /></span> : s === "echec" ? <span className="grid h-6 w-6 place-items-center rounded-full bg-danger text-white"><X aria-hidden className="h-3.5 w-3.5" /></span>
  : s === "cours" ? <span className="grid h-6 w-6 place-items-center rounded-full bg-signal-soft text-signal-strong"><LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /></span> : s === "passe" ? <span className="grid h-6 w-6 place-items-center text-ink-subtle"><CircleSlash2 aria-hidden className="h-5 w-5" /></span>
  : <span className="grid h-6 w-6 place-items-center text-line-strong"><Circle aria-hidden className="h-5 w-5" /></span>;
const SAID: Record<Step["state"], string> = { fait: "Fait", echec: "Pas abouti", cours: "En cours", passe: "Non fait", attente: "À venir" };

export function Missions({ talk, wanted }: { talk: Talk; wanted: string | null }) {
  const { list, load, late } = useMissions();
  if (!list) return <Skeleton className="h-72" />;
  if (late) return <Alert kind="info">Les missions seront disponibles dans quelques minutes (mise à jour en cours).</Alert>;
  return (
    <div className="space-y-4">
      <p className="text-ink-muted">Donnez-moi plusieurs choses à la suite. Je prépare tout, vous validez une fois, puis je vérifie ce qui est vraiment parti.</p>
      <ul className="flex flex-wrap gap-2">{["Gère mes appels manqués", "Ferme le 2 janvier, puis ajoute une tâche : prévenir l'équipe"].map((x) => <li key={x}><button type="button" disabled={talk.busy} onClick={() => talk.ask(x)} className="press min-h-11 rounded-full border border-line-strong bg-surface px-4 text-left text-sm font-medium disabled:opacity-60">{x}</button></li>)}</ul>
      {list.length === 0 ? <EmptyState icon={<ListChecks className="h-8 w-8" />} title="Aucune mission pour l'instant">Écrivez-la en bas de l&apos;écran, ou dites-la.</EmptyState>
        : <ul className="space-y-4">{list.map((m) => <li key={m.id}><One m={m} open={m.id === wanted || m.status === "validation"} onChange={load} talk={talk} /></li>)}</ul>}
    </div>
  );
}

function One({ m, open: first, onChange, talk }: { m: Mission; open: boolean; onChange: () => void; talk: Talk }) {
  const toast = useToast(), [open, setOpen] = useState(first), [out, setOut] = useState<number[]>([]), [busy, setBusy] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (first) setOpen(true); }, [first]);
  const act = async (what: "confirm" | "cancel" | "retry") => {
    setBusy(true);
    try {
      const r = await api<{ result?: string; text?: string; actions?: [] }>(`/assistant/missions/${m.id}/${what}`, { method: "POST", body: what === "confirm" ? { skip: out } : undefined });
      if (what === "retry") { talk.reopen({ id: m.id, question: "Reprends cette mission", at: "", text: r.text ?? "", actions: r.actions }); toast("Étapes restantes préparées"); } else { talk.mark(m.id, { state: what === "confirm" ? "done" : "cancelled" }); toast(what === "confirm" ? r.result ?? "Mission lancée" : "Mission abandonnée"); announce(); }
    } catch (e) { if (what === "confirm") talk.mark(m.id, { state: "failed", error: errorMessage(e) }); toast(errorMessage(e), "error"); }
    onChange(); setBusy(false);
  };
  const done = m.steps.filter((s) => s.state === "fait").length;
  return (
    <Card className={cx(m.status === "validation" && "border border-signal/50")}>
      <div ref={box}>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="press-soft flex w-full items-start gap-3 text-left">
          <span className="min-w-0 flex-1"><span className="block break-words font-semibold leading-snug">{m.goal}</span><span className="mt-1 block text-sm text-ink-muted">{m.result ?? `${done} étape${done > 1 ? "s" : ""} sur ${m.steps.length}.`} <span className="whitespace-nowrap">{cap(ago(m.at))}</span></span></span>
          <Badge tone={TONE[m.status] ?? "info"} dot>{m.label}</Badge>
        </button>
        {open && (
          <div className="fade-in mt-4 border-t border-line pt-4">
            <ol className="space-y-3">{m.steps.map((s) => (
              <li key={s.key} className="flex gap-3"><Mark s={s.state} /><p className="min-w-0 flex-1 text-sm"><span className={cx("block break-words font-medium", s.state === "passe" && "text-ink-muted")}>{s.label}</span><span className="block break-words text-ink-muted"><span className="sr-only">{SAID[s.state]}. </span>{s.detail}</span></p></li>))}</ol>
            {m.people.length > 0 && <div className="mt-5"><p className="mb-2 text-sm font-semibold">Messages prêts</p><ul className="space-y-2">{m.people.map((p, i) => { const off = out.includes(i); return (
              <li key={i}><label className={cx("flex cursor-pointer gap-3 rounded-control bg-sunken px-4 py-3 text-sm", off && "opacity-55")}><input type="checkbox" checked={!off} onChange={() => setOut(off ? out.filter((x) => x !== i) : [...out, i])} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-ink)]" /><span className="min-w-0"><span className="block font-medium">{p.channel === "sms" ? "SMS" : "E-mail"} à {p.name}</span><span className="block break-words text-ink-muted">{p.text}</span></span></label></li>); })}</ul></div>}
            {m.tasks.length > 0 && <div className="mt-4"><p className="mb-2 text-sm font-semibold">À faire vous-même, ajouté à vos tâches</p><ul className="space-y-1.5 text-sm">{m.tasks.map((x, i) => <li key={i}>{x.title} <span className="text-ink-muted">({x.why})</span></li>)}</ul></div>}
            {m.files.length > 0 && <ul className="mt-4 divide-y divide-line rounded-control bg-sunken px-4">{m.files.map((f, i) => <li key={i} className="flex gap-3 py-3 text-sm"><FileText aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" /><span className="min-w-0"><span className="block break-words font-medium">{f.title}</span><span className="block break-words text-ink-muted">{f.sub}</span></span></li>)}</ul>}
            {m.status === "validation" && <div className="mt-5 flex flex-wrap gap-2"><Button size="sm" loading={busy} disabled={m.people.length > 0 && out.length === m.people.length && !m.tasks.length} onClick={() => act("confirm")}>Valider la mission</Button><Button size="sm" variant="secondary" disabled={busy} onClick={() => act("cancel")}>Abandonner</Button></div>}
            {m.can_retry && <Button size="sm" variant="secondary" className="mt-5" loading={busy} icon={<RotateCcw className="h-4 w-4" />} onClick={() => act("retry")}>Préparer les étapes restantes</Button>}
          </div>)}
      </div>
    </Card>
  );
}
