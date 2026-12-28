// Lire les chiffres d'un réseau social sur une capture d'écran ou un PDF, dans le navigateur : le fichier ne part nulle part et rien n'est payant.
// 1. readFile : il devient des mots placés sur la page (texte du PDF, ou reconnaissance de caractères pour une image).
// 2. findFigures : chaque libellé (« Vues », « J'aime »…) prend le nombre le plus proche : à droite, dessous ou dessus.
import { addDays } from "./pilot";

export type Word = { text: string; x0: number; y0: number; x1: number; y1: number };
export const FIGURES = ["followers", "views", "likes", "comments", "shares"] as const;
export type FigureKey = (typeof FIGURES)[number];
export type Reading = { values: Partial<Record<FigureKey, number>>; rounded: boolean; start: string | null; end: string | null };

const LABELS: Record<FigureKey, RegExp> = {
  followers: /^(followers?|abonnes?|total des (followers|abonnes))$/,
  views: /^(vues( de(s)? (reels?|videos?))?|vues du contenu|(video |reels? )?views)$/,
  likes: /^((mentions? )?j ?aime|likes?)$/,
  comments: /^(commentaires?|comments?)$/,
  shares: /^(partages?|shares?)$/,
};
const plain = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const NUMBER = String.raw`\d{1,3}(?:[\s.,]\d{3})+(?![\d.,])|\d+(?:[.,]\d+)?`;
const VALUE = new RegExp(String.raw`^(${NUMBER})\s*(k|m|mio)?$`, "i");

/** « 7 134 », « 7,1 K », « 1.2M » → nombre entier. Un pourcentage, une heure ou une date : null. */
export function toNumber(text: string): { value: number; rounded: boolean } | null {
  const m = VALUE.exec(text.replace(/[\u00a0\u202f]/g, " ").trim());
  if (!m) return null;
  const unit = m[2]?.toLowerCase(), grouped = !unit && /^\d{1,3}([\s.,]\d{3})+$/.test(m[1]);
  const base = grouped ? Number(m[1].replace(/\D/g, "")) : Number(m[1].replace(/\s/g, "").replace(",", "."));
  if (!Number.isFinite(base) || (!unit && !Number.isInteger(base))) return null;
  return { value: Math.round(base * (unit === "k" ? 1e3 : unit ? 1e6 : 1)), rounded: !!unit };
}

/** Mots voisins d'une même ligne, réunis en groupes : « 7,1 » et « K », ou « Vues » « de » « reel ». */
export function group(words: Word[]): Word[] {
  const lines: Word[][] = [];
  for (const w of words.filter((x) => x.text.trim()).sort((a, b) => a.y0 + a.y1 - b.y0 - b.y1)) {
    const mid = (w.y0 + w.y1) / 2, line = lines.find((l) => l.some((o) => (mid > o.y0 && mid < o.y1) || ((o.y0 + o.y1) / 2 > w.y0 && (o.y0 + o.y1) / 2 < w.y1)));
    if (line) line.push(w); else lines.push([w]);
  }
  return lines.flatMap((l) => l.sort((a, b) => a.x0 - b.x0).reduce<Word[]>((out, w) => {
    const last = out[out.length - 1];
    if (last && w.x0 - last.x1 < 0.75 * Math.max(last.y1 - last.y0, w.y1 - w.y0)) out[out.length - 1] = { text: `${last.text} ${w.text.trim()}`, x0: last.x0, y0: Math.min(last.y0, w.y0), x1: Math.max(last.x1, w.x1), y1: Math.max(last.y1, w.y1) };
    else out.push({ ...w, text: w.text.trim() });
    return out;
  }, []));
}

const MONTHS = ["janv", "fevr", "mars", "avr", "mai", "juin", "juil", "aout", "sept", "oct", "nov", "dec"];
const month = (t: string) => MONTHS.findIndex((m) => t.startsWith(m) || (t.length >= 3 && m.startsWith(t)));
const iso = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m, d)); return t.getUTCMonth() === m ? t.toISOString().slice(0, 10) : null; };

