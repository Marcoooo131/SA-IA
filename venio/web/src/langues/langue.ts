// Langue de la page en cours d'affichage. La version portugaise (langue.pt.ts) prend la place de ce fichier, voir scripts/langues.mjs.
export type Langue = "fr" | "pt";
export const LANGUE: Langue = "fr" as Langue;
export const PAYS: "FR" | "PT" = "FR" as "FR" | "PT";
/** Message d'erreur renvoyé par l'API, dans la langue de la page. */
export const messageApi = (message: string): string => message;
