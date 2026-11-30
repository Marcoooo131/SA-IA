import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useStore } from '../../state/store';
import { formatDate, sortTasks, taskState, todayIso, type TaskState } from '../../domain/tasks';
import type { Project } from '../../domain/types';
import { Button, Card, Empty, Field, IconButton, Input, Mono } from '../../ui/kit';

const BADGE: Record<TaskState, { label: string; cls: string } | null> = {
  overdue: { label: 'En retard', cls: 'bg-danger/10 text-danger' },
  soon: { label: 'Cette semaine', cls: 'bg-ocre/10 text-ocre' },
  later: null,
  undated: null,
  done: null,
};

export function TasksTab({ project }: { project: Project }) {
  const add = useStore((s) => s.addTask);
  const toggle = useStore((s) => s.toggleTask);
  const remove = useStore((s) => s.removeTask);
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const today = todayIso();
  const tasks = sortTasks(project.tasks, today);
  const open = tasks.filter((t) => !t.done).length;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    add(project.id, title, /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null);
    setTitle('');
    setDue('');
  }

  return (
    <div className="space-y-4">
      <Card>
        <form onSubmit={onSubmit} className="space-y-3">
          <h2 className="text-lg font-bold">Nouvelle tâche</h2>
          <Field label="Quoi ?">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Rendez-vous cuisiniste, livraison, électricien…" maxLength={160} />
          </Field>
          <Field label="Échéance (facultatif)">
            <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
          <Button type="submit" disabled={!title.trim()}>
            <Plus aria-hidden className="size-5" /> Ajouter
          </Button>
        </form>
      </Card>

      {tasks.length === 0 ? (
        <Empty title="Aucune tâche">Notez rendez-vous, livraisons et interventions pour ne rien oublier.</Empty>
      ) : (
        <Card className="p-2 sm:p-3">
          <h2 className="px-2 pt-2 text-lg font-bold">
            Tâches <span className="font-sans text-base font-normal text-pierre">· {open} à faire</span>
          </h2>
          <ul className="divide-y divide-sable-dark">
            {tasks.map((t) => {
              const state = taskState(t, today);
              const badge = BADGE[state];
              return (
                <li key={t.id} className="flex items-center gap-3 px-2 py-2">
                  <input
                    id={`task-${t.id}`}
                    type="checkbox"
                    checked={t.done}
                    onChange={() => toggle(project.id, t.id)}
                    className="size-6 shrink-0 accent-[#4F7A3A]"
                  />
                  <label htmlFor={`task-${t.id}`} className="min-w-0 flex-1 py-1">
                    <span className={`block ${t.done ? 'text-pierre line-through' : ''}`}>{t.title}</span>
                    {(t.due || badge) && (
                      <span className="mt-0.5 flex flex-wrap items-center gap-2 text-sm">
                        {t.due && <Mono className={state === 'overdue' ? 'text-danger' : 'text-pierre'}>{formatDate(t.due)}</Mono>}
                        {badge && <span className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold uppercase ${badge.cls}`}>{badge.label}</span>}
                      </span>
                    )}
                  </label>
                  <IconButton label={`Supprimer la tâche ${t.title}`} className="hover:text-danger" onClick={() => remove(project.id, t.id)}>
                    <Trash2 className="size-5" />
                  </IconButton>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
