// Version portugaise du site, fabriquée à partir du code français (une seule source, aucune copie à tenir à jour).
//
// À chaque construction, ce script relit les pages listées dans src/langues/pt/pages.json et tout ce qu'elles utilisent,
// remplace les textes par leur traduction (src/langues/pt/textes/*.json) et écrit le résultat dans src/_pt et src/app/pt.
// Ces deux dossiers sont générés : ne jamais les modifier à la main, ils ne sont pas dans Git.
//
//   node scripts/langues.mjs            génère la version portugaise
//   node scripts/langues.mjs --verifier échoue s'il manque une traduction (utilisé par les tests)
//   node scripts/langues.mjs --liste    écrit les textes sans traduction, fichier par fichier
//
// Textes : la clé est le texte français, espaces simplifiés. Une partie variable s'écrit {0}, {1}… dans l'ordre d'apparition.
// Singulier et pluriel, quand le français ne change pas (« 1 rendez-vous ») : {0|marcação|marcações} pour la variable {0}, et
// {<|marcação|marcações} pour le nombre affiché juste avant dans la page.
// Un même mot à traduire autrement dans un fichier : clé « chemin/du/fichier.tsx::texte ».
// Un fichier entier à écrire autrement en portugais : « nom.pt.ts(x) » à côté de « nom.ts(x) », qui prend sa place.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src"), CONF = path.join(SRC, "langues/pt");
const OUT = path.join(SRC, "_pt"), APP_OUT = path.join(SRC, "app/pt");
const read = (f) => fs.readFileSync(f, "utf8");
const json = (f) => JSON.parse(read(f));
const rel = (f) => path.relative(SRC, f).split(path.sep).join("/");

const { pages, chemins, ignorer, plusTard } = json(path.join(CONF, "pages.json"));
const garder = new Set(json(path.join(CONF, "garder.json")).map(norm));   // noms propres, unités et code : identiques en portugais
const textes = new Map();
for (const f of fs.readdirSync(path.join(CONF, "textes")).sort()) {
  if (!f.endsWith(".json")) continue;
  for (const [k, v] of Object.entries(json(path.join(CONF, "textes", f)))) {
    const at = k.indexOf(".tsx::") > 0 ? k.indexOf("::") : k.indexOf(".ts::") > 0 ? k.indexOf("::") : -1;
    const key = at > 0 ? `${k.slice(0, at)}::${norm(k.slice(at + 2))}` : norm(k);
    if (textes.has(key) && textes.get(key) !== v) throw new Error(`Deux traductions pour « ${k} » (${f}). Précisez le fichier : chemin.tsx::texte`);
    textes.set(key, v);
  }
}
const used = new Set();

/** Espaces insécables et retours à la ligne comptent comme un espace, l'apostrophe courbe comme la droite. */
function norm(s) { return s.replace(/[\u00a0\u202f\s]+/g, " ").replace(/’/g, "'").trim(); }

/** Un mot seul en minuscules dans une chaîne (`"avis"`) est d'ordinaire un identifiant : il n'est traduit que si la clé nomme le fichier. */
function lookup(file, key, kind, sure) {
  for (const k of kind === "chaîne" && !sure ? [`${file}::${key}`] : [`${file}::${key}`, key]) if (textes.has(k)) { used.add(k); return textes.get(k); }
  return null;
}

/** Le portugais n'a pas d'espace avant « ? ! : ; » ni à l'intérieur des guillemets : corrige la ponctuation restée entre deux variables. */
const ponct = (s) => s.replace(/[ \u00a0\u202f]+(?=[?!:;»])/g, "").replace(/«[ \u00a0\u202f]+/g, "«");

