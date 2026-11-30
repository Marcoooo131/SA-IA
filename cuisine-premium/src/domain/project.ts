import type { Project, Step } from './types';

export const DEFAULT_STEPS = [
  'Inspiration',
  'Mesures',
  'Conception',
  'Budget',
  'Recherche de fournisseurs',
  'Comparaison des devis',
  'Commande',
  'Préparation',
  'Travaux',
  'Montage',
  'Finitions',
  'Projet terminé',
] as const;

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function createProject(name: string, budgetTotal: number, now: Date = new Date()): Project {
  const iso = now.toISOString();
  const steps: Step[] = DEFAULT_STEPS.map((title, i) => ({
    id: newId(),
    title,
    status: i === 0 ? 'doing' : 'todo',
  }));
  return {
    id: newId(),
    name: name.trim() || 'Ma cuisine',
    createdAt: iso,
    updatedAt: iso,
    budgetTotal: Math.max(0, Math.round(budgetTotal)),
    planned: {},
    steps,
    expenses: [],
    tasks: [],
    room: { lengthCm: null, widthCm: null, heightCm: null },
    notes: '',
  };
}

export interface Progress {
  done: number;
  total: number;
  percent: number;
  current: Step | null;
}

/** Les étapes « sans objet » comptent comme franchies : elles ne bloquent pas la progression. */
export function progress(steps: Step[]): Progress {
  const total = steps.length;
  const done = steps.filter((s) => s.status === 'done' || s.status === 'skipped').length;
  const current =
    steps.find((s) => s.status === 'doing') ?? steps.find((s) => s.status === 'todo') ?? null;
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100), current };
}

export function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return list;
  const copy = list.slice();
  const [item] = copy.splice(index, 1);
  copy.splice(target, 0, item as T);
  return copy;
}
