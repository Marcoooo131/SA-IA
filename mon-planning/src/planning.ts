import { ajouter, iso, weekend } from './dates';

export type Segment = [debut: number, fin: number, activite: string];
export type Journee = [statut: string, segments: Segment[]];
export type Planning = {
  agents: Record<string, { nom: string; service: string }>;
  types: Journee[];
  jours: Record<string, Record<string, number>>;
  activites: Record<string, string>;
};
export type Demande = { id: string; agent: string; motif: string; debut: string; fin: string; creee: string };

export const MOTIFS = ['Congés', 'RTT', 'Absence', 'Formation'];

export const journee = (p: Planning, agent: string, jour: string): Journee | null => {
  const n = p.jours[jour]?.[agent];
  return n === undefined ? null : p.types[n];
};

export const bornes = (j: Journee | null) => (j && j[1].length ? { debut: j[1][0][0], fin: j[1][j[1].length - 1][1] } : null);
export const pause = (j: Journee | null) => j?.[1].find((s) => s[2] === 'PAUSE') ?? null;

/** Aujourd'hui, demain, puis les prochains jours présents au planning. */
export function joursProposes(p: Planning, agent: string, aujourdhui: string, nombre = 12): string[] {
  const demain = ajouter(aujourdhui, 1);
  const suite = Object.keys(p.jours).filter((d) => d > demain && p.jours[d][agent] !== undefined).sort().slice(0, nombre);
  return [aujourdhui, demain, ...suite];
}

export const prochainJourTravaille = (p: Planning, agent: string, apres: string) =>
  Object.keys(p.jours).sort().find((d) => d > apres && journee(p, agent, d)?.[1].length) ?? null;

/** Jours à venir dont les horaires, la pause ou les activités ont changé entre deux versions du planning. */
export function joursModifies(avant: Planning, apres: Planning, agent: string, aujourdhui: string): string[] {
  return Object.keys(apres.jours)
    .filter((d) => d >= aujourdhui && avant.jours[d] && JSON.stringify(journee(avant, agent, d)) !== JSON.stringify(journee(apres, agent, d)))
    .sort();
}

/** Jours réellement ouvrés d'une période : hors week-ends et hors jours fériés du planning. */
export function joursOuvres(p: Planning, agent: string, debut: string, fin: string): string[] {
  const out: string[] = [];
  for (let d = debut; d <= fin; d = ajouter(d, 1)) {
    if (!weekend(d) && journee(p, agent, d)?.[0] !== 'Férié') out.push(d);
  }
  return out;
}

/** Une demande est acceptée quand le motif demandé apparaît au planning sur tous les jours ouvrés. */
export const auPlanning = (p: Planning, d: Demande) => {
  const jours = joursOuvres(p, d.agent, d.debut, d.fin);
  return jours.length > 0 && jours.every((j) => journee(p, d.agent, j)?.[0] === d.motif);
};

export const maintenantIso = () => iso(new Date());
