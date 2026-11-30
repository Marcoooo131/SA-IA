import { describe, expect, it } from 'vitest';
import { createProject, moveItem, progress, DEFAULT_STEPS } from './project';
import { formatEuros, parseEuros, summarize } from './budget';
import { addDays, sortTasks, taskState } from './tasks';
import { makeBackup, parseBackup } from './schema';
import type { Expense, Task } from './types';

const exp = (p: Partial<Expense>): Expense => ({
  id: Math.random().toString(),
  label: 'x',
  category: 'meubles',
  amount: 0,
  date: '2026-12-01',
  supplier: '',
  status: 'paid',
  ...p,
});

describe('projet', () => {
  it('crée 12 étapes, la première en cours', () => {
    const p = createProject('  ', 1_500_000);
    expect(p.name).toBe('Ma cuisine');
    expect(p.steps).toHaveLength(DEFAULT_STEPS.length);
    expect(p.steps[0]?.status).toBe('doing');
    expect(p.budgetTotal).toBe(1_500_000);
  });

  it('calcule la progression en comptant les étapes sans objet', () => {
    const p = createProject('A', 0);
    p.steps[0]!.status = 'done';
    p.steps[1]!.status = 'skipped';
    const r = progress(p.steps);
    expect(r.done).toBe(2);
    expect(r.percent).toBe(17);
    expect(r.current?.title).toBe('Conception');
  });

  it('progression vide et projet terminé', () => {
    expect(progress([]).percent).toBe(0);
    const p = createProject('A', 0);
    p.steps.forEach((s) => (s.status = 'done'));
    expect(progress(p.steps)).toMatchObject({ percent: 100, current: null });
  });

  it('déplace un élément sans sortir des bornes', () => {
    expect(moveItem([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moveItem([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(moveItem([1, 2, 3], 2, 1)).toEqual([1, 2, 3]);
  });
});

describe('budget', () => {
  it('sépare payé et à venir, calcule le reste', () => {
    const s = summarize({
      budgetTotal: 1_000_000,
      planned: { meubles: 400_000 },
      expenses: [exp({ amount: 300_000 }), exp({ amount: 150_000, status: 'upcoming' })],
    });
    expect(s.paid).toBe(300_000);
    expect(s.upcoming).toBe(150_000);
    expect(s.remaining).toBe(550_000);
    expect(s.usedPercent).toBe(45);
    expect(s.categories.find((c) => c.category === 'meubles')).toMatchObject({ committed: 450_000, over: true });
    expect(s.alerts.map((a) => a.level)).toEqual(['warning']);
  });

  it('alerte en cas de dépassement et à 90 %', () => {
    const over = summarize({ budgetTotal: 100_000, planned: {}, expenses: [exp({ amount: 120_000 })] });
    expect(over.alerts[0]).toMatchObject({ level: 'danger' });
    expect(over.remaining).toBe(-20_000);
    const near = summarize({ budgetTotal: 100_000, planned: {}, expenses: [exp({ amount: 90_000 })] });
    expect(near.alerts[0]?.level).toBe('warning');
    const fine = summarize({ budgetTotal: 100_000, planned: {}, expenses: [exp({ amount: 89_999 })] });
    expect(fine.alerts).toHaveLength(0);
  });

  it('signale des enveloppes supérieures au budget', () => {
    const s = summarize({ budgetTotal: 100_000, planned: { meubles: 80_000, pose: 40_000 }, expenses: [] });
    expect(s.plannedSum).toBe(120_000);
    expect(s.alerts.some((a) => a.message.includes('enveloppes'))).toBe(true);
  });

  it('budget à zéro : aucune division par zéro', () => {
    const s = summarize({ budgetTotal: 0, planned: {}, expenses: [exp({ amount: 5000 })] });
    expect(s.usedPercent).toBe(0);
    expect(s.alerts).toHaveLength(0);
  });

  it('lit et formate les montants français', () => {
    expect(parseEuros('1 234,50')).toBe(123_450);
    expect(parseEuros('12 000 €')).toBe(1_200_000);
    expect(parseEuros('99.9')).toBe(9_990);
    expect(parseEuros('-5')).toBeNull();
    expect(parseEuros('abc')).toBeNull();
    expect(parseEuros('1,234')).toBeNull();
    expect(formatEuros(123_450)).toBe('1 234,50 €');
  });
});

describe('tâches', () => {
  const today = '2026-11-30';
  const t = (p: Partial<Task>): Task => ({ id: Math.random().toString(), title: 't', due: null, done: false, ...p });

  it('classe les échéances', () => {
    expect(taskState(t({ due: '2026-11-29' }), today)).toBe('overdue');
    expect(taskState(t({ due: today }), today)).toBe('soon');
    expect(taskState(t({ due: '2026-12-07' }), today)).toBe('soon');
    expect(taskState(t({ due: '2026-12-08' }), today)).toBe('later');
    expect(taskState(t({}), today)).toBe('undated');
    expect(taskState(t({ due: '2020-01-01', done: true }), today)).toBe('done');
  });

  it('ajoute des jours en franchissant les mois', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('trie : retard, bientôt, plus tard, sans date, terminées', () => {
    const list = [
      t({ title: 'fait', done: true }),
      t({ title: 'sans' }),
      t({ title: 'tard', due: '2027-01-10' }),
      t({ title: 'retard', due: '2026-11-01' }),
      t({ title: 'bientot', due: '2026-12-02' }),
    ];
    expect(sortTasks(list, today).map((x) => x.title)).toEqual(['retard', 'bientot', 'tard', 'sans', 'fait']);
  });
});

describe('sauvegarde', () => {
  it('fait un aller-retour export / import', () => {
    const p = createProject('Cuisine', 1_000_000);
    p.expenses.push(exp({ amount: 1234 }));
    const r = parseBackup(JSON.stringify(makeBackup([p])));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.projects[0]?.expenses[0]?.amount).toBe(1234);
  });

  it('refuse un fichier invalide ou piégé', () => {
    expect(parseBackup('pas du json').ok).toBe(false);
    expect(parseBackup(JSON.stringify({ format: 'autre' })).ok).toBe(false);
    const p = createProject('C', 0);
    const bad = makeBackup([{ ...p, budgetTotal: -1 }]);
    expect(parseBackup(JSON.stringify(bad)).ok).toBe(false);
  });
});
