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
export type Muse = { linked: boolean; created_at: string | null; last_at: string | null; url: string };
export type MuseKey = { key: string; url: string };
export const MUSE_ASK = "Publie mes publications Veanio";
/** Message à envoyer à Muse. La clé n'y figure jamais : il la demande dans sa fenêtre sécurisée. */
export const museMessage = (url: string) => `Ajoute un connecteur personnalisé nommé Veanio. C'est un serveur MCP à l'adresse ${url}, en Streamable HTTP, avec une clé envoyée dans l'en-tête Authorization: Bearer.
Demande-moi la clé dans ta fenêtre sécurisée, pas dans la conversation.
Quand c'est relié, montre-moi mes publications à publier, sans rien publier.`;
/** Retour d'Instagram après la connexion. */
export const BACK: Record<string, { ok: boolean; text: string }> = {
  ok: { ok: true, text: "Votre compte est relié. Vos publications programmées partiront toutes seules." },
  lecture: { ok: false, text: "Vos chiffres arrivent, mais Veanio n'a pas le droit de publier. Reconnectez Instagram en laissant l'autorisation de publier cochée." },
  refuse: { ok: false, text: "Connexion annulée." }, expire: { ok: false, text: "Le délai est dépassé. Relancez la connexion." },
  erreur: { ok: false, text: "Instagram n'a pas donné l'accès. Vérifiez que votre compte est bien professionnel, puis réessayez." },
};
