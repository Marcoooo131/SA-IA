// Personnalisation de la page publique : modèles, palettes, polices, formes, animations.
// Tout est calculé ici (page publique, studio et démonstration) ; le serveur ne fait que vérifier et ranger les choix.
import { brandPair, contrast, luminance, mix, readable, shiftHue } from "./color";

export type Photo = { id: string; text?: string; x?: number; y?: number };
export type BeforeAfter = { before: Photo; after: Photo; text?: string };
export type TeamCard = { photo?: Photo | null; text?: string };
export type SectionKey = "reservation" | "prestations" | "galerie" | "avant_apres" | "equipe" | "presentation" | "avis" | "questions" | "infos";
export type Section = { key: SectionKey; on: boolean; title?: string };
export type Colors = { bg: string; ink: string; brand: string; accent: string };
export type Template = "classique" | "cinema" | "magazine" | "duo" | "mosaique" | "carte" | "affiche" | "atelier" | "devanture" | "galet";
export type Corners = "net" | "doux" | "rond";
export type Mask = "droit" | "arche" | "cercle" | "galet" | "biseau";
export type Texture = "aucun" | "points" | "quadrillage" | "rayures" | "grain" | "vagues" | "terrazzo";
export type Intro = "aucune" | "rideau" | "cercle" | "lettres" | "developpement" | "store";
export type Motion = "aucun" | "zoom" | "bandeau" | "parallaxe";
export type GalleryStyle = "mosaique" | "pellicule" | "polaroids" | "panorama";
export type PageDesign = {
  seed: number; template: Template; palette: string; colors?: Colors | null; font: string; corners: Corners; mask: Mask; texture: Texture;
  intro: Intro; motion: Motion; gallery_style: GalleryStyle; covers: Photo[]; gallery: Photo[]; before_after: BeforeAfter[];
  team: Record<string, TeamCard>; sections: Section[]; cta: string; notice: string; notice_until: string;
  links: { instagram: string; tiktok: string; facebook: string; site: string }; questions: { q: string; a: string }[];
};
/** Ce que renvoie le serveur : réglages complets, composition automatique d'une nouvelle page, ou rien (page d'origine). */
export type StoredDesign = Partial<PageDesign> & { auto?: boolean };
export type TeamMember = { id: string; name: string; job_title: string | null; color: string | null; text?: string; photo?: Photo | null };

// ----------------------------------------------------------------------------- modèles

export const TEMPLATES: Record<Template, { label: string; text: string; photo: boolean }> = {
  cinema: { label: "Cinéma", text: "Votre photo en plein écran, votre nom par-dessus.", photo: true },
  magazine: { label: "Magazine", text: "Grand titre posé sur la photo, comme une double page.", photo: true },
  duo: { label: "Côte à côte", text: "Une photo fixe d'un côté, la réservation de l'autre.", photo: true },
  mosaique: { label: "Mosaïque", text: "Plusieurs photos assemblées autour de votre nom.", photo: true },
  affiche: { label: "Affiche", text: "Votre nom en très grand. Parfait sans photo.", photo: false },
  devanture: { label: "Devanture", text: "Une vraie façade de boutique, avec store et enseigne.", photo: false },
  atelier: { label: "Atelier", text: "Un plan coté, pour les métiers techniques.", photo: false },
  galet: { label: "Galet", text: "Formes douces et rondes, photos découpées.", photo: true },
  carte: { label: "Carte de visite", text: "Tout au centre, idéal depuis Instagram.", photo: false },
  classique: { label: "Classique", text: "Bandeau, réservation et informations. Simple et direct.", photo: false },
};

// ----------------------------------------------------------------------------- palettes

