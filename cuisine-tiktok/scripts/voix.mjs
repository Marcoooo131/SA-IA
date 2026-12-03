#!/usr/bin/env node
// Génère la voix off (ElevenLabs, endpoint « with-timestamps ») et le minutage de chaque mot affiché.
// Résultat mis en cache dans voix/ : un .mp3 par segment + voix/timings.json. Relancer ne régénère que
// ce qui manque ou ce dont le texte a changé (--force pour tout refaire).
//
//   node scripts/voix.mjs              (clé : injectée par le proxy, ou variable ELEVENLABS_API_KEY)
//   node scripts/voix.mjs --only 2
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = join(ROOT, "voix");
const args = process.argv.slice(2);
const only = (args.includes("--only") ? args[args.indexOf("--only") + 1] : "1,2,3,4,5").split(",").map(Number);
const force = args.includes("--force");
const { VOIX, parseVoix } = await import(join(ROOT, "src/voix.js"));
const { VOICE } = await import(join(ROOT, "src/config.js"));

mkdirSync(DIR, { recursive: true });
const TIMINGS = join(DIR, "timings.json");
const timings = existsSync(TIMINGS) ? JSON.parse(readFileSync(TIMINGS, "utf8")) : {};

async function tts(text) {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE.id}/with-timestamps?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "xi-api-key": process.env.ELEVENLABS_API_KEY || "proxy-injected" },
    body: JSON.stringify({ text, model_id: VOICE.model, language_code: "fr", voice_settings: VOICE.settings }),
  });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status} : ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

for (const v of only) {
  const segs = [];
  VOIX[v].forEach((s, i) => {
    if (typeof s === "string") segs.push([`v${v}_${i}`, s]);
    else { segs.push([`v${v}_${i}a`, s.a]); segs.push([`v${v}_${i}b`, s.b]); }
  });
  for (const [key, src] of segs) {
    const mp3 = join(DIR, `${key}.mp3`);
    if (!force && timings[key]?.src === src && existsSync(mp3)) continue;
    const { words, spoken } = parseVoix(src);
    const r = await tts(spoken);
    const al = r.normalized_alignment ?? r.alignment;
    const st = al.character_start_times_seconds, en = al.character_end_times_seconds;
    // la chaîne alignée peut différer légèrement : on recale proportionnellement si besoin
    const k = al.characters.length / spoken.length;
    const idx = (c) => Math.min(st.length - 1, Math.round(c * k));
    timings[key] = {
      src,
      dur: en[en.length - 1],
      words: words.map((w) => ({ text: w.text, s: +st[idx(w.a)].toFixed(3), e: +en[idx(w.b)].toFixed(3) })),
    };
    writeFileSync(mp3, Buffer.from(r.audio_base64, "base64"));
    writeFileSync(TIMINGS, JSON.stringify(timings, null, 1));
    console.log(`${key} ✓ ${timings[key].dur.toFixed(2)} s — ${spoken}`);
  }
}
