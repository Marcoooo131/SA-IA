// La plongée : la caméra avance dans la photo du bureau jusqu'à entrer dans l'objet touché.
// L'image reste nette parce qu'on ne l'agrandit pas : chaque objet a été photographié de plus en plus près (scripts/decor),
// et ces gros plans sont superposés au millimètre. Tout est animé par la carte graphique, la page reste libre de charger la suite.
import { calm } from "@/lib/motion";
import INFO from "@/content/decor.json";
import { poser, type Quad } from "./poser";

export type Cible = "anneau" | "ecran" | "appel" | "ville";
type Plan = { x: number; y: number; w: number; h: number; pw: number; ph: number };
type Sens = { w: number; h: number; anneau: [number, number]; trou: number; pc: Quad; tel: Quad; ville: [number, number]; plans: Record<string, Plan> };
const GROS = INFO.gros as unknown as { l: Sens; p: Sens }, base = process.env.NEXT_PUBLIC_BASE_PATH ?? "", IMAGES = 48;
const SUITE: Record<Cible, string[]> = { anneau: ["table", "lampe", "anneau"], ecran: ["table"], appel: ["table", "tel"], ville: ["ville1", "ville2"] };
const ECRANS = { ecran: { src: "net-ecran", L: 2880, H: 1620, coins: 0 }, appel: { src: "net-appel", L: 1290, H: 2751, coins: 0.15 } } as const;

const sens = () => (window.innerWidth <= window.innerHeight ? "p" : "l") as "l" | "p";
const nom = (s: "l" | "p", aube: boolean, plan: string) => { const p = s === "p" ? "-p" : ""; return `${base}/decor/${plan === "fond" ? `bureau${p}-${aube ? "aube" : "tout"}` : `gros${p}-${aube && !plan.startsWith("ville") ? "aube-" : ""}${plan}`}.avif`; };
const fichiers = (c: Cible, aube: boolean) => [...SUITE[c].map((n) => nom(sens(), aube, n)), ...(c in ECRANS ? [`${base}/decor/${ECRANS[c as "ecran"].src}.avif`] : [])];
const deja = new Set<string>();

/** Va chercher les gros plans d'avance. Rien si la connexion est lente, si l'appareil économise ses données ou si les animations sont réduites. */
export function preparer(cible: Cible, aube: boolean, presse = false) {
  const net = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (calm() || (!presse && (net?.saveData || /2g|3g/.test(net?.effectiveType ?? "")))) return;
  for (const src of fichiers(cible, aube)) { if (deja.has(src)) continue; deja.add(src); const i = new Image(); i.fetchPriority = presse ? "high" : "low"; i.decoding = "async"; i.src = src; }
}

