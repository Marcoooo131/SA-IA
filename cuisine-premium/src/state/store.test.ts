import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from './store';

const get = () => useStore.getState();
const project = (id: string) => get().projects.find((p) => p.id === id)!;

describe('store', () => {
  beforeEach(() => useStore.setState({ projects: [] }));

  it('terminer l’étape en cours démarre la suivante, une seule étape en cours', () => {
    const id = get().create('A', 0);
    const [s0, s1, s2] = project(id).steps;
    get().setStepStatus(id, s0!.id, 'done');
    expect(project(id).steps[1]?.status).toBe('doing');
    get().setStepStatus(id, s2!.id, 'doing');
    expect(project(id).steps.filter((s) => s.status === 'doing').map((s) => s.id)).toEqual([s2!.id]);
    expect(project(id).steps[1]?.id).toBe(s1!.id);
    expect(project(id).steps[1]?.status).toBe('todo');
  });

  it('enveloppe à zéro = supprimée', () => {
    const id = get().create('A', 0);
    get().setPlanned(id, 'pose', 50_000);
    expect(project(id).planned.pose).toBe(50_000);
    get().setPlanned(id, 'pose', 0);
    expect('pose' in project(id).planned).toBe(false);
  });

  it('un import n’écrase jamais un projet existant', () => {
    const id = get().create('Cuisine', 0);
    const copy = structuredClone(project(id));
    expect(get().importProjects([copy])).toBe(1);
    expect(get().projects).toHaveLength(2);
    expect(get().projects.filter((p) => p.id === id)).toHaveLength(1);
    expect(get().projects.some((p) => p.name === 'Cuisine (copie)')).toBe(true);
  });

  it('renommer une étape avec un titre vide garde l’ancien titre', () => {
    const id = get().create('A', 0);
    const s = project(id).steps[0]!;
    get().renameStep(id, s.id, '   ');
    expect(project(id).steps[0]?.title).toBe(s.title);
  });
});
