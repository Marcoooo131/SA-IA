// Démonstration des vidéos repérées : exemples fictifs, gardés en mémoire jusqu'au rechargement.
import type { Trend } from "../trends";

const make = (id: string, title: string, trade: string, theme: string, likes: number): Trend => ({ id, network: "tiktok", url: "https://www.tiktok.com/", title, author: "exemple", trade, theme, views: null, likes, posted_on: null, source: "selection", status: "nouvelle", seen_at: new Date().toISOString() });
let items = [make("t1", "La cliente en retard (exemple)", "coiffure", "retard", 48000), make("t2", "Le client et son cousin expert (exemple)", "garage", "expert", 21000), make("t3", "La blague du vendredi (exemple)", "artisan", "blague", 12000), make("t4", "La cliente qui ne vient pas (exemple)", "ongles", "lapin", 9400)];

/** Réponses de /api/crm/tendances. */
export function demoTrends(method: string, path: string, body: unknown): unknown {
  const id = path.split("/")[3], b = (body ?? {}) as { url?: string; title?: string; trade?: string; status?: Trend["status"] };
  if (method === "POST") { items = [{ ...make(`t${Date.now()}`, b.title || "Votre vidéo", b.trade || "tous", "autre", 0), url: b.url!, likes: null, source: "equipe" }, ...items]; return { id: items[0].id }; }
  if (id) { items = items.map((t) => (t.id === id ? { ...t, status: b.status! } : t)); return { ok: true }; }
  return { ready: true, auto: true, items: items.filter((t) => t.status !== "ecartee") };
}
