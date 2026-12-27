// Back-office interne (CRM Veanio) : types et libellés partagés par les écrans /crm.
import type { BadgeTone } from "@/components/ui";
import { euros } from "./format";

export type StaffRole = "owner" | "admin" | "support" | "viewer";
export type StaffMe = {
  user_id: string; email: string; full_name: string; role: StaffRole;
  can: { edit: boolean; manage_access: boolean; manage_staff: boolean; grant_owner: boolean };
};

export type Health = { score: number | null; level: "good" | "watch" | "risk" | "inactive"; reasons: string[] };
export type Account = {
  id: string; slug: string; name: string; vertical: string; city: string | null; status: string; created_at: string;
  owner_name: string | null; owner_email: string | null; last_login_at: string | null; members: number;
  plan_code: string | null; plan_name: string | null; billing_interval: string | null; sub_status: string | null;
  trial_ends_at: string | null; current_period_end: string | null; cancel_at_period_end: boolean; past_due_since: string | null;
  started_at: string | null; canceled_at: string | null; cancel_reason: string | null; cancel_reason_label: string | null;
  bookings_30d: number; bookings_prev_30d: number; bookings_total: number;
  sms_month: number; sms_credits_month: number; emails_month: number; sms_credits_extra: number;
  revenue_cents: number; last_activity_at: string | null;
  crm_stage: string; crm_owner_id: string | null; crm_owner_name: string | null; crm_tags: string[];
  next_action: string | null; next_action_at: string | null;
  lifecycle: Lifecycle; paying: boolean; mrr_cents: number; price_cents: number; tenure_months: number | null;
  health: Health; stage: Stage; account_age_days: number;
  internal?: boolean; owner_phone?: string | null;   // espace de l'équipe ou de démonstration ; téléphone laissé à l'inscription
};
export type Lifecycle = "trial" | "trial_expired" | "active" | "canceling" | "past_due" | "canceled" | "incomplete" | "none";
export type Stage = "auto" | "onboarding" | "actif" | "a_risque" | "vip" | "perdu";

export type Benchmarks = {
  paying_accounts: number; avg_tenure_months: number | null; median_tenure_months: number | null;
  avg_bookings_30d: number | null; avg_sms_month: number | null; avg_sms_credits_month: number | null;
  avg_emails_month: number | null; avg_revenue_cents: number | null; arpa_cents: number | null;
};

export type MonthRow = {
  month: string; signups: number; conversions: number; cancellations: number; lost_mrr_cents: number;
  paying_end: number; mrr_cents: number; revenue_cents: number; bookings: number; sms: number; sms_credits: number; emails: number;
};

export type Overview = {
  kpis: {
    accounts: number; paying: number; trials: number; mrr_cents: number; arr_cents: number; arpa_cents: number | null;
    revenue_total_cents: number; revenue_month_cents: number; cancellations_30d: number; lost_mrr_30d_cents: number;
    churn_rate_30d: number | null; conversion_rate: number | null; avg_tenure_months: number | null;
    median_tenure_months: number | null; expected_lifetime_months: number | null; ltv_cents: number | null;
    canceling: number; past_due: number; sms_month: number; sms_credits_month: number; emails_month: number;
  };
  series: MonthRow[];
  cancel_reasons: [string, number][];
  states: Record<string, number>;
  benchmarks: Benchmarks;
  at_risk: Account[]; recent_cancellations: Account[]; follow_ups: Account[];
};

type Cmp = { value: number | null; avg: number | null; ratio: number | null };
export type AccountDetail = {
  account: Account;
  tenant: { id: string; slug: string; name: string; vertical: string; city: string | null; postal_code: string | null; status: string;
            notification_email: string | null; directory_listed: boolean; created_at: string; timezone: string };
  subscription: { status: string; billing_interval: string; trial_ends_at: string | null; current_period_end: string | null;
                  cancel_at_period_end: boolean; past_due_since: string | null; started_at: string | null; canceled_at: string | null;
                  cancel_reason: string | null; cancel_comment: string | null; has_stripe: boolean; plan_name: string } | null;
  members: { id: string; full_name: string; email: string; role: "owner" | "admin" | "member"; created_at: string;
             last_login_at: string | null; email_verified_at: string | null; sessions: number }[];
  usage: { services: number; resources: number; case_files: number; contacts: number; cancelled_bookings: number; no_shows: number;
           page_views_30d: number; calls_30d: number; recoveries_30d: number; last_booking_at: string | null; missed_calls_enabled: boolean | null };
  sms: { included_per_month: number; used_this_month: number; left_this_month: number; extra_balance: number };
  notifications: { channel: string; template_key: string; status: string; n: number }[];
  failures: { channel: string; template_key: string; last_error: string | null; created_at: string }[];
  series: { month: string; bookings: number; sms: number; sms_credits: number; emails: number; revenue_cents: number }[];
  credit_grants: { credits: number; source: string; amount_cents: number | null; created_at: string }[];
  payments: { kind: string; amount_cents: number; paid_at: string }[];
  notes: { id: string; kind: string; body: string; created_at: string; author: string | null }[];
  history: { action: string; data: Record<string, unknown>; created_at: string; actor: string | null }[];
  staff: { user_id: string; full_name: string }[];
  comparison: Record<"tenure_months" | "bookings_30d" | "sms_month" | "emails_month" | "revenue_cents", Cmp>;
  benchmarks: Benchmarks;
  cancel_reasons: Record<string, string>;
};

