import type { Task } from './types';

export function todayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return todayIso(new Date(y, m - 1, d + days));
}

export type TaskState = 'done' | 'overdue' | 'soon' | 'later' | 'undated';

/** « soon » = échéance dans les 7 prochains jours (aujourd'hui compris). */
export function taskState(task: Task, today: string): TaskState {
  if (task.done) return 'done';
  if (!task.due) return 'undated';
  if (task.due < today) return 'overdue';
  if (task.due <= addDays(today, 7)) return 'soon';
  return 'later';
}

const ORDER: Record<TaskState, number> = { overdue: 0, soon: 1, later: 2, undated: 3, done: 4 };

/** Tri : en retard, puis bientôt, puis plus tard (par date), sans date, terminées. */
export function sortTasks(tasks: Task[], today: string): Task[] {
  return tasks.slice().sort((a, b) => {
    const d = ORDER[taskState(a, today)] - ORDER[taskState(b, today)];
    if (d !== 0) return d;
    if (a.due && b.due && a.due !== b.due) return a.due < b.due ? -1 : 1;
    return 0;
  });
}

export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}
