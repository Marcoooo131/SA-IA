#!/usr/bin/env node
// Rendu déterministe : Playwright dessine chaque image n à t = n / fps, FFmpeg encode, la bande-son est
// synthétisée à partir des mêmes instants. Image et son ne peuvent pas se décaler.
//
//   node scripts/render.mjs                    les 5 vidéos → out/*.mp4
//   node scripts/render.mjs --only 2,4         seulement certaines vidéos
//   node scripts/render.mjs --stills 1,6,12    images fixes → out/stills/ (ajouter --safe pour les zones TikTok)
//   node scripts/render.mjs --fps 15           brouillon rapide
import { spawn } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderSoundtrack } from "./audio.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "out");
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i === -1 ? def : args[i + 1]; };
const flag = (name) => args.includes(`--${name}`);
const { VIDEO } = await import(join(ROOT, "src/config.js"));
const fps = Number(opt("fps", VIDEO.fps));
const only = opt("only", "1,2,3,4,5,6").split(",").map(Number);
const parallel = Number(opt("parallel", 2));

async function loadPlaywright() {
  try { return await import("playwright"); } catch {
    const require = createRequire(import.meta.url);
    for (const p of [process.env.PLAYWRIGHT_MODULE, "/opt/node-tools/node_modules/playwright", "playwright"].filter(Boolean)) {
      try { return require(p); } catch { /* suivant */ }
    }
    throw new Error("Playwright introuvable : npm install playwright (ou PLAYWRIGHT_MODULE=chemin)");
  }
}

const MIME = { ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".json": "application/json", ".mp3": "audio/mpeg", ".webp": "image/webp" };
function serve() {
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^([/\\])+/, "");
    const file = join(ROOT, path || "index.html");
    if (!file.startsWith(ROOT) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "Content-Type": MIME[extname(file)] || "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

const run = (cmd, a) => new Promise((ok, ko) => {
  const p = spawn(cmd, a, { stdio: ["ignore", "ignore", "pipe"] });
  let err = "";
  p.stderr.on("data", (d) => (err += d));
  p.on("close", (c) => (c === 0 ? ok() : ko(new Error(`${cmd} ${c}\n${err.slice(-2000)}`))));
});
const stamp = (t) => { const ms = Math.max(0, Math.round(t * 1000)); const p = (n, l = 2) => String(n).padStart(l, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
const srt = (pages) => pages.map((p, i) => `${i + 1}\n${stamp(p.t0)} --> ${stamp(p.t1)}\n${p.words.map((w) => w.text).join(" ")}\n`).join("\n");
const decode = (u) => Buffer.from(u.slice(u.indexOf(",") + 1), "base64");

mkdirSync(OUT, { recursive: true });
const { chromium } = await loadPlaywright();
const server = await serve();
const base = `http://127.0.0.1:${server.address().port}/index.html`;
const browser = await chromium.launch({ args: ["--font-render-hinting=none"] });

async function open(v) {
  const page = await browser.newPage({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.error(`[v${v}] page error:`, e.message));
  page.on("console", (m) => m.type() === "error" && console.error(`[v${v}]`, m.text()));
  await page.goto(`${base}?v=${v}${flag("safe") ? "&safe" : ""}`);
  await page.waitForFunction(() => window.videoReady === true, null, { timeout: 60_000 });
  return page;
}

async function stills(v, times) {
  const page = await open(v);
  mkdirSync(join(OUT, "stills"), { recursive: true });
  for (const t of times) {
    const data = await page.evaluate((t) => window.drawFrame(t, 0.9), t);
    writeFileSync(join(OUT, "stills", `v${v}_${t.toFixed(1).padStart(5, "0")}.jpg`), decode(data));
  }
  await page.close();
}

async function renderVideo(v) {
  const page = await open(v);
  const info = await page.evaluate(() => window.videoInfo);
  const frames = Math.round(info.duration * fps);
  const tmpV = join(OUT, `.${info.slug}_video.mp4`), tmpA = join(OUT, `.${info.slug}_audio.wav`);
  const final = join(OUT, `${info.slug}.mp4`);
  const t0 = Date.now();
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
    "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", "-profile:v", "high", "-g", String(fps * 2), tmpV],
  { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((ok, ko) => ff.on("close", (c) => (c === 0 ? ok() : ko(new Error("ffmpeg " + c)))));
  for (let f = 0; f < frames; f++) {
    const data = await page.evaluate((t) => window.drawFrame(t, 0.93), f / fps);
    if (!ff.stdin.write(decode(data))) await new Promise((r) => ff.stdin.once("drain", r));
    if (f % (fps * 5) === 0) process.stdout.write(`[v${v}] ${Math.round((100 * f) / frames)} %\n`);
  }
  ff.stdin.end();
  await done;
  await page.close();
  // durée de chaque clip de voix (pour baisser la musique dessous)
  const timings = info.clips.length ? JSON.parse(readFileSync(join(ROOT, "voix/timings.json"), "utf8")) : {};
  const spans = info.clips.map((c) => [c.t, c.t + timings[c.key].dur]);
  renderSoundtrack(info.duration, info.cues, tmpA, spans);
  // mixage : bande-son + chaque clip de voix placé à son instant, puis normalisation −14 LUFS
  const inputs = ["-i", tmpV, "-i", tmpA];
  const filters = [];
  info.clips.forEach((c, i) => {
    inputs.push("-i", join(ROOT, "voix", `${c.key}.mp3`));
    const ms = Math.round(c.t * 1000);
    filters.push(`[${i + 2}:a]aresample=48000,pan=stereo|c0=c0|c1=c0,volume=1.9,adelay=${ms}|${ms}[v${i}]`);
  });
  const mixIn = ["[1:a]", ...info.clips.map((_, i) => `[v${i}]`)].join("");
  filters.push(`${mixIn}amix=inputs=${info.clips.length + 1}:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]`);
  await run("ffmpeg", ["-y", ...inputs, "-filter_complex", filters.join(";"), "-map", "0:v", "-map", "[a]", "-c:v", "copy",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", final]);
  if (info.subtitles.length) writeFileSync(final.replace(/\.mp4$/, ".srt"), srt(info.subtitles));
  rmSync(tmpV); rmSync(tmpA);
  console.log(`[v${v}] ✓ ${final} (${info.duration.toFixed(1)} s, ${frames} images, ${((Date.now() - t0) / 1000).toFixed(0)} s de rendu)`);
}

try {
  if (opt("stills")) {
    const times = opt("stills").split(",").map(Number);
    for (const v of only) await stills(v, times);
  } else {
    const queue = [...only];
    await Promise.all(Array.from({ length: parallel }, async () => { while (queue.length) await renderVideo(queue.shift()); }));
  }
} finally {
  await browser.close();
  server.close();
}
