// Démonstration du coût de l'IA : montants fictifs, gardés jusqu'au rechargement de la page.
import type { AiCosts, Credit } from "../ia";
import { addDays } from "../pilot";

let noted = { usd: 10, at: new Date(Date.now() - 12 * 86_400_000).toISOString(), used: 3.12 };

export function demoAi(method: string, body?: unknown): unknown {
  if (method === "PUT") { noted = { usd: (body as { usd: number | null }).usd ?? 10, at: new Date().toISOString(), used: 0 }; return { ok: true }; }
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const days = Array.from({ length: 30 }, (_, i) => { const questions = i < 6 ? 0 : 20 + ((i * 37) % 45); return { day: addDays(today, i - 29), questions, cost_usd: Math.round(questions * 0.0055 * 1000) / 1000 }; });
  const now = days.filter((d) => d.day.slice(0, 7) === today.slice(0, 7)), sum = (k: "cost_usd" | "questions") => now.reduce((s, d) => s + d[k], 0), cost = sum("cost_usd"), asked = sum("questions");
  const left = Math.max(0, noted.usd - noted.used);
  const credit: Credit = { provider: "claude", label: "Claude", configured: true, url: "https://platform.claude.com/spending/billing", amount_usd: noted.usd, at: noted.at, used_usd: noted.used, left_usd: left, level: left <= 0 ? "vide" : left <= noted.usd * 0.2 ? "bas" : "ok", refused_at: null, days_left: Math.floor(left / 0.23) };
  const base = { provider: "Claude", free: false, active: true, failed: 0, unpriced: 0 };
  return { ready: true, today, configured: true, cost_today_usd: days[29].cost_usd, questions_today: days[29].questions, cost_month_usd: cost, cost_previous_usd: 0.84, questions_month: asked, failed_month: 0, unpriced_month: 0,
    per_question_usd: asked ? cost / asked : null, days, credits: [credit], limit_usd: 1, limit_questions: 300, prices_on: "2026-12-28", models: [
      { ...base, key: "claude:claude-sonnet-5-6", name: "claude-sonnet-5-6", usd_in: 2, usd_out: 10, questions: Math.round(asked * 0.2), tokens_in: asked * 1800, tokens_out: asked * 90, cost_usd: cost * 0.85 },
      { ...base, key: "claude:claude-haiku-5-5", name: "claude-haiku-5-5", usd_in: 0.1, usd_out: 0.5, questions: asked - Math.round(asked * 0.2), tokens_in: asked * 6400, tokens_out: asked * 310, cost_usd: cost * 0.15 }] } satisfies AiCosts;
}
