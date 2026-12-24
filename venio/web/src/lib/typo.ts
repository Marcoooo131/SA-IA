// Typographie française : espace insécable avant ? ! : ; % € » et après «, pour qu'aucun signe ne passe seul à la ligne.
const nbsp = (s: string) => s.replace(/ (?=[?!:;%€»](?:[\s.,)»]|$))/g, "\u00a0").replace(/« /g, "«\u00a0");

/** Applique la règle à tous les textes d'un contenu (listes et objets compris). */
export function typo<T>(v: T): T {
  if (typeof v === "string") return nbsp(v) as T;
  if (Array.isArray(v)) return v.map(typo) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typo(x)])) as T;
  return v;
}
