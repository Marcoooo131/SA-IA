// « Mes cartes » : liste gardée uniquement sur ce téléphone (aucun compte à créer, rien d'envoyé à Veanio).
import type { PublicCard } from "./model";

export type SavedCard = { token: string; added_at: string; view: PublicCard };
const KEY = "veanio.cartes";

export function savedCards(): SavedCard[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v.filter((c) => c?.token && c?.view?.card) : []; } catch { return []; }
}
function write(cards: SavedCard[]) { try { localStorage.setItem(KEY, JSON.stringify(cards.slice(0, 60))); } catch { /* stockage plein ou bloqué */ } }

export function saveCard(token: string, view: PublicCard) {
  const cards = savedCards(), i = cards.findIndex((c) => c.token === token);
  const light = { ...view, entries: undefined };
  if (i >= 0) cards[i] = { ...cards[i], view: light }; else cards.unshift({ token, added_at: new Date().toISOString(), view: light });
  write(cards);
}
export function removeCard(token: string) { write(savedCards().filter((c) => c.token !== token)); }

/** Lien, QR code ou jeton d'une carte → jeton ; lien d'inscription d'un commerce → son adresse. */
export function readCode(value: string): { token: string } | { join: string } | null {
  const card = value.match(/[?&]c=([A-Za-z0-9_-]{16,64})/);
  if (card) return { token: card[1] };
  const join = /fidelite\/inscription/.test(value) && value.match(/[?&]slug=([a-z0-9-]{1,80})/i);
  if (join) return { join: join[1] };
  return /^[A-Za-z0-9_-]{16,64}$/.test(value.trim()) ? { token: value.trim() } : null;
}
