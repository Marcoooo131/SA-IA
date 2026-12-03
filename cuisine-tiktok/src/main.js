// Page de rendu : ?v=1..5 choisit la vidéo ; ?t=12.3 affiche une image fixe ; ?preview lit en temps réel ;
// ?safe superpose les zones masquées par l'interface TikTok.
import { VIDEOS } from "./videos.js";
import { KINDS, TR, background, overlay, safeGuides, subtitles } from "./scenes.js";
import { applyVoice } from "./voice-timing.js";
import { W, H, easeInOut } from "./engine.js";

const q = new URLSearchParams(location.search);
const video = VIDEOS[(Number(q.get("v")) || 1) - 1];
const canvas = document.getElementById("c");
canvas.width = W;
canvas.height = H;
const ctx = canvas.getContext("2d");
const assets = {};

function draw(t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  background(ctx, t);
  const n = video.scenes.length;
  video.scenes.forEach((s, i) => {
    const first = i === 0, last = i === n - 1;
    if (t < s.start || t >= s.end + (last ? 0 : TR)) return;
    const lt = t - s.start;
    let off = 0;
    if (!first && lt < TR) off += W * (1 - easeInOut(lt / TR));
    if (!last && lt > s.dur) off -= W * easeInOut((lt - s.dur) / TR);
    ctx.save();
    ctx.translate(off, 0);
    KINDS[s.kind](ctx, Math.min(lt, s.dur + TR), s, video, assets);
    ctx.restore();
  });
  subtitles(ctx, t, video);
  overlay(ctx, t, video);
  if (q.has("safe")) safeGuides(ctx);
}

// Instants des effets sonores (lus par le script de rendu pour composer la bande-son)
function cues() {
  const out = [{ t: 0, type: "hit" }];
  for (const s of video.scenes) {
    if (s.start > 0) out.push({ t: s.start, type: "whoosh" });
    if (s.kind === "step") out.push({ t: s.start + 0.12, type: "pop" });
    if (s.kind === "hook") for (const l of s.lines) if (l.at > 0.5) out.push({ t: s.start + l.at, type: "hit" });
    if (s.kind === "promo") out.push({ t: s.start + 1.0, type: "pop" });
    if (s.kind === "cta") out.push({ t: s.start + 0.7, type: "ding" });
    for (const [lt, type] of s.sfx ?? []) out.push({ t: s.start + lt, type });
  }
  return out.sort((a, b) => a.t - b.t);
}

async function init() {
  await Promise.all([
    document.fonts.load('800 80px "Bricolage Grotesque"'),
    document.fonts.load('700 80px "Bricolage Grotesque"'),
    document.fonts.load('600 40px "Source Sans 3"'),
    document.fonts.load('700 40px "Source Sans 3"'),
    document.fonts.load('600 40px "IBM Plex Mono"'),
  ]);
  // voix off : si voix/timings.json existe (et que ?muet n'est pas demandé), on cale tout dessus
  if (!q.has("muet")) {
    try {
      const r = await fetch("voix/timings.json");
      if (r.ok) applyVoice(video, await r.json());
    } catch { /* pas de voix off */ }
  }
  const img = new Image();
  img.src = "assets/couverture-elevation.svg";
  await img.decode();
  assets.elevation = img;

  window.drawFrame = (t, quality = 0.92) => { draw(t); return canvas.toDataURL("image/jpeg", quality); };
  window.videoInfo = { duration: video.duration, slug: video.slug, title: video.title, cues: cues(), clips: video.clips ?? [], subtitles: video.subtitles ?? [] };

  if (q.has("preview")) {
    const t0 = performance.now();
    const loop = () => { draw(((performance.now() - t0) / 1000) % video.duration); requestAnimationFrame(loop); };
    loop();
  } else draw(Number(q.get("t") ?? 1.5));
  window.videoReady = true;
}

init().catch((e) => { console.error(e); document.title = "ERREUR " + e.message; });
