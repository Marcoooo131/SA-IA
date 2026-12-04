#!/usr/bin/env node
// Importe une voix off générée d'un seul tenant (connecteur ElevenLabs) : voix/brut/vN.mp3 + voix/brut/vN.times
// (début et fin de chaque mot prononcé, dans l'ordre). Découpe l'audio en un clip par segment de src/voix.js
// et écrit voix/timings.json (mots affichés + minutage) au même format que scripts/voix.mjs.
//
//   node scripts/importer-voix.mjs            toutes les vidéos dont le brut existe
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = join(ROOT, "voix");
const { VOIX, parseVoix } = await import(join(ROOT, "src/voix.js"));
const TIMINGS = join(DIR, "timings.json");
const timings = existsSync(TIMINGS) ? JSON.parse(readFileSync(TIMINGS, "utf8")) : {};

for (const v of Object.keys(VOIX).map(Number)) {
  const mp3 = join(DIR, "brut", `v${v}.mp3`), tf = join(DIR, "brut", `v${v}.times`);
  if (!existsSync(mp3) || !existsSync(tf)) continue;
  const nums = readFileSync(tf, "utf8").trim().split(/\s+/).map(Number);
  const times = [];
  for (let i = 0; i < nums.length; i += 2) times.push([nums[i], nums[i + 1]]);
  const total = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp3]).toString());

  const segs = [];
  VOIX[v].forEach((s, i) => {
    if (typeof s === "string") segs.push([`v${v}_${i}`, s]);
    else { segs.push([`v${v}_${i}a`, s.a]); segs.push([`v${v}_${i}b`, s.b]); }
  });
  const parsed = segs.map(([key, src]) => ({ key, src, ...parseVoix(src) }));
  const expected = parsed.reduce((n, p) => n + p.spoken.trim().split(/\s+/).length, 0);
  if (expected !== times.length) throw new Error(`v${v} : ${times.length} mots minutés pour ${expected} attendus`);

  let w = 0;
  parsed.forEach((p, si) => {
    // mots prononcés du segment, avec leur plage de caractères
    const toks = [];
    const re = /\S+/g;
    let m;
    while ((m = re.exec(p.spoken))) toks.push({ a: m.index, b: m.index + m[0].length - 1, t: times[w++] });
    const t0 = Math.max(0, toks[0].t[0] - 0.06);
    const next = parsed[si + 1] ? times[w][0] : total;
    const t1 = Math.min(next - 0.02, toks[toks.length - 1].t[1] + 0.25, total);
    const at = (c) => toks.find((k) => c >= k.a && c <= k.b) ?? toks[toks.length - 1];
    timings[p.key] = {
      src: p.src,
      dur: +(t1 - t0).toFixed(3),
      words: p.words.map((x) => ({ text: x.text, s: +(at(x.a).t[0] - t0).toFixed(3), e: +(at(x.b).t[1] - t0).toFixed(3) })),
    };
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", mp3, "-ss", t0.toFixed(3), "-to", t1.toFixed(3),
      "-af", "afade=t=in:d=0.02,areverse,afade=t=in:d=0.06,areverse", "-c:a", "libmp3lame", "-q:a", "2", join(DIR, `${p.key}.mp3`)]);
  });
  console.log(`v${v} ✓ ${parsed.length} segments, ${times.length} mots`);
}
writeFileSync(TIMINGS, JSON.stringify(timings, null, 1));
