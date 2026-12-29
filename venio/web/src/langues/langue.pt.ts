import textes from "./pt/api.json";

export type Langue = "fr" | "pt";
export const LANGUE: Langue = "pt" as Langue;
export const PAYS: "FR" | "PT" = "PT" as "FR" | "PT";

// Messages de l'API : « * » remplace une partie variable, reprise telle quelle dans la traduction.
const exact = textes as Record<string, string>;
const patterns = Object.entries(exact).filter(([k]) => k.includes("*")).map(([k, v]) => [new RegExp(`^${k.split("*").map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("(.+)")}$`), v] as const);
export function messageApi(message: string): string {
  if (exact[message]) return exact[message];
  for (const [re, text] of patterns) { const m = re.exec(message); if (m) { let i = 1; return text.replace(/\*/g, () => m[i++] ?? ""); } }
  return "Ocorreu um erro. Tente novamente dentro de momentos.";
}
