"use client";
// Fiche d'une carte de développement ou d'une action de réunion.
import { useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Button, Field, Input, Textarea } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import type { Member, Task } from "@/lib/pilot";
import { AssigneeField, Segmented } from "./common";

export type TaskDraft = Omit<Task, "id" | "assignee" | "done_at"> & { id?: string };
export const newTask = (p: Partial<TaskDraft>): TaskDraft => ({ area: "dev", title: "", details: null, kind: "amelioration", status: "todo", impact: 2, effort: 2, assignee_id: null, due_on: null, ticket_id: null, ...p });
export const taskBody = (t: TaskDraft) => ({ area: t.area, title: t.title, details: t.details || null, kind: t.kind, status: t.status, impact: t.impact, effort: t.effort, assignee_id: t.assignee_id, due_on: t.due_on || null, ticket_id: t.ticket_id });

export function TaskSheet({ draft, team, onClose, onDone }: { draft: TaskDraft; team: Member[]; onClose: () => void; onDone: (msg: string) => void }) {
  const [t, setT] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (p: Partial<TaskDraft>) => setT((x) => ({ ...x, ...p }));
  const dev = t.area === "dev";
  const run = async (method: "POST" | "PUT" | "DELETE") => {
    setBusy(true); setError("");
    try {
      await api(`/crm/pilotage/taches${t.id ? `/${t.id}` : ""}`, { method, body: method === "DELETE" ? undefined : taskBody(t) });
      onDone(method === "DELETE" ? "Supprimé" : "Enregistré");
    } catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  return (
    <Sheet title={t.id ? (dev ? "Modifier la carte" : "Modifier l'action") : dev ? "Nouvelle carte" : "Nouvelle action"} onClose={onClose}
      footer={<div className="space-y-2">{error && <Alert>{error}</Alert>}<Button form="task" type="submit" size="lg" className="w-full" loading={busy}>Enregistrer</Button></div>}>
      <form id="task" className="space-y-5" onSubmit={(e) => { e.preventDefault(); run(t.id ? "PUT" : "POST"); }}>
        <Field label={dev ? "Ce qu'on veut faire" : "Action"}><Input required maxLength={160} value={t.title} onChange={(e) => set({ title: e.target.value })} placeholder={dev ? "Exporter l'agenda en PDF" : "Rappeler les trois essais qui se terminent"} /></Field>
        {dev && <Segmented label="Type" value={t.kind} onChange={(kind) => set({ kind })} options={[["amelioration", "Amélioration"], ["nouveaute", "Nouveauté"], ["bug", "Bug"]]} />}
        <Field label="Précisions" optional><Textarea rows={4} maxLength={4000} value={t.details ?? ""} onChange={(e) => set({ details: e.target.value })} /></Field>
        {dev && <>
          <div><p className="mb-2 text-sm font-medium">Intérêt pour les clients</p><Segmented label="Intérêt" value={t.impact} onChange={(impact) => set({ impact })} options={[[1, "Faible"], [2, "Moyen"], [3, "Fort"]]} /></div>
          <div><p className="mb-2 text-sm font-medium">Travail demandé</p><Segmented label="Travail" value={t.effort} onChange={(effort) => set({ effort })} options={[[1, "Petit"], [2, "Moyen"], [3, "Gros"]]} /></div>
          <div><p className="mb-2 text-sm font-medium">Où en est-on</p><Segmented label="Avancement" value={t.status} onChange={(status) => set({ status })} options={[["idea", "Idée"], ["todo", "À faire"], ["doing", "En cours"], ["done", "En ligne"]]} /></div>
        </>}
        <AssigneeField team={team} value={t.assignee_id} onChange={(assignee_id) => set({ assignee_id })} />
        <Field label="Pour le" optional><Input type="date" value={t.due_on ?? ""} onChange={(e) => set({ due_on: e.target.value || null })} /></Field>
        {t.id && <Button variant="ghost" className="w-full !text-danger" disabled={busy} onClick={() => run("DELETE")}>Supprimer</Button>}
      </form>
    </Sheet>
  );
}
