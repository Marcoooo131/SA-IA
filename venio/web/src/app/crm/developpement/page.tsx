"use client";
// Développement : idées, priorités et avancement. Les cartes qui rapportent le plus pour le moins de travail passent devant.
import { ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { PageTitle, useStaff } from "@/components/crm/CrmShell";
import { TaskSheet, type TaskDraft, newTask, taskBody } from "@/components/pilot/TaskSheet";
import { NotReady, useLoad } from "@/components/pilot/common";
import { Alert, Badge, Button, Tabs, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { type Member, TASK_KIND, TASK_STATUS, type Task, type TaskStatus, dayShort } from "@/lib/pilot";
import { PageSkeleton } from "@/components/motion";

type Data = { ready: boolean; today: string; tasks: Task[]; team: Member[] };
const ORDER: TaskStatus[] = ["idea", "todo", "doing", "done"];
const NEXT: Partial<Record<TaskStatus, [TaskStatus, string]>> = { idea: ["todo", "Retenir"], todo: ["doing", "Commencer"], doing: ["done", "Mis en ligne"] };
const IMPACT = ["", "faible", "moyen", "fort"], EFFORT = ["", "petit", "moyen", "gros"];

export default function DevPage() {
  const staff = useStaff(), toast = useToast();
  const { data: d, error, load } = useLoad<Data>("/crm/pilotage/taches?zone=dev");
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const [tab, setTab] = useState<TaskStatus>("todo");
  if (error) return <Alert>{error}</Alert>;
  if (!d) return <PageSkeleton />;
  if (!d.ready) return <><PageTitle title="Développement" /><NotReady /></>;
  const move = async (t: Task, status: TaskStatus) => { try { await api(`/crm/pilotage/taches/${t.id}`, { method: "PUT", body: { ...taskBody(t), status } }); toast(TASK_STATUS[status]); await load(); } catch (e) { toast(errorMessage(e), "error"); } };
  const col = (s: TaskStatus) => { const l = d.tasks.filter((t) => t.status === s); return s === "done" ? l.sort((a, b) => (b.done_at ?? "").localeCompare(a.done_at ?? "")).slice(0, 15) : l; };
  return (
    <div className="space-y-5">
      <PageTitle title="Développement" sub="En haut de chaque colonne : le plus utile pour le moins de travail." action={staff.can.edit && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setDraft(newTask({ status: tab === "done" ? "todo" : tab }))}>Ajouter une carte</Button>} />
      <div className="lg:hidden"><Tabs label="Colonnes" value={tab} onChange={setTab} items={ORDER.map((s) => ({ value: s, label: TASK_STATUS[s], count: col(s).length }))} /></div>
      <div className="grid items-start gap-4 lg:grid-cols-4">{ORDER.map((s) => (
        <section key={s} aria-label={TASK_STATUS[s]} className={cx("rounded-card bg-sunken/60 lg:block lg:p-3", tab !== s && "hidden")}>
          <h2 className="mb-3 hidden items-center justify-between px-1 text-sm font-semibold lg:flex">{TASK_STATUS[s]}<span className="tabular font-normal text-ink-muted">{col(s).length}</span></h2>
          {col(s).length === 0 ? <p className="px-1 py-4 text-sm text-ink-muted">{s === "idea" ? "Notez ici les idées de l'équipe et des clients." : s === "doing" ? "Rien en cours." : "Vide."}</p>
            : <ul className="space-y-2.5">{col(s).map((t) => (
              <li key={t.id} className="rounded-control border border-line bg-surface p-3">
                <button type="button" onClick={() => setDraft(t)} className="w-full text-left"><span className="block font-medium leading-snug hover:underline">{t.title}</span>
                  <span className="mt-2 flex flex-wrap items-center gap-1.5"><Badge tone={TASK_KIND[t.kind].tone}>{TASK_KIND[t.kind].label}</Badge>{t.due_on && s !== "done" && <Badge tone={t.due_on < d.today ? "bad" : "neutral"}>{dayShort(t.due_on)}</Badge>}</span>
                  <span className="mt-2 block text-xs text-ink-muted">Intérêt {IMPACT[t.impact]}, travail {EFFORT[t.effort]}{t.assignee && `, ${t.assignee}`}</span>
                  {t.requested_by && <span className="mt-0.5 block text-xs text-ink-muted">Demandé par {t.requested_by}</span>}</button>
                {staff.can.edit && NEXT[s] && <button type="button" onClick={() => move(t, NEXT[s]![0])} className="mt-2.5 inline-flex min-h-9 items-center gap-0.5 text-sm font-medium text-signal-strong hover:underline">{NEXT[s]![1]}<ChevronRight aria-hidden className="h-4 w-4" /></button>}
              </li>))}</ul>}
        </section>))}</div>
      {draft && <TaskSheet draft={draft} team={d.team} onClose={() => setDraft(null)} onDone={(m) => { setDraft(null); toast(m); load(); }} />}
    </div>
  );
}
