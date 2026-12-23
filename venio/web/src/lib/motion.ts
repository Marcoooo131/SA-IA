// Préférence de mouvement : réglage du système, ou choix fait dans Mon profil (gardé sur cet appareil).
export const MOTION_KEY = "veanio-mouvement";

/** Vrai si les animations doivent rester calmes. */
export const calm = () => typeof window !== "undefined" && (document.documentElement.dataset.motion === "reduced" || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

export function setCalm(on: boolean) {
  if (on) document.documentElement.dataset.motion = "reduced"; else delete document.documentElement.dataset.motion;
  try { if (on) localStorage.setItem(MOTION_KEY, "reduit"); else localStorage.removeItem(MOTION_KEY); } catch { /* stockage indisponible : le choix vaut pour cette page */ }
}

/** Petite vibration de confirmation, sur les téléphones qui la permettent. */
export const buzz = (ms = 8) => { try { if (!calm()) navigator.vibrate?.(ms); } catch { /* sans effet */ } };
