// Français ou portugais. Le texte français du code sert de clé : t("Bonjour") rend « Olá » dans la version portugaise
// (src/pt.json) ; {0}, {1}… sont les parties variables. Avant la connexion, la langue du téléphone décide ; ensuite, celle de l'entreprise.
import { useSyncExternalStore } from "react";
import pt from "./pt.json";

export type Langue = "fr" | "pt";
const TEXTES = pt as Record<string, string>;
const duTelephone = (): Langue => { try { return /^pt\b/i.test(Intl.DateTimeFormat().resolvedOptions().locale) ? "pt" : "fr"; } catch { return "fr"; } };

let langue: Langue = duTelephone();
const heard = new Set<() => void>();
export const langueActuelle = () => langue;
export function choisirLangue(l: string | undefined) { const n: Langue = l === "pt" ? "pt" : "fr"; if (n !== langue) { langue = n; heard.forEach((f) => f()); } }
/** Redessine l'écran quand la langue change. */
export const useLangue = () => useSyncExternalStore((f) => { heard.add(f); return () => { heard.delete(f); }; }, langueActuelle);
/** Dates et heures. */
export const region = () => (langue === "pt" ? "pt-PT" : "fr-FR");

const remplir = (s: string, vars: unknown[]) => s
  .replace(/\{(\d+)\|([^|}]*)\|([^}]*)\}/g, (_, i, un, des) => (Number(vars[i]) === 1 ? un : des))   // {0|marcação|marcações} : accord avec {0}
  .replace(/\{(\d+)\}/g, (all, i) => (vars[i] === undefined || vars[i] === null ? all : String(vars[i])));
export function t(texte: string, ...vars: unknown[]): string {
  if (langue !== "pt") return remplir(texte, vars);
  const refus = /^Refusé par l'opérateur \(code (.+)\)$/.exec(texte);   // seule raison d'Android qui contient un numéro
  return refus ? `Recusado pela operadora (código ${refus[1]})` : remplir(TEXTES[texte] ?? texte, vars);
}
/** Les pages du site dans la langue de l'application. */
const PAGES: Record<string, string> = { "/inscription": "/pt/criar-conta", "/mot-de-passe-oublie": "/pt/palavra-passe-esquecida", "/cartes": "/pt/cartes", "/guide": "/pt/perguntas-frequentes" };
export const page = (path: string) => (langue === "pt" ? PAGES[path] ?? path : path);
