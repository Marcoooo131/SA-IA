// Vérifie que tous les textes de l'application ont leur traduction portugaise (src/pt.json), et qu'aucune ne traîne.
//   node scripts/langues.mjs           s'arrête en erreur s'il en manque
//   node scripts/langues.mjs --liste   affiche les textes manquants
// Un texte est soit écrit t("…"), soit rangé dans une constante en tête de fichier et traduit au moment de l'afficher.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const files = ["App.tsx", ...["src", "src/screens", "src/components"].flatMap((d) => fs.readdirSync(path.join(root, d)).filter((f) => /\.tsx?$/.test(f)).map((f) => `${d}/${f}`))];
const CODE = new Set(["Fraunces", "Inter", "Europe/Paris"]);
// Textes venus du téléphone (modules/veanio-calls), affichés par les écrans.
const NATIF = fs.readdirSync(path.join(root, "modules/veanio-calls/android/src/main/java/fr/veanio/calls")).filter((f) => !/^(Notifier|Words|Schedule|Background)\.kt$/.test(f))
  .flatMap((f) => [...fs.readFileSync(path.join(root, "modules/veanio-calls/android/src/main/java/fr/veanio/calls", f), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "").matchAll(/"([A-ZÀ-Ý][a-zà-ÿ]*'?[^"$]* [^"$]*)"/g)].map((m) => m[1]))
  .filter((s) => !/^(CREATE|SELECT|UPDATE|DELETE|INSERT|Bearer)/.test(s));
const texts = new Map(NATIF.map((s) => [s, "modules/veanio-calls"]));
for (const f of files) {
  const sf = ts.createSourceFile(f, fs.readFileSync(path.join(root, f), "utf8"), ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const inside = (n) => { for (let p = n.parent; p; p = p.parent) if (ts.isFunctionLike(p)) return true; return false; };
  const visit = (n) => {
    if (ts.isImportDeclaration(n) || ts.isTypeNode(n)) return;
    if (ts.isCallExpression(n) && /^(t|dire)$/.test(n.expression.getText(sf))) {
      const look = (a) => { if (ts.isStringLiteralLike(a)) texts.set(a.text, f); else if (ts.isConditionalExpression(a)) { look(a.whenTrue); look(a.whenFalse); } else if (ts.isBinaryExpression(a)) look(a.right); };
      look(n.arguments[0]);
    } else if (ts.isStringLiteralLike(n) && !inside(n) && !CODE.has(n.text) && !/rgba\(/.test(n.text) && (/[À-ÿ’«»]|[a-z] [a-zà-ÿ]/.test(n.text) || /^[A-Z][a-z]+$/.test(n.text) || /^(lun|mar|mercre|jeu|vendre|same|diman)(di|che)$/.test(n.text)) && f !== "App.tsx" && f !== "src/langue.ts") texts.set(n.text, f);
    ts.forEachChild(n, visit);
  };
  visit(sf);
}
const pt = JSON.parse(fs.readFileSync(path.join(root, "src/pt.json"), "utf8"));
const missing = [...texts].filter(([k]) => !pt[k]), unused = Object.keys(pt).filter((k) => !texts.has(k));
const holes = (s) => [...new Set([...s.matchAll(/\{(\d+)[|}]/g)].map((m) => m[1]))].sort().join();
const broken = [...texts.keys()].filter((k) => pt[k] && holes(k) !== holes(pt[k]));
if (process.argv.includes("--liste")) { console.log(JSON.stringify(missing.map(([k]) => k), null, 1)); }
for (const [k, f] of missing) console.error(`Sans traduction (${f}) : ${k}`);
for (const k of unused) console.error(`Traduction inutilisée : ${k}`);
for (const k of broken) console.error(`Parties variables différentes : ${k}`);
console.log(`${texts.size} textes, ${missing.length} sans traduction, ${unused.length} inutilisées.`);
process.exit(missing.length || unused.length || broken.length ? 1 : 0);
