// Coût de l'IA (back-office) : types de /api/crm/ia et écriture des montants. Les fournisseurs facturent en dollars : rien n'est converti.
export type CreditLevel = "inconnu" | "ok" | "bas" | "vide";
export type RefusalKind = "credit" | "espace" | "cle" | "modele" | "demande";
export type Credit = {
  provider: "claude" | "openai" | "autre"; label: string; configured: boolean; url: string | null; amount_usd: number | null; at: string | null;
  used_usd: number | null; left_usd: number | null; level: CreditLevel; refusal: { kind: RefusalKind; at: string } | null; days_left: number | null;
};
export type AiModel = { key: string; name: string; provider: string; free: boolean; active: boolean; usd_in: number | null; usd_out: number | null; questions: number; failed: number; unpriced: number; tokens_in: number; tokens_out: number; cost_usd: number };
export type AiCosts = { ready: false } | {
  ready: true; today: string; configured: boolean; cost_today_usd: number; questions_today: number; cost_month_usd: number; cost_previous_usd: number; questions_month: number; failed_month: number; unpriced_month: number;
  per_question_usd: number | null; days: { day: string; cost_usd: number; questions: number }[]; models: AiModel[]; credits: Credit[]; limit_usd: number; limit_questions: number; prices_on: string;
};

/** « 4,80 $ », et plus de décimales quand le montant est minuscule : « 0,0021 $ ». `fine` : graduations d'un graphique (« 0,125 $ »). */
export function usd(n: number, fine = false): string {
  if (n > 0 && n < 0.0001) return "moins de 0,0001 $";
  return `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: n < (fine ? 1 : 0.1) ? 4 : 2 })} $`;
}
/** Un solde se lit au centime, arrondi vers le bas : mieux vaut annoncer un peu moins. */
export const balance = (n: number) => `${(Math.floor(n * 100 + 1e-6) / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`;
/** « claude-haiku-5-5 » devient « Claude Haiku 5.5 ». Un nom inconnu reste tel quel. */
export function modelName(name: string): string {
  const m = /^claude-([a-z]+)-(\d+)-(\d+)$/.exec(name);
  return m ? `Claude ${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}` : name;
}
export const dayAndHour = (iso: string) => {
  const d = new Date(iso), f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", ...o }).format(d);
  return `${f({ day: "numeric", month: "long" })} à ${f({ hour: "numeric", minute: "2-digit" }).replace(":", " h ")}`;
};