/** Avance de la caméra, de 0 à 1 : elle part doucement, garde son allure, puis ralentit sans s'arrêter. */
const AVANCE = (() => {
  const v = (t: number) => (t < 0.42 ? 0.5 - 0.5 * Math.cos((Math.PI * t) / 0.42) : t < 0.72 ? 1 : 1 - 0.62 * (0.5 - 0.5 * Math.cos((Math.PI * (t - 0.72)) / 0.28)));
  const N = 400, s = [0]; for (let i = 1; i <= N; i++) s[i] = s[i - 1] + v((i - 0.5) / N);
  return (t: number) => { const x = Math.min(1, Math.max(0, t)) * N, i = Math.min(N - 1, Math.floor(x)); return (s[i] + (s[i + 1] - s[i]) * (x - i)) / s[N]; };
})();
export const avance = AVANCE;
const borne = (x: number) => Math.min(1, Math.max(0, x)), lisse = (x: number, a: number, b: number) => { const t = borne((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** L'image se dissout en avançant encore : on la traverse. */
export function dissoudre(boite: HTMLElement, ms = 820) {
  boite.animate([{ opacity: 1, scale: "1" }, { opacity: 0, scale: "1.34" }], { duration: ms, easing: "cubic-bezier(.3, .1, .45, 1)", fill: "forwards" });
  setTimeout(() => boite.remove(), ms + 30);
}

/** Construit la plongée au-dessus de la page et la lance. */
export function plonger(cadre: DOMRect, cible: Cible, aube: boolean) {
  const s = sens(), I = GROS[s], W = window.innerWidth, H = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 3);
  const quad = cible === "ecran" ? I.pc : cible === "appel" ? I.tel : null;
  const centre: [number, number] = quad ? [quad.reduce((a, q) => a + q[0], 0) / 4, quad.reduce((a, q) => a + q[1], 0) / 4] : cible === "anneau" ? I.anneau : I.ville;
  // Jusqu'où avancer : l'écran remplit la fenêtre, l'anneau de la lampe l'encadre, la ville occupe tout.
  const lq = quad ? (Math.hypot(quad[1][0] - quad[0][0], 0) + Math.hypot(quad[2][0] - quad[3][0], 0)) / 2 * cadre.width : 0, hq = quad ? ((quad[3][1] - quad[0][1]) + (quad[2][1] - quad[1][1])) / 2 * cadre.height : 0;
  const k = cible === "ecran" ? Math.max(W / lq, H / hq) * 1.02 : cible === "appel" ? (s === "p" ? Math.max(W / lq, H / hq) * 1.03 : (H / hq) * 1.12) : cible === "anneau" ? Math.min(W, H) * 0.86 / (I.trou * 2 * cadre.width) : s === "p" ? 6 : 5.6;
  const duree = Math.round(1950 + 380 * Math.log(k)), x1 = W / 2 - centre[0] * cadre.width * k, y1 = H / 2 - centre[1] * cadre.height * k;
  const vue = (t: number) => { const z = Math.exp(Math.log(k) * AVANCE(t)), m = (z - 1) / (k - 1); return { z, x: cadre.left + (x1 - cadre.left) * m, y: cadre.top + (y1 - cadre.top) * m, w: cadre.width * z, h: cadre.height * z }; };
  const temps = Array.from({ length: IMAGES + 1 }, (_, i) => i / IMAGES);

  const boite = document.createElement("div"), scene = document.createElement("div");
  boite.className = "plongee"; boite.setAttribute("aria-hidden", "true"); scene.className = "plongee-scene"; boite.append(scene);
  const anims: Animation[] = [], joue = (e: Element, f: Keyframe[], o: KeyframeAnimationOptions) => { const a = e.animate(f, { fill: "both", ...o }); anims.push(a); return a; };
  const image = (src: string, L: number, h: number) => { const i = new Image(); i.alt = ""; i.decoding = "async"; i.src = src; i.style.width = `${L}px`; i.style.height = `${h}px`; scene.append(i); return i; };

  // Chaque image garde sa taille réelle à l'écran et n'est jamais agrandie avant la fin : c'est ce qui la garde nette.
  for (const n of ["fond", ...SUITE[cible]]) {
    const p: Plan = n === "fond" ? { x: 0, y: 0, w: 1, h: 1, pw: I.w, ph: I.h } : I.plans[n], L = p.pw / dpr, i = image(nom(s, aube, n), L, p.ph / dpr);
    const nette = (z: number) => (cadre.width * z * p.w * dpr) / p.pw;   // 1 : un point de l'image par point de l'écran
    joue(i, temps.map((t) => { const v = vue(t), e = (v.w * p.w) / L; return { transform: `translate3d(${v.x + p.x * v.w}px, ${v.y + p.y * v.h}px, 0) scale(${e}, ${(v.h * p.h) / (p.ph / dpr)})`, ...(n !== "fond" && { opacity: n === "ville2" ? lisse(t, 0.42, 0.78) : n === "ville1" ? lisse(t, 0.12, 0.45) : lisse(nette(v.z), 0.26, 0.5) }) }; }), { duration: duree });
  }
  if (quad) {
    const E = ECRANS[cible as "ecran"], L = E.L / dpr, h = E.H / dpr, i = image(`${base}/decor/${E.src}.avif`, L, h); i.style.borderRadius = `${E.coins * L}px`;
    // La caméra se met bien en face de l'écran en arrivant.
    const ech = Math.max(W / L, H / h) * (cible === "appel" && s === "l" ? 0 : 1) || (H * 1.12) / h, fin: Quad = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [W / 2 + (a * L * ech) / 2, H / 2 + (b * h * ech) / 2]);
    joue(i, temps.map((t) => { const v = vue(t), f = lisse(AVANCE(t), 0.55, 1), q = quad.map(([x, y], j) => { const X = v.x + x * v.w, Y = v.y + y * v.h; return [X + (fin[j][0] - X) * f, Y + (fin[j][1] - Y) * f]; }) as Quad; return { transform: poser(q, L, h), opacity: lisse(t, 0.08, aube && cible === "appel" ? 0.6 : 0.4) }; }), { duration: duree });
  }
  joue(boite, [{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "linear" });
  // Une fois arrivée, la caméra continue d'avancer un peu, au même rythme, tant que la page suivante n'est pas prête.
  joue(scene, [{ transform: "scale(1)" }, { transform: "scale(1.12)" }], { delay: duree, duration: 1600, easing: "cubic-bezier(.12, .55, .4, 1)", fill: "forwards" });
  document.body.append(boite);
  return {
    boite, duree, vue, centre,
    /** Un deuxième appui presse le pas. */
    presser() { anims.forEach((a) => { a.updatePlaybackRate(3.2); }); },
    sortir: () => dissoudre(boite),
  };
}
