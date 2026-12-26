// Mesure de fréquentation du site public : de simples compteurs, sans stockage et sans identifiant.
// La session part avec la requête seulement si l'on est connecté : le serveur écarte ainsi les passages de l'équipe Veanio, sans rien garder.
import { DEMO } from "./routes";

export type Passage = "visite" | "page" | "demo" | "clic" | "metier" | "saisie" | "acces" | "inscription" | "app" | "jeu" | "jeu_fin" | "demo_fin" | "contact";
let origin: string | null = null;   // en mémoire seulement : oubliée dès que l'onglet se ferme

/** D'où vient la visite : lien étiqueté (?src=tiktok, ?utm_source=…), sinon le site précédent. Seul le nom du site est envoyé. */
function readOrigin(): string {
  const q = new URLSearchParams(window.location.search), tag = q.get("src") ?? q.get("utm_source") ?? (q.has("code") ? "vendeur" : "");
  if (tag) return tag.slice(0, 40);
  try { const h = new URL(document.referrer).hostname; return h === window.location.hostname ? "" : h; } catch { return ""; }
}

const refused = () => navigator.doNotTrack === "1" || !!(navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl;

/** Site d'origine de la visite, joint à une demande de contact. Vide si le navigateur refuse le suivi. */
export function visitOrigin(): string {
  if (refused()) return "";
  origin ??= readOrigin();
  return origin;
}

/** Compte un passage. Ne bloque jamais la page et ignore les erreurs. Désactivé si le navigateur refuse le suivi. */
export function passage(event: Passage, page = window.location.pathname) {
  if (DEMO || refused()) return;
  try { void fetch("/api/public/passage", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", keepalive: true, body: JSON.stringify({ event, page, ref: visitOrigin() }) }).catch(() => {}); } catch { /* sans effet */ }
}
