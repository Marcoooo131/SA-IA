// Accès à l'API Veanio (mêmes adresses que le site). La session est un cookie : sur Android, il est
// conservé par le système et partagé avec les pages de la version complète ouvertes dans l'application.
// EXPO_PUBLIC_VEANIO_SITE : adresse d'un serveur d'essai, seulement pour les tests sur émulateur (.github/workflows/veanio-appels.yml).
import { langueActuelle, t } from "./langue";

export const SITE = process.env.EXPO_PUBLIC_VEANIO_SITE || "https://veanio.fr";

export class ApiError extends Error {
  constructor(public status: number, message: string, public code = "") { super(message); }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${SITE}/api${path}`, {
      method: opts.method ?? "GET",
      credentials: "include",
      // La langue de l'écran : le serveur répond avec les mêmes mots (erreurs, activité, raisons d'un SMS non envoyé).
      headers: { Accept: "application/json", "X-Veanio-Langue": langueActuelle(), ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, t("Pas de connexion internet. Réessayez."));
  }
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    const msg = data?.detail?.message ?? (typeof data?.detail === "string" ? data.detail : null) ?? t("Une erreur est survenue.");
    throw new ApiError(r.status, msg, data?.detail?.code ?? "");
  }
  return data as T;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : t("Une erreur est survenue."));

export type Me = {
  role?: "owner" | "admin" | "member" | "employee";
  user: { full_name: string; email: string };
  /** Langue des écrans : celle de l'entreprise, ou celle choisie dans le profil. */
  language?: string;
  tenant: { name: string; slug: string; timezone: string; complement?: { enabled: boolean; booking_url: string | null } };
  access?: { public_blocked: boolean };
  public_url: string;
  support_unread?: number;
};

export type Booking = {
  id: string; starts_at: string; ends_at?: string; status: string; case_file_id: string | null; service_name: string;
  first_name: string | null; last_name: string | null; phone: string | null; source?: string; resource_name?: string; resource_color?: string | null;
};

export type CaseRow = { id: string; created_at: string; status: string; first_name: string; last_name: string | null; phone: string | null; service_name: string };
export type Client = { key: string; first_name: string; last_name: string | null; phone: string | null; email: string | null; visits: number; favorite?: boolean };
export type Activity = { id: string; kind: "confirmed" | "rescheduled" | "cancelled" | "call" | "message" | "review" | "waitlist" | "absence" | "support"; title: string; text: string; at: string; href: string; todo: boolean };
export type Services = { services: { key: string; label: string; state: "on" | "off" | "warn"; text: string; href: string }[] };
