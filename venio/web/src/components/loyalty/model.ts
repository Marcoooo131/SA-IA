// Carte de fidélité : types, textes et couleurs communs à la page du client et à l'espace du professionnel.
import { brandPair, contrast } from "@/lib/color";

export type Finish = "mat" | "verre" | "metal";
export type Pattern = "fil" | "lignes" | "aucun";
export type Business = { name: string; logo_url: string | null; color: string | null; slug?: string; booking_url?: string };
export type ProgramFace = {
  mode: "cagnotte" | "tampons"; percent: number; stamps_goal: number; reward_label: string;
  card_title?: string | null; card_finish?: Finish; card_color?: string | null; card_pattern?: Pattern; terms?: string | null;
};
export type CardFace = { number: string; first_name: string; balance_cents: number; stamps: number };
export type PublicEntry = { id: string; kind: "earn" | "redeem" | "adjust"; amount_cents: number; stamps: number; created_at: string; cancelled?: boolean };
export type PublicCard = {
  business: Business & { slug: string; booking_url: string };
  program: ProgramFace & { enabled: boolean };
  card: CardFace & { visits: number; last_visit_at: string | null; sms_consent: boolean; url: string };
  wallet: { google: boolean; apple: boolean };
  entries?: PublicEntry[];
};

export const eur = (c: number) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
export const plural = (n: number, w: string) => `${n} ${w}${Math.abs(n) > 1 ? "s" : ""}`;
export const cardNumber = (n: string) => `${n.slice(0, 4)} ${n.slice(4)}`;

/** Où en est le client : une seule règle, utilisée partout. */
export function progress(p: ProgramFace, c: Pick<CardFace, "stamps" | "balance_cents">) {
  if (p.mode === "cagnotte") return { ready: c.balance_cents > 0, ratio: 0, left: 0, rewards: 0 };
  const rewards = Math.floor(c.stamps / p.stamps_goal);
  return { ready: rewards > 0, ratio: Math.min(c.stamps / p.stamps_goal, 1), left: Math.max(p.stamps_goal - c.stamps, 0), rewards };
}

export function progressText(p: ProgramFace, c: Pick<CardFace, "stamps" | "balance_cents">): string {
  if (p.mode === "cagnotte") return c.balance_cents > 0 ? `${eur(c.balance_cents)} à utiliser` : `${p.percent} % de chaque achat crédité`;
  const { ready, left } = progress(p, c);
  return ready ? `Récompense prête : ${p.reward_label}` : `Plus que ${plural(left, "passage")} avant : ${p.reward_label}`;
}

export function entryText(e: PublicEntry, p: ProgramFace): { label: string; value: string } {
  const value = e.amount_cents ? `${e.amount_cents > 0 ? "+" : "−"}${eur(Math.abs(e.amount_cents))}`
    : e.stamps ? `${e.stamps > 0 ? "+" : "−"}${plural(Math.abs(e.stamps), "tampon")}` : "";
  const label = e.kind === "earn" ? "Passage validé" : e.kind === "redeem" ? (e.stamps ? `Récompense utilisée : ${p.reward_label}` : "Cagnotte utilisée") : "Correction du professionnel";
  return { label, value };
}

const mix = (hex: string, to: string, t: number) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - t) + parseInt(to.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");

/** Couleurs de la carte. Texte blanc : fond assombri jusqu'à 7:1, pour rester au-dessus de 4,5:1 même sous un reflet.
 *  Le dégradé s'éloigne toujours de la couleur du texte. */
export function palette(business: Business, p: ProgramFace) {
  const pair = brandPair(p.card_color || business.color), fg = pair.fg, light = fg !== "#ffffff";
  let bg = pair.bg;
  for (let i = 0; !light && i < 40 && contrast(bg, fg) < 7; i++) bg = mix(bg, "#000000", 0.05);
  const far = light ? "#ffffff" : "#000000";
  return { bg, fg, light, deep: mix(bg, far, light ? 0.4 : 0.34), edge: mix(bg, light ? "#000000" : "#ffffff", 0.22), rim: mix(bg, "#ffffff", 0.45) };
}