export const PALETTES: Record<string, { label: string } & Colors> = {
  encre: { label: "Encre", bg: "#faf9f6", ink: "#14213d", brand: "#14213d", accent: "#f28c28" },
  craie: { label: "Craie", bg: "#ffffff", ink: "#161616", brand: "#161616", accent: "#e4002b" },
  minuit: { label: "Minuit", bg: "#0f1630", ink: "#eef1fb", brand: "#ffb84d", accent: "#7ea6ff" },
  velours: { label: "Velours", bg: "#2a0f1c", ink: "#fbeaf0", brand: "#f2a7c0", accent: "#e8c26a" },
  sapin: { label: "Sapin", bg: "#10291f", ink: "#eaf3ec", brand: "#d9e86b", accent: "#f0a868" },
  graphite: { label: "Graphite", bg: "#1c1d20", ink: "#f2f2f0", brand: "#ff6b3d", accent: "#9fb4c7" },
  sauge: { label: "Sauge", bg: "#eef2ea", ink: "#23312a", brand: "#3f6b52", accent: "#d98f5c" },
  petale: { label: "Pétale", bg: "#fdf0f2", ink: "#47202d", brand: "#b8335f", accent: "#f0a8a0" },
  lagon: { label: "Lagon", bg: "#e8f6f6", ink: "#0d3540", brand: "#00707f", accent: "#ff8a5c" },
  lavande: { label: "Lavande", bg: "#f2eefb", ink: "#2c2350", brand: "#5b3fa8", accent: "#f2b134" },
  citron: { label: "Citron", bg: "#fff7cc", ink: "#2b2a12", brand: "#2b2a12", accent: "#f0552b" },
  brique: { label: "Brique", bg: "#f7ebe4", ink: "#3b1a12", brand: "#a63a20", accent: "#2f6f73" },
  olive: { label: "Olive", bg: "#f1f0df", ink: "#2f3018", brand: "#5f6420", accent: "#c4573a" },
  azur: { label: "Azur", bg: "#edf4ff", ink: "#0f2a5c", brand: "#1457d9", accent: "#ffc23d" },
  menthe: { label: "Menthe", bg: "#e2f7ec", ink: "#123a2b", brand: "#0f7a53", accent: "#ff7aa8" },
  cacao: { label: "Cacao", bg: "#efe5da", ink: "#38241a", brand: "#6e4328", accent: "#c98a2b" },
  corail: { label: "Corail", bg: "#fff0ea", ink: "#40201a", brand: "#cf3f2a", accent: "#187a7a" },
  acier: { label: "Acier", bg: "#e9edf0", ink: "#1d2a33", brand: "#2b4a5e", accent: "#f2a900" },
};

// ----------------------------------------------------------------------------- polices (toutes hébergées par Veanio)

