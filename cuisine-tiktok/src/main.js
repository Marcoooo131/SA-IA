// Page de rendu : ?v=1..5 choisit la vidéo ; ?t=12.3 affiche une image fixe ; ?preview lit en temps réel ;
// ?safe superpose les zones masquées par l'interface TikTok.
import { VIDEOS } from "./videos.js";
import { KINDS, TR, background, overlay, safeGuides, subtitles } from "./scenes.js";
import { applyVoice } from "./voice-timing.js";
import { W, H, C, easeInOut, easeOut, lerp, clamp } from "./engine.js";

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
    if (video.transition === "punch") {
      // entrée : léger zoom arrière + fondu ; sortie : recul et fondu (la bande terracotta masque le raccord)
      let z = 1, a = 1;
      if (!first && lt < TR) { const k = easeOut(lt / TR); z = lerp(1.14, 1, k); a = k; }
      if (!last && lt > s.dur) { const k = (lt - s.dur) / TR; z = lerp(1, 0.9, k); a = 1 - k; }
      ctx.globalAlpha = clamp(a);
      ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2);
    } else ctx.translate(off, 0);
    KINDS[s.kind](ctx, Math.min(lt, s.dur + TR), s, video, assets);
    ctx.restore();
  });
  if (video.transition === "punch") {
    // bande terracotta en diagonale qui balaie l'écran à chaque changement de scène
    for (const s of video.scenes.slice(0, -1)) {
      const k = (t - s.end + 0.06) / (TR + 0.12);
      if (k <= 0 || k >= 1) continue;
      const x = lerp(-W * 1.1, W * 1.6, easeInOut(k));
      ctx.save(); ctx.fillStyle = C.terra;
      ctx.beginPath(); ctx.moveTo(x - 260, 0); ctx.lineTo(x + 60, 0); ctx.lineTo(x - 300, H); ctx.lineTo(x - 620, H); ctx.closePath(); ctx.fill();
      ctx.fillStyle = C.encre; ctx.beginPath(); ctx.moveTo(x + 90, 0); ctx.lineTo(x + 150, 0); ctx.lineTo(x - 210, H); ctx.lineTo(x - 270, H); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
  const cur = video.scenes.find((s) => t >= s.start && t < s.end);
  if (!cur?.noSubs) subtitles(ctx, t, video, cur?.dark);
  overlay(ctx, t, video, cur?.dark);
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
  // visuels de l'ebook (libres de droits) : couverture, pages intérieures, photos d'ambiance
  const load = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; };
  const PAGE_IDS = [1, 3, 5, 7, 20, 22, 31, 33, 46, 49, 65, 67, 75, 99, 101, 103, 120, 130, 160, 162, 172, 174, 190, 192];
  const pages = await Promise.all(PAGE_IDS.map((n) => load(`assets/ebook/pages/page-${String(n).padStart(3, "0")}.webp`)));
  assets.pages = Object.fromEntries(PAGE_IDS.map((n, i) => [n, pages[i]]));
  assets.cover = assets.pages[1];
  assets.photos = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => load(`assets/ebook/photo-${String(n).padStart(2, "0")}.webp`)));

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
