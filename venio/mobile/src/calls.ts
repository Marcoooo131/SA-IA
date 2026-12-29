// Réponse automatique aux appels manqués : ce que l'écran affiche. La détection et l'envoi sont dans modules/veanio-calls (Android),
// la décision (horaires, oppositions, doublons) sur le serveur.
import { PermissionsAndroid, Platform } from "react-native";
import { VeanioCalls, type PhoneState } from "../modules/veanio-calls";
import { api } from "./api";
import { fmtDate, fmtTime } from "./theme";
import { langueActuelle, t } from "./langue";

export { VeanioCalls, type PhoneState };

export type Choice = "skip" | "send";
export type ReplyConfig = {
  tone: string; custom_text: string | null; stop_mention: string | null; send_days: number[]; send_start: string; send_end: string; skip_holidays: boolean;
  out_of_hours: "defer" | "skip"; burst_window_hours: number; max_per_number_30d: number; max_per_day: number;
  known_contacts: Choice; phone_contacts: Choice; unknown_numbers: Choice; rejected_calls: Choice;
};
export type Preview = { text: string; text_unknown: string; test_text: string; length: number; unknown_variables?: string[] };
export type ReplySettings = { enabled: boolean; configured: boolean; config: ReplyConfig; preview: Preview; templates: { tone: string; label: string; text: string }[]; phone_default_text: string };
export type Linked = {
  available: boolean; consent_version: string; other: "forward" | null;
  device: { label: string; this_phone: boolean; send_mode: "auto" | "manual" | "off"; status: string; last_seen_at: string } | null;
};
export type Call = {
  call_id: string; recovery_id: string | null; is_test: boolean; kind: "missed" | "rejected" | null; started_at: string; decision: "pending" | "sent" | "not_sent" | null;
  reason: string | null; reason_label: string | null; sms_status: string | null; sms_provider: string | null; sms_body: string | null; sms_error: string | null;
  phone_status: "to_send" | "sent" | "delivered" | "prepared" | "failed" | "unknown" | null; phone_error: string | null; deferred_until: string | null;
  number_display: string; number_tel: string | null; client_key: string | null; client_name: string | null; handled_at: string | null; booked_at: string | null;
};

