// Démonstration des publications : gardées en mémoire jusqu'au rechargement, rien n'est envoyé à un réseau.
import type { Net, PubFile, Publication, Target } from "../publications";

let n = 0;
const uid = () => `pub-demo-${++n}`;
const inDays = (d: number, h: number) => { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(h, 30, 0, 0); return x.toISOString(); };
const target = (network: Net, status: Target["status"], url: string | null = null): Target => ({ network, mode: network === "instagram" ? "auto" : "manuel", status, url, error: null, published_at: status === "publie" ? inDays(-2, 18) : null });
const make = (caption: string, targets: Target[], day: number | null, extra: Partial<Publication> = {}): Publication => ({
  id: uid(), caption, cover_ms: 0, ai_label: false, scheduled_at: day === null ? null : inDays(day, 18), validated_at: targets[0].status === "brouillon" ? null : inDays(-1, 9), created_at: inDays(-3, 9),
  state: "brouillon", files: [], files_gone: false, targets, ...extra });
let items: Publication[] | null = null;
const all = () => (items ??= [
  make("Vous coupez, le téléphone sonne. Personne ne décroche.\n\nVeanio envoie un SMS avec votre lien de réservation.\n\n#coiffeur #veanio", [target("instagram", "publie"), target("tiktok", "a_faire")], 0),
  make("22 h, votre journée est finie. Votre client, lui, veut réserver.\n\n#rendezvousenligne #veanio", [target("instagram", "programme"), target("tiktok", "programme")], 2),
  make("Les coulisses de la semaine", [target("instagram", "brouillon")], null),
]);
const state = (p: Publication): Publication => ({ ...p, state: !p.validated_at ? "brouillon" : (["echec", "a_faire", "envoi", "programme"] as const).find((s) => p.targets.some((t) => t.status === s)) ?? "publie" });

export function attach(fileId: string, url: string) { for (const p of all()) for (const f of p.files) if (f.id === fileId) f.url = url; }

/** Réponses de /api/crm/publications. */
export function demoPublications(method: string, path: string, body: unknown): unknown {
  const [, , , id, step, sub, last] = path.split("/"), b = (body ?? {}) as Record<string, unknown>, list = all();
  if (!id) {
    if (method === "GET") return { ready: true, auto: { instagram: true, tiktok: false }, items: list.map(state) };
    const p = make(b.caption as string, (b.networks as Net[]).map((x) => target(x, "brouillon")), null, { scheduled_at: b.scheduled_at as string | null, cover_ms: b.cover_ms as number, ai_label: b.ai_label as boolean, created_at: new Date().toISOString() });
    list.unshift(p);
    return state(p);
  }
  const p = list.find((x) => x.id === id)!;
  if (!step && method === "DELETE") { items = list.filter((x) => x.id !== id); return { ok: true }; }
  if (!step) Object.assign(p, { caption: b.caption, cover_ms: b.cover_ms, ai_label: b.ai_label, scheduled_at: b.scheduled_at, targets: (b.networks as Net[]).map((x) => p.targets.find((t) => t.network === x) ?? target(x, "brouillon")) });
  if (step === "fichiers" && method === "POST" && !sub) { const f: PubFile = { id: uid(), mime: b.mime as string, bytes: b.bytes as number, ready: false, url: null }; p.files.push(f); return { id: f.id, upload_url: "demo" }; }
  if (step === "fichiers" && last === "recu") p.files.find((f) => f.id === sub)!.ready = true;
  if (step === "fichiers" && method === "DELETE") p.files = p.files.filter((f) => f.id !== sub);
  if (step === "valider") {
    p.validated_at = new Date().toISOString();
    if (b.now) p.scheduled_at = p.validated_at;
    for (const t of p.targets) { t.status = !b.now ? "programme" : t.mode === "auto" ? "publie" : "a_faire"; if (t.status === "publie") t.published_at = p.validated_at; }
  }
  if (step === "reprendre") { p.validated_at = null; for (const t of p.targets) t.status = "brouillon"; }
  if (sub === "publie") Object.assign(p.targets.find((t) => t.network === step)!, { status: "publie", url: (b.url as string) || null, published_at: new Date().toISOString() });
  return state({ ...p, files: [...p.files] });
}
