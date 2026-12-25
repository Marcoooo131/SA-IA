// Mesure de fréquentation du site public : de simples compteurs, sans cookie, sans stockage et sans identifiant.
import { DEMO } from "./routes";

export type Passage = "visite" | "page" | "demo" | "clic" | "metier" | "saisie" | "acces" | "inscription" | "app";
let origin: string | null = null;   // en mémoire seulement : oubliée dès que l'onglet se ferme

/** D'où vient la visite : lien étiqueté (?src=tiktok, ?utm_source=…), sinon le site précédent. Seul le nom du site est envoyé. */
function readOrigin(): string {
  const q = new URLSearchParams(window.location.search), tag = q.get("src") ?? q.get("utm_source") ?? (q.has("code") ? "vendeur" : "");
  if (tag) return tag.slice(0, 40);
  try { const h = new URL(document.referrer).hostname; return h === window.location.hostname ? "" : h; } catch { return ""; }
}

/** Compte un passage. Ne bloque jamais la page et ignore les erreurs. Désactivé si le navigateur refuse le suivi. */
export function passage(event: Passage, page = window.location.pathname) {
  if (DEMO || navigator.doNotTrack === "1" || (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl) return;
  origin ??= readOrigin();
  try { void fetch("/api/public/passage", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit", keepalive: true, body: JSON.stringify({ event, page, ref: origin }) }).catch(() => {}); } catch { /* sans effet */ }
}