/** « 27 nov. - 27 déc. 2026 », « 1 - 27 déc. » ou « 30 derniers jours ». Sans année, la plus récente possible. */
export function findPeriod(texts: string[], today: string): { start: string; end: string } | null {
  for (const text of texts.map(plain)) {
    const m = /(\d{1,2})(?:er)?(?: ([a-z]{3,9}))?(?: (20\d\d))?(?: au)? (\d{1,2})(?:er)? ([a-z]{3,9})(?: (20\d\d))?/.exec(text);
    if (!m) continue;
    const m2 = month(m[5]), m1 = m[2] && m[2] !== "au" ? month(m[2]) : m2;
    if (m1 < 0 || m2 < 0) continue;
    let y2 = Number(m[6] ?? today.slice(0, 4)), end = iso(y2, m2, Number(m[4]));
    if (end && !m[6] && end > today) end = iso(--y2, m2, Number(m[4]));
    const start = iso(m[3] ? Number(m[3]) : m1 > m2 ? y2 - 1 : y2, m1, Number(m[1]));
    if (start && end && start <= end && end <= today) return { start, end };
  }
  for (const text of texts.map(plain)) {
    const n = Number(/(\d{1,2}) (?:derniers )?jours/.exec(text)?.[1] ?? 0);
    if (n > 0) return { start: addDays(today, 1 - n), end: today };
  }
  return null;
}

export function findFigures(words: Word[], today: string): Reading {
  const cells = group(words), values: Reading["values"] = {};
  let rounded = false;
  const keep = (k: FigureKey, v: { value: number; rounded: boolean }) => { values[k] = v.value; if (v.rounded) rounded = true; };
  const labels: { key: FigureKey; at: Word }[] = [], numbers: { at: Word; v: NonNullable<ReturnType<typeof toNumber>> }[] = [];
  for (const c of cells) {
    const v = toNumber(c.text);
    if (v) { numbers.push({ at: c, v }); continue; }
    // Nombre et libellé ensemble : « 31 followers », « Vues 7,1 K ».
    const lead = new RegExp(String.raw`^(?:${NUMBER})\s*(?:k|m|mio)?(?=\s)`, "i").exec(c.text)?.[0], tail = new RegExp(String.raw`(?<=\s)(?:${NUMBER})\s*(?:k|m|mio)?$`, "i").exec(c.text)?.[0];
    const words = plain(lead ? c.text.slice(lead.length) : tail ? c.text.slice(0, -tail.length) : c.text);
    const key = FIGURES.find((k) => LABELS[k].test(words));
    if (!key) continue;
    const inside = toNumber(lead ?? tail ?? "");
    if (inside) { if (values[key] === undefined) keep(key, inside); } else labels.push({ key, at: c });
  }
  const pairs = labels.flatMap(({ key, at }) => numbers.flatMap(({ at: n, v }) => {
    const h = at.y1 - at.y0, mid = (n.y0 + n.y1) / 2, column = Math.min(n.x1, at.x1) - Math.max(n.x0, at.x0) > 0;
    const right = mid > at.y0 && mid < at.y1 && n.x0 > at.x1 && !cells.some((c) => c !== n && c !== at && (c.y0 + c.y1) / 2 > at.y0 && (c.y0 + c.y1) / 2 < at.y1 && c.x0 > at.x1 && c.x1 < n.x0);
    const below = column && n.y0 >= at.y0 + h / 2 ? n.y0 - at.y1 : Infinity, above = column && n.y1 <= at.y1 - h / 2 ? at.y0 - n.y1 : Infinity;
    const far = right ? -1 : Math.min(below, above);
    return far < 4 * h ? [{ key, n, v, far }] : [];
  })).sort((a, b) => a.far - b.far);
  const used = new Set<Word>();
  for (const p of pairs) if (values[p.key] === undefined && !used.has(p.n)) { used.add(p.n); keep(p.key, p.v); }
  const period = findPeriod(cells.map((c) => c.text), today);
  return { values, rounded, start: period?.start ?? null, end: period?.end ?? null };
}

/** Plusieurs lectures du même fichier : un chiffre lu différemment d'une fois à l'autre n'est pas sûr, sa case reste vide. */
export function agree(all: Reading[]): Reading {
  const sure = FIGURES.flatMap((k) => { const seen = new Set(all.map((r) => r.values[k]).filter((v) => v !== undefined)); return seen.size === 1 ? [[k, [...seen][0]]] : []; });
  const period = all.find((r) => r.start && r.start !== r.end) ?? all[0];
  return { values: Object.fromEntries(sure), rounded: all.some((r) => r.rounded), start: period.start, end: period.end };
}

/** Les chiffres d'une capture ou d'un PDF. */
export const readFigures = async (file: File, today: string) => agree((await readFile(file)).map((words) => findFigures(words, today)));

// ------------------------------------------------------------------------------ fichier → mots

