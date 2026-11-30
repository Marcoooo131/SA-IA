// Modèle métier de l'espace projet. Montants en centimes (entiers) pour éviter les erreurs d'arrondi.

export type StepStatus = 'todo' | 'doing' | 'done' | 'skipped';

export interface Step {
  id: string;
  title: string;
  status: StepStatus;
}

export const CATEGORIES = [
  'meubles',
  'facades',
  'plan',
  'electromenager',
  'evier',
  'eclairage',
  'travaux',
  'pose',
  'livraison',
  'divers',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  meubles: 'Meubles et caissons',
  facades: 'Façades et poignées',
  plan: 'Plan de travail et crédence',
  electromenager: 'Électroménager',
  evier: 'Évier et robinetterie',
  eclairage: 'Éclairage',
  travaux: 'Travaux (élec., plomberie, murs, sol)',
  pose: 'Pose et montage',
  livraison: 'Livraison',
  divers: 'Divers',
};

export type ExpenseStatus = 'paid' | 'upcoming';

export interface Expense {
  id: string;
  label: string;
  category: Category;
  amount: number; // centimes
  date: string; // AAAA-MM-JJ
  supplier: string;
  status: ExpenseStatus;
}

export interface Task {
  id: string;
  title: string;
  due: string | null; // AAAA-MM-JJ
  done: boolean;
}

export interface Room {
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
}

export interface Project {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  budgetTotal: number; // centimes
  planned: Partial<Record<Category, number>>; // enveloppe prévue par catégorie (centimes)
  steps: Step[];
  expenses: Expense[];
  tasks: Task[];
  room: Room;
  notes: string;
}
