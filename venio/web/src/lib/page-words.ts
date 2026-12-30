// Composer une page à partir d'une phrase, sans IA : des mots reconnus, puis une composition tirée au sort dans ce qui leur va.
// Sert quand l'IA n'est pas activée, quand elle ne répond pas, et dans la démonstration.
import { type Corners, FONTS, type HeroShape, type Intro, PALETTES, type PageDesign, TEMPLATES, type Template, blockOf, colorsOf, compose, fromBrand, theme } from "./page-design";

type Hint = { palettes?: string[]; fonts?: string[]; template?: Template; corners?: Corners; intro?: Intro };
const DARK = ["nuit", "minuit", "velours", "sapin", "graphite"], LIGHT = Object.keys(PALETTES).filter((k) => !DARK.includes(k));
// Français et portugais, sans accents. Le premier trouvé l'emporte pour chaque réglage.
const HINTS: [RegExp, Hint][] = [
  [/bureau de nuit|ville|neon|enseigne|cidade/, { template: "nuit", intro: "lumiere" }], [/devanture|boutique|vitrine|montra/, { template: "devanture" }], [/magazine|mode\b|editorial|revista/, { template: "magazine" }],
  [/affiche|cartaz/, { template: "affiche" }], [/plan\b|technique|chantier|tecnic/, { template: "atelier", fonts: ["technique", "atelier"] }], [/cinema|plein ecran/, { template: "cinema" }],
  [/rose|rosa/, { palettes: ["petale", "velours"] }], [/bleu|azul/, { palettes: ["azur", "encre", "acier"] }], [/vert|verde/, { palettes: ["sauge", "sapin", "menthe", "olive"] }], [/violet|lilas|lavande|roxo/, { palettes: ["lavande"] }],
  [/jaune|amarel/, { palettes: ["citron"] }], [/terracotta|terre\b|terra\b/, { palettes: ["brique", "cacao", "olive"] }], [/rouge|brique|corail|vermelh/, { palettes: ["corail", "brique"] }], [/orange|laranja/, { palettes: ["graphite", "nuit", "corail"] }], [/beige|creme|marron|bois|castanh|bege/, { palettes: ["cacao", "aube", "craie"] }],
  [/noir|preto/, { palettes: ["nuit", "graphite"] }], [/blanc|branc/, { palettes: ["craie", "encre"] }],
  [/sombre|nuit|fonce|escur|noite/, { palettes: DARK }], [/clair|lumineu|jour|clar[oa]|luminos/, { palettes: LIGHT }],
  [/chic|elegan|luxe|haut de gamme|raffine|premium|sofistic/, { fonts: ["couture", "salon", "deco"], corners: "net" }], [/simple|sobre|minimal|epure|simples/, { fonts: ["moderne", "librairie"], corners: "doux" }],
  [/doux|douce|tendre|apais|zen|calme|suave|tranquil/, { fonts: ["doux", "salon", "maison"], corners: "rond" }], [/pop|fun|joyeu|colore|energi|alegre|divertid/, { fonts: ["pop", "studio"], corners: "rond" }],
  [/moderne|contemporain|moderno/, { fonts: ["moderne", "studio", "technique"] }], [/retro|annees 20|ancien|vintage/, { fonts: ["deco", "librairie"] }], [/chaleureu|convivial|familial|acolhedor/, { fonts: ["maison", "manuscrit"], corners: "rond" }], [/barbier|barber|viril|brut/, { fonts: ["barbier"], corners: "net" }],
];
const flat = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const TITLE: HeroShape["title"][] = ["sobre", "grand", "geant"];

/** Une retouche précise (« plus sombre », « titre plus grand ») ne change que cela. Rend `null` quand il faut composer. */
function retouch(t: string, d: PageDesign): { design: PageDesign; steps: string[] } | null {
  const steps: string[] = [], c = colorsOf(d), out = { ...d };
  if (/\bplus sombre|assombri|mais escur/.test(t)) { out.colors = theme(d).dark ? { ...c, bg: "#08080a" } : fromBrand(c.brand, c.accent, "sombre"); steps.push("Un fond plus sombre"); }
  else if (/\bplus clair|eclairci|mais clar/.test(t)) { out.colors = fromBrand(c.brand, c.accent, "clair"); steps.push("Un fond plus clair"); }
  const bigger = /(titre|nom|nome).*(plus grand|geant|enorme|maior)|agrandi/.test(t), smaller = /(titre|nom|nome).*(plus petit|discret|menor)/.test(t);
  if ((bigger || smaller) && d.template === "libre") { out.hero = { ...d.hero, title: TITLE[Math.max(0, Math.min(2, TITLE.indexOf(d.hero.title) + (bigger ? 1 : -1)))] }; steps.push(bigger ? "Votre nom en plus grand" : "Votre nom en plus petit"); }
  if (/sans (animation|mouvement)|sem anima/.test(t)) { out.intro = "aucune"; out.motion = "aucun"; steps.push("Plus aucune animation"); }
  return steps.length ? { design: out, steps } : null;
}

export function fromWords(words: string, vertical: string, d: PageDesign, seed: number, texts: boolean): { design: PageDesign; steps: string[] } {
  const t = flat(words), small = retouch(t, d);
  if (small) return small;
  const want: Hint = {};
  for (const [rule, h] of HINTS) if (rule.test(t)) for (const k of Object.keys(h) as (keyof Hint)[]) if (want[k] === undefined) Object.assign(want, { [k]: h[k] });
  const look = compose(seed, vertical, { template: want.template ?? "libre", ...want }), old = new Map(d.sections.map((s) => [s.key, s])), kept = d.sections.filter((s) => blockOf(d, s.key));
  const design: PageDesign = { ...d, ...look, hero: { ...look.hero, over: d.hero.over, ...(/sombre|nuit|noir|clair|blanc|simple|sobre|minimal|epure|escur|preto|claro|branc/.test(t) ? { tone: "fond" as const } : {}) }, sections: look.sections.map((s) => ({ ...s, on: old.get(s.key)?.on ?? s.on, title: old.get(s.key)?.title })) };
  design.sections.splice(2, 0, ...kept);
  if (texts && !d.blocks.length) {   // vrai pour toutes les entreprises : c'est ce que la page fait
    design.blocks = [{ id: "etapes", kind: "etapes", text: "", items: [{ t: "Choisissez", d: "Votre prestation, avec sa durée." }, { t: "Réservez", d: "L'horaire libre qui vous va." }, { t: "C'est confirmé", d: "Vous recevez une confirmation." }] }];
    design.sections.splice(2, 0, { key: "bloc_etapes", on: true, title: "Comment ça se passe", tone: "surface", head: "haut" });
  }
  return { design, steps: [`Mise en page « ${TEMPLATES[design.template].label} »`, `Couleurs « ${PALETTES[design.palette].label} »`, `Police « ${FONTS[design.font].label} »`] };
}