/** Mots remplacés dans le message. {lien} : page de réservation du professionnel. */
export const VARIABLES = [["prenom", "Prénom"], ["nom", "Nom"], ["nom_entreprise", "Entreprise"], ["date", "Date"], ["heure", "Heure"], ["lien", "Lien de réservation"]] as const;
export const DAYS = [[1, "lundi"], [2, "mardi"], [3, "mercredi"], [4, "jeudi"], [5, "vendredi"], [6, "samedi"], [7, "dimanche"]] as const;
export const hhmm = (t: string) => t.slice(0, 5);
export const hour = (t: string) => { const [h, m] = t.split(":"); return langueActuelle() === "pt" ? `${Number(h)}h${m === "00" ? "" : m}` : `${Number(h)} h${m === "00" ? "" : ` ${m}`}`; };
/** Demi-heures autorisées : jamais avant 8 h ni après 21 h 30. */
export const HOURS = Array.from({ length: 28 }, (_, i) => `${String(8 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

type Tone = "good" | "bad" | "warn" | "neutral";
/** Ce qui est réellement arrivé : « envoyé » seulement si le téléphone l'a confirmé, « préparé » si l'envoi reste à faire. */
export function outcome(c: Call): { label: string; tone: Tone } {
  if (c.decision === "pending") return { label: c.deferred_until ? t("SMS prévu à la réouverture") : t("En cours"), tone: "neutral" };
  if (c.decision !== "sent") return { label: t("Pas de SMS"), tone: "neutral" };
  if (c.phone_status) return ({
    to_send: { label: t("Envoi en cours"), tone: "neutral" }, sent: { label: t("SMS envoyé"), tone: "good" }, delivered: { label: t("SMS remis"), tone: "good" },
    prepared: { label: t("SMS préparé, à envoyer"), tone: "warn" }, failed: { label: t("SMS non parti"), tone: "bad" }, unknown: { label: t("Envoi non confirmé"), tone: "warn" },
  } as const)[c.phone_status];
  return c.sms_status === "sent" ? { label: t("SMS envoyé"), tone: "good" } : c.sms_status === "failed" ? { label: t("SMS non parti"), tone: "bad" } : { label: t("SMS non envoyé"), tone: "neutral" };
}

/** Pourquoi aucun SMS n'est parti, en quelques mots pour la liste, et la partie des réglages qui le décide quand il y en a une.
 *  Une raison ajoutée plus tard sur le serveur s'affiche avec son propre texte. */
const WHY: Record<string, [string, ("Quand répondre" | "À qui répondre" | "Limites")?]> = {
  outside_hours_late: ["Hors de vos horaires d'envoi", "Quand répondre"], phone_contact: ["Contact de votre téléphone", "À qui répondre"], known_contact: ["Client déjà enregistré", "À qui répondre"],
  unknown_number: ["Numéro inconnu", "À qui répondre"], rejected_off: ["Appel que vous avez refusé", "À qui répondre"], burst: ["Déjà un SMS récemment", "Limites"], cap: ["Maximum atteint pour ce numéro", "Limites"],
  daily_safety: ["Maximum du jour atteint", "Limites"], called_back: ["Vous l'avez eu au téléphone"], upcoming_booking: ["A déjà un rendez-vous à venir"], recent_request: ["A déjà fait une demande"], too_short: ["Raccroché aussitôt"],
  too_late: ["Appel signalé trop tard"], opted_out: ["Ne veut plus de SMS"], excluded: ["Numéro exclu"], masked: ["Numéro masqué"], invalid: ["Numéro illisible ou trop court"], not_mobile: ["Pas un mobile français"], telemarketing: ["Démarchage"],
  no_page: ["Page de réservation non publiée"], subscription_inactive: ["Abonnement non payé"], disabled: ["Réponse automatique désactivée"], line_paused: ["Réponse automatique en pause"],
};
export function whyNot(c: Call): { short: string; setting?: string } | null {
  if (c.decision === "pending" && c.deferred_until) return { short: t("Hors de vos horaires, départ {0} à {1}", fmtDate(c.deferred_until), fmtTime(c.deferred_until)), setting: "Quand répondre" };
  if (c.decision !== "not_sent") return null;
  const [short, setting] = WHY[c.reason ?? ""] ?? [c.reason_label ?? ""];
  return short ? { short: t(short), setting } : null;
}

export type Check = { key: string; title: string; text: string; tone: Tone; fix?: "permissions" | "contacts" | "battery" | "notifications" | "app"; fixLabel?: string };

/** L'état de santé, du plus important au moins important. Chaque point dit ce qui ne va pas et comment le régler. */
export function checks(p: PhoneState, linked: Linked | null): Check[] {
  const calls = p.permissions.callLog && p.permissions.phoneState, out: Check[] = [];
  out.push(!calls ? { key: "detect", title: t("Détection des appels"), text: t("Autorisez l'accès au téléphone et au journal d'appels."), tone: "bad", fix: "permissions", fixLabel: t("Autoriser") }
    : !p.connected ? { key: "detect", title: t("Détection des appels"), text: t("Prête. Activez la réponse automatique pour commencer."), tone: "neutral" }
      : !p.enabled ? { key: "detect", title: t("Détection des appels"), text: t("En pause : la réponse automatique est désactivée."), tone: "neutral" }
        : { key: "detect", title: t("Détection des appels"), text: t("Opérationnelle, même application fermée."), tone: "good" });
  out.push(!p.permissions.sms ? { key: "sms", title: t("Envoi automatique"), text: p.smsRestricted ? t("Bloqué par Android pour les applications installées hors du Play Store. Suivez les trois étapes.") : t("Non autorisé : vos réponses seront préparées, à vous de les envoyer."), tone: "warn", fix: "permissions", fixLabel: p.smsRestricted ? t("Voir les étapes") : t("Autoriser") }
    : !p.simReady ? { key: "sms", title: t("Envoi automatique"), text: t("Aucune carte SIM active : aucun SMS ne peut partir."), tone: "bad" }
      : { key: "sms", title: t("Envoi automatique"), text: t("Disponible, avec votre forfait."), tone: "good" });
  out.push(p.backgroundRestricted ? { key: "battery", title: t("Travail en arrière-plan"), text: t("Interdit par votre téléphone. Dans Batterie, choisissez « Sans restriction »."), tone: "bad", fix: "app", fixLabel: t("Ouvrir") }
    : !p.batteryFree ? { key: "battery", title: t("Travail en arrière-plan"), text: t("Android peut endormir Veanio et retarder vos SMS."), tone: "warn", fix: "battery", fixLabel: t("Autoriser") }
      : { key: "battery", title: t("Travail en arrière-plan"), text: t("Autorisé, sans économie de batterie."), tone: "good" });
  if (linked?.device && !linked.device.this_phone) out.push({ key: "other", title: t("Autre téléphone"), text: t("{0} répond à vos appels manqués, pas celui-ci.", linked.device.label), tone: "warn" });
  else if (p.connected) out.push(p.serverAt && Date.now() - p.serverAt < 24 * 3_600_000 ? { key: "server", title: t("Liaison avec Veanio"), text: t("Réglages à jour."), tone: "good" } : { key: "server", title: t("Liaison avec Veanio"), text: t("Pas d'échange récent. Vérifiez votre connexion internet."), tone: "warn" });
  out.push(p.permissions.notifications ? { key: "notif", title: t("Notifications"), text: t("Vous êtes prévenu si un SMS ne part pas."), tone: "good" } : { key: "notif", title: t("Notifications"), text: t("Sans elles, vous ne saurez pas qu'un SMS n'est pas parti."), tone: "warn", fix: "notifications", fixLabel: t("Activer") });
  out.push(p.permissions.contacts ? { key: "contacts", title: t("Répertoire"), text: t("Veanio reconnaît vos contacts personnels."), tone: "good" } : { key: "contacts", title: t("Répertoire (facultatif)"), text: t("Sans cet accès, un contact personnel peut être pris pour un inconnu."), tone: "neutral", fix: "contacts", fixLabel: t("Autoriser") });
  if (p.connected && !p.keepsPermissions) out.push({ key: "unused", title: t("Application peu ouverte"), text: t("Android retire les autorisations après quelques mois sans ouverture. Désactivez « Gérer l'appli si inutilisée »."), tone: "neutral", fix: "app", fixLabel: t("Ouvrir") });
  return out;
}

const P = PermissionsAndroid.PERMISSIONS;
/** Demande les autorisations nécessaires. Rend vrai si l'une d'elles ne peut plus être accordée que dans les paramètres. */
export async function askPermissions(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  const wanted = [P.READ_CALL_LOG, P.READ_PHONE_STATE, P.SEND_SMS, ...(Number(Platform.Version) >= 33 ? [P.POST_NOTIFICATIONS] : [])];
  const r = await PermissionsAndroid.requestMultiple(wanted);
  return [P.READ_CALL_LOG, P.READ_PHONE_STATE, P.SEND_SMS].some((k) => r[k] === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN);
}
export async function askContacts(): Promise<boolean> {
  return (await PermissionsAndroid.request(P.READ_CONTACTS)) === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN;
}

export const saveReply = (enabled: boolean, config: ReplyConfig) => api<ReplySettings>("/missed-calls/settings", { method: "PUT", body: { enabled, config } });

/** À l'ouverture de l'application : la surveillance reprend si le téléphone l'avait arrêtée (arrêt forcé, économie extrême). */
export function wakeReply(): void {
  VeanioCalls?.getState().then((s) => { if (s.connected) VeanioCalls?.checkNow().catch(() => {}); }).catch(() => {});
}
/** À la déconnexion : plus aucun SMS ne part de ce téléphone au nom de l'entreprise. */
export async function stopReply(): Promise<void> {
  try { await VeanioCalls?.disconnect(); } catch { /* le jeton est déjà détruit sur le téléphone */ }
}