export type FontPair = { label: string; text: string; display: string; body: string; weight: number; track: string; size: number; lead: number; upper?: boolean; ratio: number };
const SANS = "ui-sans-serif, system-ui, sans-serif", SERIF = "ui-serif, Georgia, serif";
/** `ratio` : largeur moyenne d'une lettre, pour ajuster la taille des très grands titres au nom de l'entreprise. */
export const FONTS: Record<string, FontPair> = {
  moderne: { label: "Moderne", text: "Net et neutre", display: `"Inter Variable", ${SANS}`, body: `"Inter Variable", ${SANS}`, weight: 650, track: "-0.03em", size: 1, lead: 1.02, ratio: 0.56 },
  couture: { label: "Couture", text: "Contrastes élégants", display: `"Bodoni Moda Variable", ${SERIF}`, body: `"Figtree Variable", ${SANS}`, weight: 500, track: "-0.02em", size: 1.04, lead: 1.02, ratio: 0.53 },
  salon: { label: "Salon", text: "Fin et raffiné", display: `"Cormorant Variable", ${SERIF}`, body: `"Figtree Variable", ${SANS}`, weight: 600, track: "-0.02em", size: 1.2, lead: 0.95, ratio: 0.46 },
  maison: { label: "Maison", text: "Chaleureux", display: `"Fraunces Variable", ${SERIF}`, body: `"Inter Variable", ${SANS}`, weight: 550, track: "-0.025em", size: 1.04, lead: 1.02, ratio: 0.54 },
  atelier: { label: "Atelier", text: "Franc, un peu artisan", display: `"Bricolage Grotesque Variable", ${SANS}`, body: `"Bricolage Grotesque Variable", ${SANS}`, weight: 700, track: "-0.03em", size: 1.04, lead: 0.98, ratio: 0.52 },
  barbier: { label: "Barbier", text: "Haut et serré, en capitales", display: `"Big Shoulders Variable", ${SANS}`, body: `"Figtree Variable", ${SANS}`, weight: 800, track: "0", size: 1.28, lead: 0.9, upper: true, ratio: 0.45 },
  studio: { label: "Studio", text: "Large et créatif", display: `"Syne Variable", ${SANS}`, body: `"Figtree Variable", ${SANS}`, weight: 700, track: "-0.03em", size: 0.96, lead: 1.02, ratio: 0.7 },
  pop: { label: "Pop", text: "Rond et énergique", display: `"Unbounded Variable", ${SANS}`, body: `"Nunito Variable", ${SANS}`, weight: 600, track: "-0.04em", size: 0.8, lead: 1.08, ratio: 0.84 },
  doux: { label: "Doux", text: "Arrondi et rassurant", display: `"Nunito Variable", ${SANS}`, body: `"Nunito Variable", ${SANS}`, weight: 800, track: "-0.02em", size: 1.02, lead: 1.04, ratio: 0.55 },
  deco: { label: "Années 20", text: "Géométrique", display: `"Josefin Sans Variable", ${SANS}`, body: `"Figtree Variable", ${SANS}`, weight: 500, track: "-0.02em", size: 1.08, lead: 1, ratio: 0.52 },
  technique: { label: "Technique", text: "Précis", display: `"Space Grotesk Variable", ${SANS}`, body: `"Space Grotesk Variable", ${SANS}`, weight: 600, track: "-0.035em", size: 1, lead: 1.02, ratio: 0.55 },
  manuscrit: { label: "Manuscrit", text: "Comme écrit à la main", display: `"Caveat Variable", cursive`, body: `"Figtree Variable", ${SANS}`, weight: 700, track: "-0.01em", size: 1.34, lead: 0.9, ratio: 0.42 },
  librairie: { label: "Librairie", text: "Sérieux et généreux", display: `"Young Serif", ${SERIF}`, body: `"Figtree Variable", ${SANS}`, weight: 400, track: "-0.02em", size: 1, lead: 1.04, ratio: 0.55 },
};

export const CORNERS: Record<Corners, { label: string; control: string; card: string; frame: string }> = {
  net: { label: "Nets", control: "0px", card: "0px", frame: "0px" },
  doux: { label: "Doux", control: "6px", card: "10px", frame: "16px" },
  rond: { label: "Ronds", control: "14px", card: "22px", frame: "32px" },
};
export const MASKS: Record<Mask, string> = { droit: "Droite", arche: "Arche", cercle: "Cercle", galet: "Galet", biseau: "Biseau" };
export const TEXTURES: Record<Texture, string> = { aucun: "Uni", points: "Points", quadrillage: "Quadrillage", rayures: "Rayures", grain: "Grain", vagues: "Vagues", terrazzo: "Terrazzo" };
export const INTROS: Record<Intro, { label: string; text: string }> = {
  aucune: { label: "Aucune", text: "La page s'affiche directement." },
  rideau: { label: "Rideau", text: "Deux pans s'écartent et dévoilent la page." },
  cercle: { label: "Ouverture ronde", text: "L'image s'ouvre depuis le centre." },
  lettres: { label: "Lettre par lettre", text: "Votre nom se compose sous les yeux." },
  developpement: { label: "Photo qui se révèle", text: "La photo se développe, du flou au net." },
  store: { label: "Store qui se lève", text: "Les lamelles se relèvent, la boutique ouvre." },
};
export const MOTIONS: Record<Motion, { label: string; text: string }> = {
  aucun: { label: "Aucun", text: "Rien ne bouge." },
  zoom: { label: "Zoom lent", text: "Vos photos s'approchent tout doucement." },
  bandeau: { label: "Bandeau défilant", text: "Vos prestations défilent en continu." },
  parallaxe: { label: "Profondeur", text: "La photo glisse quand on fait défiler." },
};
export const GALLERIES: Record<GalleryStyle, { label: string; text: string }> = {
  mosaique: { label: "Mosaïque", text: "Tailles variées" }, pellicule: { label: "Pellicule", text: "À faire glisser" },
  polaroids: { label: "Polaroïds", text: "Posés en vrac" }, panorama: { label: "Panorama", text: "Une par une, en grand" },
};
export const SECTION_LABELS: Record<SectionKey, { label: string; title: string; text: string }> = {
  reservation: { label: "Réservation", title: "Prendre rendez-vous", text: "Toujours affichée" },
  prestations: { label: "Prestations", title: "Prestations", text: "Vos prestations, durées et prix" },
  galerie: { label: "Galerie", title: "En images", text: "Photos du lieu et de vos réalisations" },
  avant_apres: { label: "Avant / après", title: "Avant, après", text: "Deux photos à comparer en glissant" },
  equipe: { label: "Équipe", title: "L'équipe", text: "Portraits et spécialités" },
  presentation: { label: "Présentation", title: "À propos", text: "Votre texte de présentation" },
  avis: { label: "Avis clients", title: "Avis clients", text: "Seulement s'il y en a" },
  questions: { label: "Questions fréquentes", title: "Questions fréquentes", text: "Parking, paiement, retards…" },
  infos: { label: "Infos pratiques", title: "Infos pratiques", text: "Adresse, téléphone, horaires, réseaux" },
};
const ORDER: SectionKey[] = ["reservation", "prestations", "galerie", "avant_apres", "equipe", "presentation", "avis", "questions", "infos"];
const ORDERS: Partial<Record<Template, SectionKey[]>> = {
  magazine: ["presentation", "prestations", "reservation", "galerie", "avant_apres", "equipe", "avis", "questions", "infos"],
  cinema: ["prestations", "reservation", "galerie", "avant_apres", "equipe", "presentation", "avis", "questions", "infos"],
  mosaique: ["reservation", "equipe", "prestations", "avant_apres", "galerie", "presentation", "avis", "questions", "infos"],
  affiche: ["reservation", "prestations", "avant_apres", "galerie", "equipe", "presentation", "avis", "questions", "infos"],
  galet: ["presentation", "reservation", "equipe", "galerie", "avant_apres", "prestations", "avis", "questions", "infos"],
};
export const defaultSections = (t: Template): Section[] => (ORDERS[t] ?? ORDER).map((key) => ({ key, on: true }));

