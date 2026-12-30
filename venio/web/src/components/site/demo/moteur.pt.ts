// Assistant : pas proposé dans la version portugaise pour le moment (voir venio/docs/portugais.md).
import type { Play } from "@/content/journees";

export type Rdv = [minute: number, nom: string, quoi: string];
export type Did = { open?: true; rang?: true; recall?: "call" | "wait"; slot?: number; note?: string; fill?: boolean; picked: string[]; wrote?: true; gift?: true; plus?: Rdv[]; bouge?: Record<string, number>; hors?: string[] };
export type Monde = { p: Play; jour: Rdv[]; now: number; step: number; did: Did };

export const TACHES: never[] = [];
/** Em pet sitting, o nome é o do animal: é a família que escreve e marca. */
export const client = (p: Play, nom: string) => (p.id === "pet-sitting" ? `A família de ${nom}` : nom);
export const idees = (_: Monde): never[] => [];
export const guide = (_: Monde): { dit: string; faire?: Partial<Did>; bouton?: string } => ({ dit: "" });
