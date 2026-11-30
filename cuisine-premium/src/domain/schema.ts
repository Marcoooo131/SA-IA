import { z } from 'zod';
import { CATEGORIES, type Project } from './types';

// Validation des données relues depuis le stockage local ou un fichier de sauvegarde importé.
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const cents = z.number().int().min(0).max(100_000_000_00);
const category = z.enum(CATEGORIES);

export const projectSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().min(1).max(120),
  createdAt: z.string(),
  updatedAt: z.string(),
  budgetTotal: cents,
  planned: z.partialRecord(category, cents),
  steps: z
    .array(
      z.object({
        id: z.string().min(1),
        title: z.string().min(1).max(80),
        status: z.enum(['todo', 'doing', 'done', 'skipped']),
      }),
    )
    .max(40),
  expenses: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1).max(120),
        category,
        amount: cents,
        date: isoDate,
        supplier: z.string().max(120),
        status: z.enum(['paid', 'upcoming']),
      }),
    )
    .max(2000),
  tasks: z
    .array(
      z.object({
        id: z.string().min(1),
        title: z.string().min(1).max(160),
        due: isoDate.nullable(),
        done: z.boolean(),
      }),
    )
    .max(2000),
  room: z.object({
    lengthCm: z.number().positive().max(10000).nullable(),
    widthCm: z.number().positive().max(10000).nullable(),
    heightCm: z.number().positive().max(1000).nullable(),
  }),
  notes: z.string().max(20000),
});

export const backupSchema = z.object({
  format: z.literal('cuisine-premium-backup'),
  version: z.literal(1),
  exportedAt: z.string(),
  projects: z.array(projectSchema).max(50),
});

export type Backup = z.infer<typeof backupSchema>;

export function makeBackup(projects: Project[], now: Date = new Date()): Backup {
  return { format: 'cuisine-premium-backup', version: 1, exportedAt: now.toISOString(), projects };
}

export function parseBackup(text: string): { ok: true; projects: Project[] } | { ok: false; error: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "Ce fichier n'est pas une sauvegarde lisible." };
  }
  const r = backupSchema.safeParse(data);
  if (!r.success) return { ok: false, error: "Ce fichier n'est pas une sauvegarde de l'Atelier valide." };
  return { ok: true, projects: r.data.projects as Project[] };
}