const pluriel = (n, un, des) => `(Number(${n}) === 1 ? ${JSON.stringify(un)} : ${JSON.stringify(des)})`;
/** « l' » se colle au mot suivant en français, « a » non : l'espace est rétablie. */
const elision = (shown, t) => (/['’]$/.test(shown) ? `${t.trim()} ` : t.trim());

/** Adresse d'une page qui existe en portugais (« /tarifs#faq » → « /pt/precos#faq »), sinon null. */
function mapPath(s, file) {
  const own = textes.get(`${file}::${norm(s)}`);
  if (own && s.startsWith("/")) { used.add(`${file}::${norm(s)}`); return own; }
  const m = /^(\/[^?#]*)([?#].*)?$/.exec(s);
  if (!m) return null;
  const to = chemins[m[1].length > 1 ? m[1].replace(/\/$/, "") : m[1]];
  return to ? to + (m[2] ?? "") : null;
}

const ENTITIES = { apos: "'", quot: '"', amp: "&", lt: "<", gt: ">", nbsp: "\u00a0", hellip: "…", laquo: "«", raquo: "»", rsquo: "’", mdash: "—", ndash: "–", middot: "·", times: "×", euro: "€", rarr: "→" };
const decode = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, n) => n[0] === "#" ? String.fromCodePoint(n[1] === "x" ? parseInt(n.slice(2), 16) : +n.slice(1)) : ENTITIES[n] ?? all);

/** Texte JSX tel que React l'affiche : lignes rognées puis jointes par un espace. */
function jsxText(raw) {
  const lines = raw.split(/\r\n|\n|\r/);
  if (lines.length === 1) return decode(raw);
  return decode(lines.map((l, i) => (i === 0 ? l.replace(/[ \t]+$/, "") : i === lines.length - 1 ? l.replace(/^[ \t]+/, "") : l.trim())).filter((l) => l.length).join(" "));
}

const CODE_ATTR = new Set(["className", "class", "id", "htmlFor", "src", "srcSet", "type", "name", "autoComplete", "inputMode", "key", "d", "viewBox", "rel", "target", "role", "tone", "variant", "size", "kind", "fill", "stroke", "sizes", "preload", "method", "as", "points", "transform", "pattern", "accept", "autoCapitalize", "dangerouslySetInnerHTML", "poster", "ratio", "scope", "media", "mode"]);
const CLASS_CALL = new Set(["cx", "buttonClass", "querySelector", "querySelectorAll", "closest", "getElementById", "addEventListener", "removeEventListener", "getItem", "setItem", "removeItem", "startsWith", "endsWith", "matchMedia", "setProperty", "createElement", "getContext"]);
const letters = /[A-Za-zÀ-ÿ]/;

/** Ce texte s'adresse-t-il à un lecteur ? (par opposition aux classes CSS, identifiants, adresses…) */
function human(s) {
  if (!letters.test(s)) return false;
  if (/^(https?:|\/|#|\.|@|data:|--|M\d|\w+\((?!s\)))/.test(s)) return false;
  if (/[À-ÿœŒ’…«»€]/.test(s)) return true;
  if (/^[A-Z]'?[a-z]+/.test(s) && !/[=(){}]/.test(s.replace(/\{\d\}/g, "")) && !/^[A-Z][a-z]+[A-Z]/.test(s)) return true;
  if (!/\s/.test(s.trim())) return false;
  const words = s.trim().split(/\s+/);
  return !words.some((w) => w.length > 1 && /^[a-z0-9.!-]*[-:[\]/][\w[\]().,%/#-]*$/.test(w) && !/^\W*(e-mail|week-end|baby-\w+|\w+-(vous|vous-même|nous|moi|toi|le|la|les|ce|en|là|ci|t|il|ils|elle|on|t-\w+))\W*$/.test(w)) && !/[={};<>]|\d(px|rem|em|ms|s|%)\b/.test(s.replace(/\{\d\}/g, "")) && words.some((w) => w.length > 2);
}

const parsed = new Map();
function parse(file) {
  if (!parsed.has(file)) parsed.set(file, ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
  return parsed.get(file);
}

function resolve(from, spec) {
  let base;
  if (spec.startsWith("@/")) base = path.join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = path.join(path.dirname(from), spec);
  else return null;
  for (const e of ["", ".tsx", ".ts", "/index.tsx", "/index.ts"]) if (fs.existsSync(base + e) && fs.statSync(base + e).isFile()) return base + e;
  throw new Error(`Import introuvable : ${spec} dans ${rel(from)}`);
}
const isCode = (f) => /\.tsx?$/.test(f);
/** Fichier à lire pour la version portugaise : « nom.pt.tsx » s'il existe. */
const variant = (f) => { const v = f.replace(/\.(tsx?)$/, ".pt.$1"); return fs.existsSync(v) ? v : f; };
const skipped = (f) => ignorer.some((p) => rel(f).startsWith(p));

/** Parcourt un fichier : imports et textes. `onText(key, node, kind)` rend le remplacement, ou null. */
function scan(file, { onImport, onText, onPath }) {
  const src = variant(file), sf = parse(src), text = sf.text, handwritten = src !== file;
  const edits = (node) => {
    const out = [];
    const push = (n, t) => out.push([n.getStart(sf), n.getEnd(), t]);
    const visit = (n) => {
      if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier) {
        const t = onImport(n.moduleSpecifier.text, src);
        if (t) push(n.moduleSpecifier, JSON.stringify(t));
        return;
      }
      if (ts.isImportTypeNode(n)) {
        const t = onImport(n.argument.literal.text, src);
        if (t) push(n.argument.literal, JSON.stringify(t));
        return;
      }
      if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && ts.isStringLiteral(n.arguments[0])) {
        const t = onImport(n.arguments[0].text, src);
        if (t) push(n.arguments[0], JSON.stringify(t));
        return;
      }
      if (ts.isTypeNode(n) || ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) { ts.forEachChild(n, (c) => ts.isImportTypeNode(c) && visit(c)); return; }
      if (ts.isExpressionStatement(n) && ts.isStringLiteral(n.expression)) return;   // "use client"
      if (ts.isJsxAttribute(n) && n.initializer) {
        const name = n.name.getText(sf);
        if (CODE_ATTR.has(name)) { if (name !== "className") out.push(...pathsOnly(n.initializer)); return; }
      }
      if (ts.isPropertyAssignment(n)) {
        if (/^(className|cls|style|kind|key|id)$/.test(n.name.getText(sf)) && (ts.isStringLiteral(n.initializer))) return;
        visit(n.initializer);   // jamais le nom de la propriété
        return;
      }
      if (ts.isCallExpression(n)) {
        const name = ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : n.expression.getText(sf);
        if (CLASS_CALL.has(name)) { visit(n.expression); n.arguments.forEach((a) => { if (!ts.isStringLiteralLike(a)) ts.forEachChild(a, visit); }); return; }
      }
      // « 0 visite » mais « 0 visitas » : au pluriel, le portugais compte zéro.
      const nombre = handwritten ? null : ts.isConditionalExpression(n) && ts.isStringLiteral(n.whenTrue) && ts.isStringLiteral(n.whenFalse) ? n.condition
        : ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && ts.isStringLiteral(n.right) && /^[a-zà-ÿ]{1,2}$/.test(n.right.text) ? n.left : null;
      if (nombre && ts.isBinaryExpression(nombre) && ["> 1", ">= 2"].includes(`${nombre.operatorToken.getText(sf)} ${nombre.right.getText(sf)}`)) {
        out.push([nombre.operatorToken.getStart(sf), nombre.right.getEnd(), "!== 1"]); visit(nombre.left);
        if (ts.isConditionalExpression(n)) { visit(n.whenTrue); visit(n.whenFalse); } else visit(n.right);
        return;
      }
      if (ts.isElementAccessExpression(n)) { visit(n.expression); if (!ts.isStringLiteralLike(n.argumentExpression)) visit(n.argumentExpression); return; }
      if (ts.isJsxText(n)) {
        const shown = jsxText(n.text), key = norm(shown);
        if (key && !letters.test(key) && !handwritten && ponct(shown) !== shown) out.push([n.getFullStart(), n.getEnd(), `{${JSON.stringify(ponct(shown))}}`]);
        if (!key || !letters.test(key) || handwritten) return;
        const t = onText(key, "jsx", human(key) || key.length > 1);
        const pl = t && /^\{<\|([^|]*)\|([^}]*)\}(.*)$/s.exec(t);
        if (pl) {   // accord avec le nombre affiché juste avant
          const kids = n.parent.children, before = kids.slice(0, kids.indexOf(n)).reverse().flatMap((k) => (ts.isJsxElement(k) ? [...k.children].reverse() : [k])).find((k) => ts.isJsxExpression(k) && k.expression);
          if (!before) throw new Error(`${rel(file)} : aucun nombre avant « ${key} »`);
          out.push([n.getFullStart(), n.getEnd(), `{${JSON.stringify(shown.match(/^\s*/)[0])} + ${pluriel(apply(before.expression), pl[1], pl[2])} + ${JSON.stringify(pl[3] + shown.match(/\s*$/)[0])}}`]);
          return;
        }
        if (t !== null) out.push([n.getFullStart(), n.getEnd(), `{${JSON.stringify(shown.match(/^\s*/)[0] + elision(shown, t) + shown.match(/\s*$/)[0])}}`]);
        return;
      }
      if (ts.isStringLiteralLike(n)) {
        const p = onPath(n.text), inAttr = ts.isJsxAttribute(n.parent);
        if (p) { push(n, JSON.stringify(p)); return; }
        const key = norm(n.text);
        if (!key || handwritten) return;
        const t = onText(key, "chaîne", human(key) || /^[a-z]{2}-[A-Z]{2}$/.test(key));   // « fr-FR » : dates et nombres
        if (t !== null) { const full = JSON.stringify(n.text.match(/^\s*/)[0] + t.trim() + n.text.match(/\s*$/)[0]); push(n, inAttr ? `{${full}}` : full); }   // espaces de bord gardés
        return;
      }
      if (ts.isTemplateExpression(n)) {
        const parts = [n.head.text, ...n.templateSpans.map((s) => s.literal.text)];
        const key = norm(parts.reduce((a, p, i) => a + (i ? `{${i - 1}}` : "") + p, ""));
        const lead = parts[0].match(/^\s*/)[0], end = parts.at(-1).match(/\s*$/)[0];
        const inner = (i) => apply(n.templateSpans[i].expression);
        const p = /^\/[^{]*[?#]/.test(key) ? onPath(parts[0]) : null;
        const t = handwritten || p ? null : onText(key, "modèle", human(key.replace(/\{\d+\}/g, "")) || human(key));
        if (t !== null) {
          const esc = (s) => s.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
          push(n, "`" + esc(lead) + t.trim().split(/(\{\d+(?:\|[^}|]*\|[^}|]*)?\})/).map((x) => { const m = /^\{(\d+)(?:\|([^|]*)\|(.*))?\}$/.exec(x); return !m ? esc(x) : m[2] === undefined ? "${" + inner(+m[1]) + "}" : "${" + pluriel(inner(+m[1]), m[2], m[3]) + "}"; }).join("") + esc(end) + "`");
        } else {
          if (p) out.push([n.head.getStart(sf), n.head.getEnd(), "`" + p + "${"]);
          else if (!handwritten && !letters.test(key.replace(/\{\d+\}/g, "")) && /[«»?!:;]/.test(key)) {
            const all = [n.head, ...n.templateSpans.map((x) => x.literal)];
            all.forEach((x, i) => { const raw = x.rawText ?? x.text, fixed = ponct(raw); if (fixed !== raw) out.push([x.getStart(sf), x.getEnd(), (i ? "}" : "`") + fixed + (i === all.length - 1 ? "`" : "${")]); });
          }
          n.templateSpans.forEach((s) => visit(s.expression));
        }
        return;
      }
      ts.forEachChild(n, visit);
    };
    const pathsOnly = (n) => {
      const o = [];
      const go = (c) => { if (ts.isStringLiteralLike(c)) { const p = onPath(c.text); if (p) o.push([c.getStart(sf), c.getEnd(), JSON.stringify(p)]); } ts.forEachChild(c, go); };
      go(n);
      return o;
    };
    visit(node);
    return out;
  };
  const apply = (node) => {
    let s = node.getStart(sf), out = "";
    for (const [a, b, t] of edits(node).sort((x, y) => x[0] - y[0])) { out += text.slice(s, a) + t; s = b; }
    return out + text.slice(s, node.getEnd());
  };
  let s = 0, out = "";
  for (const [a, b, t] of edits(sf).sort((x, y) => x[0] - y[0])) { out += text.slice(s, a) + t; s = b; }
  return out + text.slice(s);
}

const args = process.argv.slice(2);
// 1. Les pages demandées, puis tout ce qu'elles utilisent.
const entries = [];   // [fichier source, fichier généré]
for (const [from, to] of Object.entries(pages)) {
  const dir = path.join(SRC, "app", from);
  for (const f of fs.readdirSync(dir)) if (/^(page|layout)(\.server|\.demo)?\.tsx$/.test(f)) entries.push([path.join(dir, f), path.join(APP_OUT, to, f)]);
}
const deps = new Map(), missing = new Map(), touched = new Set();
const queue = entries.map(([f]) => f);
while (queue.length) {
  const f = queue.pop();
  if (deps.has(f)) continue;
  const mine = new Set();
  deps.set(f, mine);
  if (variant(f) !== f) touched.add(f);
  scan(f, {
    onImport: (spec, from) => { const r = resolve(from, spec); if (r && isCode(r) && !skipped(r)) { mine.add(r); queue.push(r); } return null; },
    onPath: (s) => { const p = mapPath(s, rel(f)); if (p) touched.add(f); return p; },
    onText: (key, kind, sure) => {
      const t = lookup(rel(f), key, kind, sure);
      if (t === null && kind === "chaîne" && !sure && textes.has(key) && args.includes("--liste")) console.log(`identifiant ou texte ? ${rel(f)} : ${key}`);
      if (t !== null) touched.add(f);
      else if (sure && !garder.has(key)) missing.set(rel(f), [...(missing.get(rel(f)) ?? []), key]);
      return null;
    },
  });
}

// Fichiers partagés avec l'espace professionnel : seuls quelques textes servent aux pages publiques, le reste suivra.
for (const f of missing.keys()) if (plusTard.some((p) => f.startsWith(p))) missing.delete(f);
if (args.includes("--liste") || args.includes("--verifier")) {
  let n = 0;
  for (const [f, list] of [...missing].sort()) { const u = [...new Set(list)]; n += u.length; console.log(`\n## ${f}`); for (const k of u) console.log(JSON.stringify(k)); }
  const unused = [...textes.keys()].filter((k) => !used.has(k) && !k.startsWith("api::"));
  if (unused.length) console.log(`\n${unused.length} traduction(s) qui ne servent plus :\n${unused.map((k) => `- ${k}`).join("\n")}`);
  console.log(`\n${n} texte(s) sans traduction portugaise, ${deps.size} fichiers lus.`);
  process.exit(args.includes("--verifier") && (n || unused.length) ? 1 : 0);
}

// 2. Un fichier est à générer s'il contient un texte traduit, ou s'il en utilise un qui l'est.
const localized = new Set(touched);
for (let grown = true; grown;) {
  grown = false;
  for (const [f, mine] of deps) if (!localized.has(f) && [...mine].some((d) => localized.has(d))) { localized.add(f); grown = true; }
}

// 3. Écriture.
for (const d of [OUT, APP_OUT]) fs.rmSync(d, { recursive: true, force: true });
const noExt = (f) => rel(f).replace(/\.tsx?$/, "").replace(/\/index$/, "");
const write = (from, to) => {
  const code = scan(from, {
    onImport: (spec, src) => { const r = resolve(src, spec); return r ? (localized.has(r) ? `@/_pt/${noExt(r)}` : isCode(r) ? `@/${noExt(r)}` : `@/${rel(r)}`) : null; },
    onPath: (s) => mapPath(s, rel(from)),
    onText: (key, kind, sure) => lookup(rel(from), key, kind, sure),
  });
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const client = /^\s*(["'])use client\1;?/.test(code);
  const note = `// Fichier généré à partir de src/${rel(variant(from))} : ne pas modifier (voir scripts/langues.mjs).\n`;
  fs.writeFileSync(to, client ? code.replace(/^\s*(["'])use client\1;?/, (m) => `${m}\n${note.trimEnd()}`) : note + code);
};
const isEntry = new Set(entries.map(([f]) => f));
for (const f of localized) if (!isEntry.has(f)) write(f, path.join(OUT, rel(f)));
for (const [f, to] of entries) write(f, to);
fs.copyFileSync(path.join(CONF, "layout.tsx"), path.join(APP_OUT, "layout.tsx"));
const n = [...missing.values()].flat().length;
console.log(`Version portugaise : ${entries.length} pages et mises en page, ${localized.size} fichiers adaptés${n ? `, ${n} texte(s) encore en français (node scripts/langues.mjs --liste)` : ""}.`);
