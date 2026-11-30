import { CATEGORIES, CATEGORY_LABELS, type Category, type Project } from './types';

export interface CategoryLine {
  category: Category;
  label: string;
  planned: number;
  paid: number;
  upcoming: number;
  committed: number;
  over: boolean;
}

export type AlertLevel = 'danger' | 'warning';
export interface BudgetAlert {
  level: AlertLevel;
  message: string;
}

export interface BudgetSummary {
  total: number;
  paid: number;
  upcoming: number;
  committed: number; // payé + à venir
  remaining: number; // total − engagé (peut être négatif)
  usedPercent: number;
  plannedSum: number;
  categories: CategoryLine[];
  alerts: BudgetAlert[];
}

/** Seuil à partir duquel on prévient que le budget est presque consommé. */
export const WARNING_RATIO = 0.9;

export function summarize(project: Pick<Project, 'budgetTotal' | 'planned' | 'expenses'>): BudgetSummary {
  const total = project.budgetTotal;
  let paid = 0;
  let upcoming = 0;
  const byCat = new Map<Category, { paid: number; upcoming: number }>();
  for (const e of project.expenses) {
    const slot = byCat.get(e.category) ?? { paid: 0, upcoming: 0 };
    if (e.status === 'paid') {
      paid += e.amount;
      slot.paid += e.amount;
    } else {
      upcoming += e.amount;
      slot.upcoming += e.amount;
    }
    byCat.set(e.category, slot);
  }
  const committed = paid + upcoming;

  const categories: CategoryLine[] = CATEGORIES.map((category) => {
    const s = byCat.get(category) ?? { paid: 0, upcoming: 0 };
    const planned = project.planned[category] ?? 0;
    const c = s.paid + s.upcoming;
    return {
      category,
      label: CATEGORY_LABELS[category],
      planned,
      paid: s.paid,
      upcoming: s.upcoming,
      committed: c,
      over: planned > 0 && c > planned,
    };
  });
  const plannedSum = categories.reduce((n, c) => n + c.planned, 0);

  const alerts: BudgetAlert[] = [];
  if (total > 0 && committed > total) {
    alerts.push({ level: 'danger', message: `Budget dépassé de ${formatEuros(committed - total)}.` });
  } else if (total > 0 && committed >= total * WARNING_RATIO) {
    alerts.push({
      level: 'warning',
      message: `${Math.round((committed / total) * 100)} % du budget est déjà engagé.`,
    });
  }
  if (total > 0 && plannedSum > total) {
    alerts.push({
      level: 'warning',
      message: `Les enveloppes prévues (${formatEuros(plannedSum)}) dépassent le budget total.`,
    });
  }
  for (const c of categories) {
    if (c.over) {
      alerts.push({
        level: 'warning',
        message: `${c.label} : ${formatEuros(c.committed - c.planned)} au-dessus de l'enveloppe prévue.`,
      });
    }
  }

  return {
    total,
    paid,
    upcoming,
    committed,
    remaining: total - committed,
    usedPercent: total > 0 ? Math.round((committed / total) * 100) : 0,
    plannedSum,
    categories,
    alerts,
  };
}

const euroFmt = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

export function formatEuros(cents: number): string {
  // Espace fine insécable remplacée par une espace insécable classique (rendu homogène sur mobile)
  return euroFmt.format(cents / 100).replace(/ /g, ' ');
}

/**
 * Lit un montant saisi « à la française » : « 1 234,50 », « 1234.5 », « 12 000 € ».
 * Renvoie des centimes, ou null si la saisie n'est pas un montant positif valide.
 */
export function parseEuros(input: string): number | null {
  const cleaned = input.replace(/[\s  €]/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}