// ----------------------------------------------------------------------------- hasard reproductible

/** Même nombre de départ, même résultat : la page ne change pas d'une visite à l'autre. */
export function random(seed: number): () => number {
  let a = (seed ^ 0x9e3779b9) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hash(text: string): number { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 1; }

// Ce qui va bien à chaque métier : la composition automatique pioche dedans, jamais au hasard complet.
type Taste = { templates: Template[]; palettes: string[]; fonts: string[] };
const TASTES: Record<string, Taste> = {
  coiffure: { templates: ["affiche", "magazine", "devanture", "cinema", "duo", "galet", "mosaique", "carte"], palettes: ["velours", "craie", "graphite", "lagon", "brique", "citron", "sapin", "lavande", "minuit", "corail", "cacao", "sauge", "olive", "azur"], fonts: ["couture", "studio", "barbier", "deco", "salon", "atelier", "pop", "maison", "librairie"] },
  ongles: { templates: ["galet", "carte", "magazine", "affiche", "devanture", "duo", "mosaique"], palettes: ["petale", "velours", "lavande", "menthe", "corail", "minuit", "craie", "lagon", "citron", "brique", "sapin"], fonts: ["couture", "salon", "pop", "deco", "manuscrit", "doux", "studio", "maison"] },
  menage: { templates: ["galet", "carte", "duo", "affiche", "classique"], palettes: ["azur", "menthe", "lagon", "citron", "sauge"], fonts: ["doux", "atelier", "moderne", "pop"] },
  garde_enfants: { templates: ["galet", "carte", "affiche", "devanture"], palettes: ["citron", "menthe", "corail", "azur", "lavande", "sauge"], fonts: ["doux", "pop", "manuscrit", "maison"] },
  creche: { templates: ["galet", "devanture", "affiche", "duo"], palettes: ["menthe", "azur", "citron", "corail", "sauge"], fonts: ["doux", "pop", "maison", "librairie"] },
  pet_sitting: { templates: ["galet", "carte", "affiche", "magazine"], palettes: ["olive", "sauge", "corail", "cacao", "citron"], fonts: ["doux", "atelier", "manuscrit", "maison"] },
  bien_etre: { templates: ["galet", "magazine", "cinema", "carte", "duo"], palettes: ["sauge", "olive", "petale", "cacao", "lavande", "craie", "sapin"], fonts: ["couture", "salon", "manuscrit", "maison", "librairie"] },
  coaching: { templates: ["duo", "magazine", "carte", "classique", "affiche"], palettes: ["encre", "sauge", "azur", "craie", "corail", "sapin"], fonts: ["librairie", "studio", "moderne", "maison", "atelier"] },
  sport: { templates: ["affiche", "cinema", "atelier", "duo", "mosaique"], palettes: ["graphite", "citron", "lagon", "brique", "minuit", "acier"], fonts: ["barbier", "atelier", "pop", "technique"] },
  renovation: { templates: ["atelier", "affiche", "duo", "cinema", "mosaique", "magazine"], palettes: ["acier", "graphite", "brique", "azur", "olive", "encre", "citron", "sapin", "cacao"], fonts: ["technique", "atelier", "barbier", "librairie"] },
  garage: { templates: ["atelier", "affiche", "cinema", "devanture"], palettes: ["graphite", "acier", "craie", "minuit"], fonts: ["barbier", "technique", "atelier"] },
  demenagement: { templates: ["affiche", "atelier", "duo", "carte"], palettes: ["citron", "azur", "acier", "brique"], fonts: ["barbier", "atelier", "technique"] },
  immobilier: { templates: ["magazine", "duo", "cinema", "atelier"], palettes: ["encre", "sauge", "cacao", "acier", "sapin"], fonts: ["librairie", "couture", "maison", "deco"] },
};
const ANY: Taste = { templates: ["affiche", "galet", "duo", "magazine", "carte", "devanture", "cinema"], palettes: Object.keys(PALETTES), fonts: ["maison", "atelier", "studio", "librairie", "technique", "deco"] };
const FRIENDS: Record<Template, { corners: Corners[]; masks: Mask[]; textures: Texture[]; intros: Intro[]; motions: Motion[]; galleries: GalleryStyle[] }> = {
  classique: { corners: ["doux", "rond"], masks: ["droit"], textures: ["aucun", "points"], intros: ["aucune"], motions: ["aucun", "zoom"], galleries: ["mosaique"] },
  cinema: { corners: ["net", "doux"], masks: ["droit"], textures: ["aucun", "grain"], intros: ["developpement", "rideau", "cercle"], motions: ["zoom", "parallaxe"], galleries: ["panorama", "pellicule"] },
  magazine: { corners: ["net"], masks: ["droit", "arche", "biseau"], textures: ["aucun", "grain", "rayures"], intros: ["lettres", "developpement"], motions: ["parallaxe", "aucun"], galleries: ["mosaique", "panorama"] },
  duo: { corners: ["net", "doux", "rond"], masks: ["droit", "biseau"], textures: ["aucun", "points", "vagues"], intros: ["rideau", "developpement"], motions: ["zoom", "parallaxe"], galleries: ["pellicule", "mosaique"] },
  mosaique: { corners: ["net", "doux", "rond"], masks: ["droit"], textures: ["aucun", "grain"], intros: ["cercle", "store"], motions: ["zoom", "bandeau"], galleries: ["mosaique", "pellicule"] },
  carte: { corners: ["rond", "doux"], masks: ["cercle", "arche", "galet"], textures: ["vagues", "terrazzo", "points", "rayures"], intros: ["cercle", "lettres"], motions: ["aucun", "bandeau"], galleries: ["polaroids", "mosaique"] },
  affiche: { corners: ["net", "rond"], masks: ["cercle", "galet", "biseau"], textures: ["aucun", "grain", "terrazzo"], intros: ["lettres", "store"], motions: ["bandeau"], galleries: ["mosaique", "polaroids"] },
  atelier: { corners: ["net"], masks: ["droit", "biseau"], textures: ["quadrillage"], intros: ["lettres", "aucune"], motions: ["aucun", "bandeau"], galleries: ["panorama", "mosaique"] },
  devanture: { corners: ["doux", "net"], masks: ["arche", "droit"], textures: ["aucun", "rayures", "points"], intros: ["store", "rideau"], motions: ["bandeau", "aucun"], galleries: ["polaroids", "pellicule"] },
  galet: { corners: ["rond"], masks: ["galet", "cercle", "arche"], textures: ["vagues", "terrazzo", "points", "aucun"], intros: ["cercle", "developpement"], motions: ["zoom", "aucun"], galleries: ["polaroids", "pellicule"] },
};

const EMPTY: PageDesign = { seed: 1, template: "classique", palette: "encre", colors: null, font: "moderne", corners: "doux", mask: "droit", texture: "aucun", intro: "aucune", motion: "aucun", gallery_style: "mosaique",
  covers: [], gallery: [], before_after: [], team: {}, sections: [], cta: "", notice: "", notice_until: "", links: { instagram: "", tiktok: "", facebook: "", site: "" }, questions: [] };

/** Une composition cohérente et différente pour chaque nombre. Ne touche ni aux photos ni aux textes. */
export function compose(seed: number, vertical: string, template?: Template): Pick<PageDesign, "seed" | "template" | "palette" | "colors" | "font" | "corners" | "mask" | "texture" | "intro" | "motion" | "gallery_style" | "sections"> {
  const r = random(seed), pick = <T,>(l: T[]) => l[Math.floor(r() * l.length)], taste = TASTES[vertical] ?? ANY;
  const drawn = pick(taste.templates), t = template ?? drawn, f = FRIENDS[t];
  const palette = pick(taste.palettes), p = PALETTES[palette], turn = Math.round((r() - 0.5) * 34);   // teintes légèrement décalées : deux pages n'ont pas les mêmes couleurs
  const colors = { bg: shiftHue(p.bg, turn), ink: shiftHue(p.ink, turn), brand: shiftHue(p.brand, turn), accent: shiftHue(p.accent, -turn) };
  return { seed, template: t, palette, colors, font: pick(taste.fonts), corners: pick(f.corners), mask: pick(f.masks), texture: pick(f.textures), intro: pick(f.intros), motion: pick(f.motions),
    gallery_style: pick(f.galleries), sections: defaultSections(t) };
}

/** Réglages complets à partir de ce qui est enregistré. `legacy` : page jamais personnalisée, elle garde son apparence d'origine. */
export function resolveDesign(stored: StoredDesign | null | undefined, vertical: string, branding: { primary_color?: string; accent_color?: string } = {}): PageDesign & { legacy: boolean } {
  if (!stored) return { ...EMPTY, sections: defaultSections("classique"), colors: { bg: "#faf9f6", ink: "#14213d", brand: branding.primary_color ?? "#14213d", accent: branding.accent_color ?? "#f28c28" }, legacy: true };
  const base = stored.auto ? { ...EMPTY, ...compose(stored.seed ?? 1, vertical) } : { ...EMPTY, ...stored };
  if (!TEMPLATES[base.template]) base.template = "classique";
  if (!FONTS[base.font]) base.font = "moderne";
  if (!base.sections?.length) base.sections = defaultSections(base.template);
  return { ...base, links: { ...EMPTY.links, ...base.links }, legacy: false };
}

export const colorsOf = (d: Pick<PageDesign, "palette" | "colors">): Colors => d.colors ?? PALETTES[d.palette] ?? PALETTES.encre;

// ----------------------------------------------------------------------------- thème

export type Theme = { vars: Record<string, string>; dark: boolean; colors: Colors; brand: string; fg: string };
/** Toutes les couleurs de la page à partir de quatre : contrastes garantis (4,5:1) quelle que soit la palette. */
export function theme(d: PageDesign & { legacy?: boolean }): Theme {
  const raw = colorsOf(d), dark = luminance(raw.bg) < 0.18;
  const surface = dark ? mix(raw.bg, "#ffffff", 0.07) : mix(raw.bg, "#ffffff", 0.72);
  const ink = readable(raw.ink, raw.bg, 7);
  // Fond sombre : la couleur de marque doit aussi se détacher du fond (boutons, contours, icônes).
  const pair = dark ? { bg: readable(raw.brand, surface, 4.5), fg: "" } : brandPair(raw.brand);
  const fg = pair.fg || (contrast(pair.bg, raw.bg) >= 4.5 ? raw.bg : "#ffffff");
  const font = FONTS[d.font] ?? FONTS.moderne, c = CORNERS[d.corners];
  const vars: Record<string, string> = {
    "--brand": pair.bg, "--brand-fg": fg, "--brand-accent": raw.accent,
    "--brand-text": readable(raw.brand, dark ? surface : mix(raw.bg, "#000000", 0.02), 4.5), "--accent-fg": [raw.ink, raw.bg, "#ffffff", "#000000"].reduce((a, b) => (contrast(a, raw.accent) >= 4.5 || contrast(a, raw.accent) >= contrast(b, raw.accent) ? a : b)),
    "--pp-display": font.display, "--pp-weight": String(font.weight), "--pp-track": font.track, "--pp-size": String(font.size), "--pp-lead": String(font.lead), "--pp-case": font.upper ? "uppercase" : "none",
    "--font-sans": font.body, "--radius-control": c.control, "--radius-card": c.card, "--radius-frame": c.frame,
  };
  if (!d.legacy) Object.assign(vars, {
    "--color-paper": raw.bg, "--color-surface": surface, "--color-ink": ink, "--color-ink-muted": readable(mix(ink, raw.bg, 0.24), dark ? surface : raw.bg, 5), "--color-ink-subtle": readable(mix(ink, raw.bg, 0.36), dark ? surface : raw.bg, 4.6),
    "--color-sunken": mix(raw.bg, ink, dark ? 0.12 : 0.06), "--color-line": mix(raw.bg, ink, dark ? 0.2 : 0.13), "--color-line-strong": mix(raw.bg, ink, dark ? 0.36 : 0.28),
    ...(dark ? { "--color-danger": "#ffa398", "--color-danger-soft": mix(raw.bg, "#ff6b5c", 0.2), "--color-success": "#86d9a8", "--color-success-soft": mix(raw.bg, "#3fbf7a", 0.2),
      "--color-warning": "#f5cf7a", "--color-warning-soft": mix(raw.bg, "#f5b83d", 0.18), "--color-info": "#a9c8ff", "--color-info-soft": mix(raw.bg, "#5b8def", 0.22), "color-scheme": "dark" } : {}),
  });
  return { vars, dark: dark && !d.legacy, colors: { ...raw, ink }, brand: pair.bg, fg };
}

/** Motif de fond, dessiné en SVG à la couleur de la page. */
export function textureImage(t: Texture, color: string, accent: string, seed: number): { image: string; size: string } | null {
  const svg = (w: number, h: number, body: string) => ({ image: `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${body}</svg>`)}")`, size: `${w}px ${h}px` });
  if (t === "points") return svg(22, 22, `<circle cx='3' cy='3' r='1.4' fill='${color}' fill-opacity='.22'/>`);
  if (t === "quadrillage") return svg(120, 120, `<path d='M0 .5H120M.5 0V120' stroke='${color}' stroke-opacity='.2'/><path d='M24 0V120M48 0V120M72 0V120M96 0V120M0 24H120M0 48H120M0 72H120M0 96H120' stroke='${color}' stroke-opacity='.08'/>`);
  if (t === "rayures") return svg(40, 40, `<path d='M0 0H20V40H0Z' fill='${color}' fill-opacity='.045'/>`);
  if (t === "grain") return svg(180, 180, `<filter id='g'><feTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 .55 0'/></filter><rect width='180' height='180' filter='url(#g)' opacity='.2'/>`);
  if (t === "vagues") return svg(120, 40, `<path d='M0 20Q15 4 30 20T60 20T90 20T120 20' fill='none' stroke='${color}' stroke-opacity='.13' stroke-width='2'/>`);
  if (t === "terrazzo") {
    const r = random(seed + 7);
    const chips = Array.from({ length: 26 }, () => { const x = 14 + r() * 212, y = 14 + r() * 212, s = 3 + r() * 8, a = r() * 6.28;
      const pts = [0, 1.4, 2.7, 4.4].map((k) => `${(x + Math.cos(a + k) * s * (0.6 + r() * 0.6)).toFixed(1)},${(y + Math.sin(a + k) * s * (0.6 + r() * 0.6)).toFixed(1)}`).join(" ");
      return `<polygon points='${pts}' fill='${r() > 0.5 ? accent : color}' fill-opacity='${r() > 0.5 ? ".17" : ".09"}'/>`; });
    return svg(240, 240, chips.join(""));
  }
  return null;
}

/** Largeur approximative d'un mot, en lettres moyennes : un W prend bien plus de place qu'un i. */
export function breadth(word: string, upper = false): number {
  let n = 0;
  for (const c of word) n += /[WM]/.test(upper ? c.toUpperCase() : c) ? 1.76 : upper ? (/[IiJj'’1.-]/.test(c) ? 0.55 : 1.04) : /[mw]/.test(c) ? 1.5 : /[A-Z0-9ÀÂÉÈÊÎÔÛ&]/.test(c) ? 1.24 : /[iljtfr'’.-]/.test(c) ? 0.66 : 1;
  return n;
}
/** Taille d'un très grand titre pour que le mot le plus long tienne toujours dans la largeur (en % de la largeur de l'écran). */
export function fitWord(text: string, font: string, share: number, max: number): string {
  const f = FONTS[font] ?? FONTS.moderne, longest = Math.max(4, ...text.split(/\s+/).map((w) => breadth(w, f.upper)));
  return `min(${max}rem, ${(share / (longest * f.ratio * 1.04)).toFixed(2)}cqw)`;
}

export type Mood = "clair" | "teinte" | "sombre";
/** Palette complète à partir d'une seule couleur de marque. */
export function fromBrand(brand: string, accent: string, mood: Mood): Colors {
  if (mood === "sombre") return { bg: mix(brand, "#0c0c10", 0.84), ink: mix(brand, "#ffffff", 0.93), brand: readable(brand, "#1f1f24", 5), accent };
  return { bg: mix(brand, "#ffffff", mood === "teinte" ? 0.86 : 0.965), ink: mix(brand, "#101014", 0.8), brand, accent };
}

// ----------------------------------------------------------------------------- couleurs tirées d'une photo

/** Palette proposée d'après les couleurs dominantes (échantillon de pixels RVB). */
export function paletteFromPixels(px: Uint8ClampedArray, darkMode = false): Colors {
  const buckets = new Map<number, { r: number; g: number; b: number; n: number }>();
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 200) continue;
    const k = ((px[i] >> 5) << 10) | ((px[i + 1] >> 5) << 5) | (px[i + 2] >> 5), b = buckets.get(k) ?? { r: 0, g: 0, b: 0, n: 0 };
    b.r += px[i]; b.g += px[i + 1]; b.b += px[i + 2]; b.n++; buckets.set(k, b);
  }
  const hex = (c: { r: number; g: number; b: number; n: number }) => "#" + [c.r, c.g, c.b].map((v) => Math.round(v / c.n).toString(16).padStart(2, "0")).join("");
  const hsl = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    return { h: d ? (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 : 0, s: d ? d / (1 - Math.abs(mx + mn - 1) || 1) : 0, l: (mx + mn) / 2 }; };
  const list = [...buckets.values()].sort((a, b) => b.n - a.n).slice(0, 40).map((c) => ({ hex: hex(c), n: c.n, ...hsl(hex(c)) }));
  if (!list.length) return PALETTES.encre;
  const score = (c: (typeof list)[number]) => c.s * (1 - Math.abs(c.l - 0.45) * 1.3) * Math.log(c.n + 2);
  const vivid = [...list].sort((a, b) => score(b) - score(a)), main = vivid[0];
  const second = vivid.find((c) => Math.min(Math.abs(c.h - main.h), 360 - Math.abs(c.h - main.h)) > 45 && c.s > 0.15) ?? vivid[1] ?? main;
  if (darkMode) return { bg: mix(main.hex, "#0b0b0e", 0.86), ink: mix(main.hex, "#ffffff", 0.92), brand: readable(main.hex, "#1c1c20", 5), accent: readable(second.hex, "#1c1c20", 4) };
  return { bg: mix(main.hex, "#ffffff", 0.9), ink: mix(main.hex, "#101010", 0.82), brand: readable(main.hex, "#ffffff", 4.6), accent: second.hex };
}
