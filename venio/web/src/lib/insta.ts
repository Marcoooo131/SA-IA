// Instagram d'une entreprise : types de /api/instagram.
import type { Facts } from "./insta-ideas";
import type { Network } from "./pilot";
import type { Trend } from "./trends";

type Sums = Network["current"];
export type Results = { today: string; bookings: { current: number; previous: number }; current: Sums; previous: Sums; days: { day: string; followers: number | null; views: number | null }[]; posts: Network["posts"]; best: Network["best"] };
export type InstaData = { ready: false } | {
  ready: true; available: boolean; connected: boolean; link: string; results: Results; trends: Trend[]; facts: Facts;
  account: { username: string | null; can_publish: boolean; synced_at: string | null; error: string | null } | null;
};
/** Retour d'Instagram après la connexion. */
export const BACK: Record<string, { ok: boolean; text: string }> = {
  ok: { ok: true, text: "Votre compte est relié. Vos publications programmées partiront toutes seules." },
  lecture: { ok: false, text: "Vos chiffres arrivent, mais Veanio n'a pas le droit de publier. Reconnectez Instagram en laissant l'autorisation de publier cochée." },
  vide: { ok: false, text: "Meta n'a montré aucun compte Instagram. Vérifiez que le vôtre est professionnel, puis recommencez en cochant ce compte." },
  refuse: { ok: false, text: "Connexion annulée." }, expire: { ok: false, text: "Le délai est dépassé. Relancez la connexion." },
  erreur: { ok: false, text: "Instagram n'a pas donné l'accès. Vérifiez que votre compte est bien professionnel, puis réessayez." },
};
