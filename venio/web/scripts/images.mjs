// Prépare les images du site en WebP, en deux tailles, à partir des JPEG d'origine (public/captures et public/guide).
// À relancer après de nouvelles captures : npm run images
import { readdir, stat } from "node:fs/promises";
import sharp from "sharp";

const newer = async (a, b) => { try { return (await stat(b)).mtimeMs >= (await stat(a)).mtimeMs && !process.argv.includes("--tout"); } catch { return false; } };
let before = 0, after = 0;
for (const dir of ["public/captures", "public/guide"]) {
  for (const f of (await readdir(dir)).filter((x) => x.endsWith(".jpg"))) {
    const src = `${dir}/${f}`, base = src.replace(/\.jpg$/, "");
    const { width, height } = await sharp(src).metadata();
    const [large, small] = height > width ? [780, 420] : [1280, 640];
    before += (await stat(src)).size;
    // Capture d'ordinateur en haute définition : une version « -l » pour les grands écrans, où 1 280 points paraissent flous.
    for (const [out, w] of [[`${base}.webp`, large], [`${base}-s.webp`, small], ...(width >= 2560 && dir.endsWith("captures") ? [[`${base}-l.webp`, 2560]] : [])]) {
      if (!(await newer(src, out))) await sharp(src).resize({ width: w, withoutEnlargement: true }).webp({ quality: 80, effort: 6 }).toFile(out);
    }
    after += (await stat(`${base}.webp`)).size;
  }
}
console.log(`JPEG d'origine : ${Math.round(before / 1024)} Ko, WebP : ${Math.round(after / 1024)} Ko`);
