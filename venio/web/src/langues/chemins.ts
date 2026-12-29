// Correspondance des adresses entre le site français et le site portugais (src/langues/pt/pages.json).
import { chemins } from "./pt/pages.json";

const VERS_PT = chemins as Record<string, string>;
const VERS_FR = Object.fromEntries(Object.entries(VERS_PT).map(([fr, pt]) => [pt, fr]));

export const versPortugais = (path: string): string | null => VERS_PT[path] ?? null;
/** La même page dans l'autre langue ; à défaut, l'accueil. */
export const autreLangue = (path: string): string => (path === "/pt" || path.startsWith("/pt/") ? VERS_FR[path] ?? "/" : VERS_PT[path] ?? "/pt");