export const LIFECYCLE: Record<Lifecycle, { label: string; tone: BadgeTone }> = {
  trial: { label: "Essai", tone: "info" },
  trial_expired: { label: "Essai terminé", tone: "neutral" },
  active: { label: "Abonné", tone: "good" },
  canceling: { label: "Résiliation programmée", tone: "warning" },
  past_due: { label: "Impayé", tone: "bad" },
  canceled: { label: "Résilié", tone: "neutral" },
  incomplete: { label: "Paiement en cours", tone: "neutral" },
  none: { label: "Sans abonnement", tone: "neutral" },
};

export const STAGES: Record<Stage, string> = {
  auto: "Automatique", onboarding: "Prise en main", actif: "Actif", a_risque: "À risque", vip: "VIP", perdu: "Perdu",
};
export const STAGE_TONE: Record<Stage, BadgeTone> = {
  auto: "neutral", onboarding: "info", actif: "good", a_risque: "warning", vip: "accent", perdu: "neutral",
};

export const HEALTH: Record<Health["level"], { label: string; tone: BadgeTone }> = {
  good: { label: "Bonne santé", tone: "good" }, watch: { label: "À surveiller", tone: "warning" },
  risk: { label: "Risque de départ", tone: "bad" }, inactive: { label: "—", tone: "neutral" },
};

export const STAFF_ROLES: Record<StaffRole, { label: string; help: string }> = {
  owner: { label: "Propriétaire", help: "Tout, y compris nommer d'autres propriétaires" },
  admin: { label: "Administrateur", help: "Accès des comptes, suspensions, gestes commerciaux, équipe" },
  support: { label: "Support", help: "Fiches, notes, déconnexion d'un utilisateur" },
  viewer: { label: "Lecture seule", help: "Consultation des tableaux de bord et des fiches" },
};

export const MEMBER_ROLES: Record<string, string> = { owner: "Propriétaire", admin: "Administrateur", member: "Membre" };

export const NOTE_KINDS: Record<string, string> = {
  note: "Note", appel: "Appel", email: "Email", rdv: "Rendez-vous", resiliation: "Résiliation", geste: "Geste commercial", acces: "Accès",
};

export const VERTICALS: Record<string, string> = {
  renovation: "Rénovation", demenagement: "Déménagement", garage: "Garage", immobilier: "Immobilier",
  coiffure: "Coiffure", ongles: "Ongles", menage: "Ménage", garde_enfants: "Garde d'enfants", creche: "Crèche", pet_sitting: "Pet sitting", bien_etre: "Bien-être", coaching: "Coaching", sport: "Sport", generique: "Autre activité",
};

export const AUDIT_ACTIONS: Record<string, string> = {
  crm_update: "Fiche modifiée", note_add: "Note ajoutée", note_delete: "Note supprimée", sms_credits_grant: "Crédits SMS offerts", free_months: "Mois offerts", discount: "Remise appliquée",
  cancellation_record: "Résiliation enregistrée", reactivate: "Compte réactivé", status_suspended: "Espace suspendu",
  status_active: "Espace réactivé", member_role: "Rôle d'un membre modifié", member_remove: "Membre retiré",
  member_revoke_sessions: "Sessions fermées", staff_add: "Accès back-office donné", staff_update: "Accès back-office modifié",
  account_delete: "Client supprimé", support_answer: "Réponse à une demande", support_closed: "Demande terminée", support_open: "Demande rouverte", social_connect: "Réseau social relié", social_validate: "Publication validée", social_unvalidate: "Publication repassée en brouillon", social_disconnect: "Réseau social déconnecté", week_sent: "Synthèse envoyée", export_csv: "Export CSV", view: "Fiche consultée",
};

/** Montant en euros sans centimes superflus (« 1 290 € »). */
export const eur = (cents: number | null | undefined) => (cents == null ? "—" : euros(Math.round(cents / 100) * 100));
export const eurExact = (cents: number | null | undefined) => (cents == null ? "—" : euros(cents));
export const months = (m: number | null | undefined) => (m == null ? "—" : `${m.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} mois`);
export const percent = (r: number | null | undefined, digits = 1) =>
  r == null ? "—" : `${(r * 100).toLocaleString("fr-FR", { maximumFractionDigits: digits })} %`;
export const num = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("fr-FR", { maximumFractionDigits: 1 }));

export function shortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso.length === 10 ? `${iso}T12:00:00` : iso));
}
export function monthLabel(iso: string, long = false): string {
  return new Intl.DateTimeFormat("fr-FR", { month: long ? "long" : "short", ...(long ? { year: "numeric" } : {}) })
    .format(new Date(`${iso.slice(0, 10)}T12:00:00`)).replace(".", "");
}
export function sinceLabel(iso: string | null | undefined): string {
  if (!iso) return "jamais";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return "aujourd'hui";
  if (days === 1) return "hier";
  if (days < 30) return `il y a ${days} j`;
  if (days < 365) return `il y a ${Math.round(days / 30.44)} mois`;
  return `il y a ${(days / 365).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} an(s)`;
}

export const accountPath = (id: string) => `/crm/compte?id=${id}`;
