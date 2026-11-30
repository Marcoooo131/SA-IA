import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { createProject, moveItem, newId } from '../domain/project';
import { projectSchema } from '../domain/schema';
import type { Category, Expense, Project, Room, StepStatus, Task } from '../domain/types';

interface State {
  projects: Project[];
  create: (name: string, budgetCents: number) => string;
  remove: (id: string) => void;
  importProjects: (list: Project[]) => number;
  patch: (id: string, change: Partial<Pick<Project, 'name' | 'budgetTotal' | 'notes'>>) => void;
  setRoom: (id: string, room: Room) => void;
  setPlanned: (id: string, category: Category, cents: number) => void;
  // Étapes
  setStepStatus: (id: string, stepId: string, status: StepStatus) => void;
  renameStep: (id: string, stepId: string, title: string) => void;
  addStep: (id: string, title: string) => void;
  removeStep: (id: string, stepId: string) => void;
  moveStep: (id: string, index: number, delta: -1 | 1) => void;
  // Dépenses
  addExpense: (id: string, e: Omit<Expense, 'id'>) => void;
  removeExpense: (id: string, expenseId: string) => void;
  toggleExpense: (id: string, expenseId: string) => void;
  // Tâches
  addTask: (id: string, title: string, due: string | null) => void;
  toggleTask: (id: string, taskId: string) => void;
  removeTask: (id: string, taskId: string) => void;
}

/** Applique une modification à un projet et met à jour sa date de modification. */
function edit(projects: Project[], id: string, fn: (p: Project) => Project): Project[] {
  return projects.map((p) => (p.id === id ? { ...fn(p), updatedAt: new Date().toISOString() } : p));
}

export const STORAGE_KEY = 'cuisine-premium:v1';

export const useStore = create<State>()(
  persist(
    (set) => ({
      projects: [],
      create: (name, budgetCents) => {
        const p = createProject(name, budgetCents);
        set((s) => ({ projects: [p, ...s.projects] }));
        return p.id;
      },
      remove: (id) => set((s) => ({ projects: s.projects.filter((p) => p.id !== id) })),
      importProjects: (list) => {
        let added = 0;
        set((s) => {
          const ids = new Set(s.projects.map((p) => p.id));
          // Un projet déjà présent (même identifiant) est importé comme copie, jamais écrasé
          const incoming = list.map((p) => {
            added += 1;
            return ids.has(p.id) ? { ...p, id: newId(), name: `${p.name} (copie)` } : p;
          });
          return { projects: [...incoming, ...s.projects] };
        });
        return added;
      },
      patch: (id, change) => set((s) => ({ projects: edit(s.projects, id, (p) => ({ ...p, ...change })) })),
      setRoom: (id, room) => set((s) => ({ projects: edit(s.projects, id, (p) => ({ ...p, room })) })),
      setPlanned: (id, category, cents) =>
        set((s) => ({
          projects: edit(s.projects, id, (p) => {
            const planned = { ...p.planned };
            if (cents > 0) planned[category] = cents;
            else delete planned[category];
            return { ...p, planned };
          }),
        })),

      setStepStatus: (id, stepId, status) =>
        set((s) => ({
          projects: edit(s.projects, id, (p) => {
            let steps = p.steps.map((st) => (st.id === stepId ? { ...st, status } : st));
            // Une seule étape « en cours » à la fois ; terminer l'étape en cours démarre la suivante
            if (status === 'doing') {
              steps = steps.map((st) => (st.id !== stepId && st.status === 'doing' ? { ...st, status: 'todo' } : st));
            }
            if ((status === 'done' || status === 'skipped') && !steps.some((st) => st.status === 'doing')) {
              const next = steps.find((st) => st.status === 'todo');
              if (next) steps = steps.map((st) => (st.id === next.id ? { ...st, status: 'doing' } : st));
            }
            return { ...p, steps };
          }),
        })),
      renameStep: (id, stepId, title) =>
        set((s) => ({
          projects: edit(s.projects, id, (p) => ({
            ...p,
            steps: p.steps.map((st) => (st.id === stepId ? { ...st, title: title.trim() || st.title } : st)),
          })),
        })),
      addStep: (id, title) =>
        set((s) => ({
          projects: edit(s.projects, id, (p) => ({
            ...p,
            steps: [...p.steps, { id: newId(), title: title.trim(), status: 'todo' }],
          })),
        })),
      removeStep: (id, stepId) =>
        set((s) => ({ projects: edit(s.projects, id, (p) => ({ ...p, steps: p.steps.filter((st) => st.id !== stepId) })) })),
      moveStep: (id, index, delta) =>
        set((s) => ({ projects: edit(s.projects, id, (p) => ({ ...p, steps: moveItem(p.steps, index, delta) })) })),

      addExpense: (id, e) =>
        set((s) => ({ projects: edit(s.projects, id, (p) => ({ ...p, expenses: [{ ...e, id: newId() }, ...p.expenses] })) })),
      removeExpense: (id, expenseId) =>
        set((s) => ({
          projects: edit(s.projects, id, (p) => ({ ...p, expenses: p.expenses.filter((e) => e.id !== expenseId) })),
        })),
      toggleExpense: (id, expenseId) =>
        set((s) => ({
          projects: edit(s.projects, id, (p) => ({
            ...p,
            expenses: p.expenses.map((e) =>
              e.id === expenseId ? { ...e, status: e.status === 'paid' ? 'upcoming' : 'paid' } : e,
            ),
          })),
        })),

      addTask: (id, title, due) =>
        set((s) => ({
          projects: edit(s.projects, id, (p) => ({
            ...p,
            tasks: [{ id: newId(), title: title.trim(), due, done: false } satisfies Task, ...p.tasks],
          })),
        })),
      toggleTask: (id, taskId) =>
        set((s) => ({
          projects: edit(s.projects, id, (p) => ({
            ...p,
            tasks: p.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t)),
          })),
        })),
      removeTask: (id, taskId) =>
        set((s) => ({ projects: edit(s.projects, id, (p) => ({ ...p, tasks: p.tasks.filter((t) => t.id !== taskId) })) })),
    }),
    {
      name: STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ projects: s.projects }),
      // Données relues validées : un projet corrompu est écarté plutôt que de casser l'application
      merge: (persisted, current) => {
        const raw = (persisted as { projects?: unknown[] } | undefined)?.projects ?? [];
        const projects = raw.flatMap((p) => {
          const r = projectSchema.safeParse(p);
          return r.success ? [r.data as Project] : [];
        });
        return { ...current, projects };
      },
    },
  ),
);
