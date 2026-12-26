// Types de l'API « Récupération des appels manqués » (backend : venio/modules/missed_calls.py).

export type McConfig = {
  validation_delay_s: number;
  tone: string;
  custom_text: string | null;
  stop_mention: string | null;
  sender: string | null;
  send_days: number[];
  send_start: string;
  send_end: string;
  skip_holidays: boolean;
  out_of_hours: "defer" | "skip";
  max_defer_hours: number;
  burst_window_hours: number;
  max_per_number_30d: number;
  recent_request_days: number;
  min_ring_seconds?: number;
  known_contacts?: "skip" | "send";
  // Réponse depuis l'application Android Veanio
  phone_contacts?: "skip" | "send";
  unknown_numbers?: "skip" | "send";
  rejected_calls?: "skip" | "send";
  max_per_day?: number;
};

export type SmsPreview = { text: string; length: number; encoding: "GSM-7" | "UCS-2"; segments: number; costly_chars: string[] };

export type McSettings = {
  enabled: boolean;
  config: McConfig;
  preview: SmsPreview;
  templates: { tone: string; label: string; text: string }[];
  credits: { limit: number | null; used: number };
  paid_sending_enabled: boolean;
  max_segments: number;
};

export type McLine = {
  id: string; label: string; mode: string; provider: string; status: "active" | "paused";
  business_number: string | null; last_event_at: string | null; is_test: boolean; is_phone?: boolean; is_app?: boolean;
  phone_url?: string;
  is_forward?: boolean; provider_number?: string | null;
  forward_codes?: { no_answer: string; busy: string; unreachable: string; cancel: string };
};

export type McExclusion = { number: string; display: string; kind: "excluded" | "opt_out"; label: string | null; created_at: string };

export type McCall = {
  call_id: string; recovery_id: string | null; case_file_id: string | null; is_test: boolean;
  outcome: "pending" | "answered" | "transferred" | "missed" | "abandoned";
  started_at: string; ended_at: string | null; line_label: string;
  decision: "pending" | "sent" | "not_sent" | null; reason: string | null; reason_label: string | null; decided_at: string | null;
  clicked_at: string | null; click_count: number | null; form_started_at: string | null; booked_at: string | null; handled_at: string | null;
  credits: number | null; sms_status: string | null; sms_provider: string | null; sms_body: string | null; sms_error: string | null;
  number_masked: string; number_display: string; number_tel: string | null;
  callback_requested_at?: string | null; callback_name?: string | null; callback_note?: string | null;
  visitor_intent?: "new" | "existing" | "callback" | null;
  kind?: "missed" | "rejected" | null; client_key?: string | null; client_name?: string | null;
  phone_status?: "to_send" | "sent" | "delivered" | "prepared" | "failed" | "unknown" | null; phone_error?: string | null; deferred_until?: string | null;
};

/** Le téléphone relié à la réponse automatique (application Android Veanio). */
export type McPhone = {
  available: boolean; other: "forward" | "macrodroid" | null;
  device: { label: string; send_mode: "auto" | "manual" | "off"; last_seen_at: string; last_call_at: string | null } | null;
};

export type McStats = {
  days: number; calls: number; answered: number; missed: number; triggered: number; sent: number; not_delivered: number;
  failed: number; clicked: number; started: number; booked: number; pending: number;
  recovery_rate: number | null; reliable: boolean;
  not_sent_reasons: { reason: string; label: string; count: number }[];
  credits: { limit: number | null; used: number };
};

export const OUTCOME_LABELS: Record<McCall["outcome"], string> = {
  pending: "En cours", answered: "Décroché", transferred: "Transféré", missed: "Manqué", abandoned: "Raccroché avant réponse",
};

/** Ce qui est réellement arrivé au SMS : on ne présente jamais un SMS simulé comme envoyé. */
export function smsState(c: McCall): { label: string; tone: "good" | "bad" | "neutral" | "warning" | "info" } {
  if (c.decision === null) return { label: "—", tone: "neutral" };
  if (c.decision === "pending" && c.deferred_until) return { label: "SMS prévu à la réouverture", tone: "info" };
  if (c.decision === "pending") return { label: "En attente de validation", tone: "info" };
  if (c.decision === "not_sent") return { label: "Non envoyé", tone: "neutral" };
  // Application Veanio : l'état vient du téléphone. « Envoyé » seulement s'il l'a confirmé, « préparé » si l'envoi reste à faire.
  if (c.phone_status === "delivered") return { label: "Remis", tone: "good" };
  if (c.phone_status === "prepared") return { label: "Préparé, à envoyer depuis le téléphone", tone: "warning" };
  if (c.phone_status === "unknown") return { label: "Envoi non confirmé par le téléphone", tone: "warning" };
  if (c.phone_status === "failed") return { label: "Non parti", tone: "bad" };
  if (c.sms_status === "sent" && c.sms_provider === "phone") return { label: "Confié à votre téléphone", tone: "good" };
  if (c.sms_status === "sent") return { label: "Envoyé", tone: "good" };
  if (c.sms_status === "failed") return { label: "Échec d'envoi", tone: "bad" };
  if (c.sms_status === "logged" && c.sms_provider === "simulateur") return { label: "Simulé (ligne de test)", tone: "info" };
  if (c.sms_status === "logged" && c.sms_provider === "demonstration") return { label: "Simulé (démonstration)", tone: "info" };
  if (c.sms_status === "logged") return { label: "Non envoyé : envois payants désactivés", tone: "warning" };
  return { label: "En cours d'envoi", tone: "info" };
}

export const WEEKDAYS = [[1, "Lun."], [2, "Mar."], [3, "Mer."], [4, "Jeu."], [5, "Ven."], [6, "Sam."], [7, "Dim."]] as const;
