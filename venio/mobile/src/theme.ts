// Jetons communs au site : mêmes couleurs, mêmes rayons, même façon de bouger.
import * as Haptics from "expo-haptics";
import { langueActuelle, region, t } from "./langue";

// La même nuit que le site : noir chaud, verre fumé, et une seule lumière, l'orange de la lampe. `onInk` : texte posé sur du clair ou de l'orange.
export const C = {
  ink: "#f4f1ea", onInk: "#14120f", muted: "#b9b4ab", subtle: "#969189", line: "#2b2b30", lineStrong: "#4a4a50", paper: "#0a0a0b", surface: "#161618",
  sunken: "#222226", field: "#0f0f11", signal: "#f28c28", signalSoft: "#33230f", signalStrong: "#ffb05c", danger: "#ff9c90", dangerSoft: "#401c1a", good: "#7ad3a0", goodSoft: "#14301f", info: "#a9c6f5", infoSoft: "#1a2436",
  warning: "#f2c063", warningSoft: "#372c14", night: "#111113", nightLight: "#232326",
};
// Espacements : la même suite que le site, 2, 3, 5, 8, 13, 21, 34, 55. 8 entre deux petits éléments, 13 entre des groupes,
// 21 au bord de l'écran, 34 entre les grandes zones. Aucune autre valeur pour une marge, un retrait ou un écart.
export const TITLE = "Inter";      // titres seulement ; le texte garde la police du téléphone
export const NAME = "Fraunces";    // le mot « Veanio » du logo
export const SHADOW = "inset 0 1px 0 rgba(255,255,255,0.10), inset 0 0 0 1px rgba(255,255,255,0.05), 0 16px 28px -20px rgba(0,0,0,0.9)";   // verre fumé : la lumière vient du haut
/** Ressorts : vif pour ce qu'on touche, posé pour ce qui arrive. */
export const SNAP = { stiffness: 420, damping: 26, mass: 0.7 } as const;
export const SETTLE = { stiffness: 230, damping: 27, mass: 0.9 } as const;

const quiet = (p: Promise<unknown>) => { p.catch(() => {}); };
export const buzz = {
  tap: () => quiet(Haptics.selectionAsync()),
  press: () => quiet(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  done: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  error: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};

let TZ = "Europe/Paris";
/** Fuseau horaire de l'entreprise, connu après la connexion. */
export const setZone = (tz: string | undefined) => { if (tz) TZ = tz; };
export const fmtTime = (iso: string, tz = TZ) => new Date(iso).toLocaleTimeString(region(), { hour: "2-digit", minute: "2-digit", timeZone: tz });
/** Le portugais écrit « segunda » en entier là où le français dit « lun. » : trois lettres suffisent. */
export const abrege = (s: string) => s.replace(/^([A-Za-zÀ-ÿ]{3})[A-Za-zÀ-ÿ]+/, "$1");
export const fmtDate = (iso: string, tz = TZ) => abrege(new Date(iso).toLocaleDateString(region(), { weekday: "short", day: "numeric", month: "short", timeZone: tz }));
export const minutesOf = (at: string | number, tz = TZ) => { const [h, m] = new Date(at).toLocaleTimeString(region(), { hour: "2-digit", minute: "2-digit", timeZone: tz }).split(":").map(Number); return h * 60 + m; };
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return isoDay(d); };
export const euros = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;
/** « 25 min », « 1 h 10 » */
export const span = (min: number) => (langueActuelle() === "pt" && min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, "0") : ""}` : min < 60 ? `${min}\u00a0min` : `${Math.floor(min / 60)}\u00a0h${min % 60 ? `\u00a0${String(min % 60).padStart(2, "0")}` : ""}`);
/** « il y a 5 min », « hier à 14:20 », « 12 déc. » */
export function ago(iso: string) {
  const now = Date.now(), min = Math.max(0, Math.round((now - Date.parse(iso)) / 60000)), d = new Date(iso);
  if (min < 1) return t("à l'instant");
  if (min < 60) return t("il y a {0} min", min);
  if (min < 360) return t("il y a {0} h", Math.round(min / 60));
  if (isoDay(d) === isoDay(new Date(now))) return t("à {0}", fmtTime(iso));
  if (isoDay(d) === isoDay(new Date(now - 86_400_000))) return t("hier à {0}", fmtTime(iso));
  return d.toLocaleDateString(region(), { day: "numeric", month: "short" });
}
