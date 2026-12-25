import type { Rule } from "@/components/hr/parts";

const DAY = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const h = (t: string) => { const [a, b] = t.split(":"); return `${Number(a)}\u00a0h${b === "00" ? "" : `\u00a0${b}`}`; };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const week = (days: number[], ...slots: [string, string][]): Rule[] => days.flatMap((weekday) => slots.map(([start_time, end_time]) => ({ weekday, start_time, end_time })));

export const PRESETS: { key: string; rules: Rule[] }[] = [
  { key: "bureau", rules: week([1, 2, 3, 4, 5], ["09:00", "12:00"], ["14:00", "18:00"]) },
  { key: "commerce", rules: week([2, 3, 4, 5, 6], ["09:00", "19:00"]) },
  { key: "tous", rules: week([1, 2, 3, 4, 5, 6, 7], ["08:00", "20:00"]) },
];

/** Deux semaines identiques, quel que soit l'ordre des plages. */
export const sameWeek = (a: Rule[], b: Rule[]) => sign(a) === sign(b);
const sign = (r: Rule[]) => r.map((x) => `${x.weekday}${x.start_time.slice(0, 5)}${x.end_time.slice(0, 5)}`).sort().join();

/** « Lundi au vendredi » et « 9 h à 12 h, 14 h à 18 h », une ligne par groupe de jours aux mêmes heures. */
export function describeWeek(rules: Rule[]): { days: string; slots: string }[] {
  const byDay = Array.from({ length: 7 }, (_, i) => rules.filter((r) => r.weekday === i + 1).sort((a, b) => a.start_time.localeCompare(b.start_time)).map((r) => `${h(r.start_time.slice(0, 5))} à ${h(r.end_time.slice(0, 5))}`).join(", "));
  const out: { from: number; to: number; slots: string }[] = [];
  byDay.forEach((slots, i) => { if (!slots) return; const last = out.at(-1); if (last && last.slots === slots && last.to === i - 1) last.to = i; else out.push({ from: i, to: i, slots }); });
  return out.map((g) => ({ slots: g.slots, days: cap(g.from === g.to ? DAY[g.from] : g.to === g.from + 1 ? `${DAY[g.from]} et ${DAY[g.to]}` : `${DAY[g.from]} au ${DAY[g.to]}`) }));
}