const TOO_BIG = 20 * 1024 * 1024;

/** Les mots du fichier et leur place, une fois par lecture. Les outils de lecture (gratuits, servis par veanio.fr) ne se chargent qu'à ce moment-là. */
async function readFile(file: File): Promise<Word[][]> {
  if (file.size > TOO_BIG) throw new Error("Ce fichier dépasse 20 Mo. Donnez une capture d'écran.");
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return readPdf(file);
  let picture: ImageBitmap;
  try { picture = await createImageBitmap(file); } catch { throw new Error("Ce fichier ne s'ouvre pas. Donnez une capture d'écran ou un PDF."); }
  return readPicture(picture, picture.width, picture.height);
}

async function readPdf(file: File): Promise<Word[][]> {
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdf.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const page = await (await task.promise).getPage(1), view = page.getViewport({ scale: 1 });
    const words = (await page.getTextContent()).items.flatMap((i) => {
      if (!("str" in i) || !i.str.trim()) return [];
      const [x, y] = view.convertToViewportPoint(i.transform[4], i.transform[5]), h = i.height || 10;
      return [{ text: i.str, x0: x, y0: y - h * 0.8, x1: x + i.width, y1: y + h * 0.2 }];
    });
    if (words.length > 5) return [words];
    // PDF fait d'une photo ou d'un scan : on lit l'image de la page.
    const big = page.getViewport({ scale: 1400 / view.width }), canvas = document.createElement("canvas");
    canvas.width = big.width; canvas.height = big.height;
    await page.render({ canvas, viewport: big }).promise;
    return await readPicture(canvas, canvas.width, canvas.height);
  } catch (e) {
    throw (e as Error).name === "PasswordException" ? new Error("Ce PDF est protégé par un mot de passe.") : (e as Error).name === "InvalidPDFException" ? new Error("Ce PDF ne s'ouvre pas.") : e;
  } finally { void task.destroy(); }
}

async function readPicture(source: CanvasImageSource, width: number, height: number): Promise<Word[][]> {
  // Taille où les lettres se lisent le mieux, en gris, et toujours foncé sur clair (l'app Instagram est souvent en mode sombre).
  const scale = Math.min((width > height ? Math.max(1000, Math.min(width, 2200)) : 1000) / width, 5000 / height), canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const px = ctx.getImageData(0, 0, canvas.width, canvas.height), d = px.data;
  let dark = 0;
  for (let i = 0; i < d.length; i += 4) { d[i] = d[i + 1] = d[i + 2] = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; if (d[i] < 110) dark++; }
  if (dark > d.length / 8) for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255 - d[i];
  ctx.putImageData(px, 0, 0);
  const { createWorker, PSM } = await import("tesseract.js"), at = (u: URL) => new URL(u.toString(), window.location.href).toString();
  // La bibliothèque ajoute « /fra.traineddata.gz » à langPath : après « ? », cet ajout ne change pas le fichier demandé.
  const french = `${at(new URL("@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz", import.meta.url))}?`;
  // Un démarrage raté ne rend jamais la main : on s'arrête à l'erreur, ou au bout d'une minute.
  let fail: (e: Error) => void = () => {};
  const failed = new Promise<never>((_, no) => { fail = no; }), clock = setTimeout(() => fail(new Error("La lecture est trop longue. Remplissez les cases à la main.")), 60_000);
  const starting = createWorker("fra", 1, {
    workerPath: at(new URL("tesseract.js/dist/worker.min.js", import.meta.url)), corePath: at(new URL("tesseract.js-core/tesseract-core-simd-lstm.wasm.js", import.meta.url)), langPath: french,
    workerBlobURL: false, cacheMethod: "none", errorHandler: () => fail(new Error("La lecture n'a pas pu démarrer. Vérifiez votre connexion internet.")) });
  try {
    const worker = await Promise.race([starting, failed]);
    const out: Word[][] = [];
    for (const mode of [PSM.SINGLE_BLOCK, PSM.SPARSE_TEXT]) {
      await worker.setParameters({ tessedit_pageseg_mode: mode });
      const { data: page } = await Promise.race([worker.recognize(canvas, {}, { blocks: true }), failed]);
      out.push((page.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words.filter((w) => w.confidence > 30).map((w) => ({ text: w.text, ...w.bbox }))))));
    }
    return out;
  } finally { clearTimeout(clock); void starting.then((w) => w.terminate()).catch(() => {}); }
}
