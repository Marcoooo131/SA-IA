// Coordonnées laissées pendant la démonstration : toujours facultatives, demandées une seule fois.
// Gardées en mémoire le temps de la page, jamais sur l'appareil.
import { LANGUE } from "@/langues/langue";
import { api } from "./api";
import { passage, visitOrigin } from "./passage";

export type DemoContactFields = { name: string; reach: string; accept_privacy: boolean; website: string };
export const NO_CONTACT: DemoContactFields = { name: "", reach: "", accept_privacy: false, website: "" };

let given = false, done = false;
let token: string | null = null;

export const contactGiven = () => given;

export async function leaveContact(f: DemoContactFields, trade = "") {
  const r = await api<{ token: string | null }>("/leads/demo", { method: "POST", body: { ...f, trade, done, language: LANGUE, ref: visitOrigin() } });
  given = true;
  token = r.token;
  passage("contact");
}

/** La personne est allée au bout : l'équipe le voit sur sa fiche, si elle en a laissé une. */
export function demoFinished() {
  if (done) return;
  done = true;
  if (token) api("/leads/demo/done", { method: "POST", body: { token } }).catch(() => {});
}
