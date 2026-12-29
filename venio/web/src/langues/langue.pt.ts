export type Langue = "fr" | "pt";
export const LANGUE: Langue = "pt" as Langue;
export const PAYS: "FR" | "PT" = "PT" as "FR" | "PT";
/** Le serveur répond déjà en portugais (en-tête « X-Veanio-Langue », voir backend/venio/traduire.py). La démonstration, elle, n'a pas de
 *  serveur : ses rares erreurs, écrites en français, laissent la place à une phrase générale. */
export const messageApi = (message: string): string => (process.env.NEXT_PUBLIC_VENIO_DEMO === "1" ? "Ocorreu um erro. Tente novamente dentro de momentos." : message);
