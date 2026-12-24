import "server-only";
import type { PublicPageData } from "./public";

const API_URL = process.env.VENIO_API_URL ?? "http://127.0.0.1:8000";

export async function getPublicPage(slug: string): Promise<PublicPageData | null> {
  const res = await fetch(`${API_URL}/api/public/${encodeURIComponent(slug)}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

export type PublicPlans = {
  plans: { code: string; name: string; monthly_cents: number; yearly_cents: number; entitlements: Record<string, unknown> }[];
  packs: { code: string; credits: number; cents: number; name: string }[];
  trial_days: number; currency: string; taxes: string;
};

/** Offres publiques (page Tarifs) : relues au plus toutes les 10 minutes. */
export async function getPublicPlans(): Promise<PublicPlans | null> {
  try {
    const res = await fetch(`${API_URL}/api/plans`, { next: { revalidate: 600 } });
    return res.ok ? res.json() : null;
  } catch {
    return null;
  }
}

/** Annuaire public : résultats à jour à chaque visite (nouvelles inscriptions, abonnements). */
export async function searchDirectory(query: import("./directory").DirectoryQuery, page: number): Promise<import("./directory").DirectoryResult> {
  const q = new URLSearchParams({ page: String(page) });
  for (const [k, v] of Object.entries(query)) if (v) q.set(k, v);
  const ville = query.ville;
  const res = await fetch(`${API_URL}/api/directory/search?${q}`, { cache: "no-store" });
  if (res.status === 422) return { items: [], page, has_more: false, trade: null, place: ville || null };
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

/** Vrai si l'annuaire n'a aucun résultat pour cette recherche. En cas de panne de l'API : faux (on ne désindexe pas sur une panne). */
export async function isEmpty(query: import("./directory").DirectoryQuery): Promise<boolean> {
  try { return (await searchDirectory(query, 1)).items.length === 0; } catch { return false; }
}

export async function getSitemapEntries(): Promise<{ pros: string[]; places: { vertical: string; city: string }[] }> {
  try {
    const res = await fetch(`${API_URL}/api/directory/sitemap`, { next: { revalidate: 3600 } });
    if (res.ok) return await res.json();
  } catch {
    // API injoignable pendant la construction : plan du site limité aux pages fixes.
  }
  return { pros: [], places: [] };
}
