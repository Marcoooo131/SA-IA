import { at } from "./engine.js";

// Cale les scènes sur la voix off : allonge les scènes trop courtes, synchronise l'accroche et la bascule
// erreur → solution, et prépare les sous-titres (pages de mots avec minutage absolu).

const LEAD = { hook: 0.1, step: 0.3, promo: 0.25, cta: 0.45, free: 0.12 };
const TAIL = { hook: 0.25, step: 0.45, promo: 0.4, cta: 1.2, free: 0.22 };
const SUB_Y = { step: 1300, promo: 1325, cta: 1330 };

export function applyVoice(video, timings) {
  const clips = [];   // { key, t } pour le mixage
  const words = [];   // { text, s, e, y } en temps absolu
  let t = 0;
  video.scenes.forEach((s, i) => {
    const kA = timings[`v${video.id}_${i}`] ?? timings[`v${video.id}_${i}a`];
    const kB = timings[`v${video.id}_${i}b`];
    const local = [];
    if (!kA) { s.start = t; s.end = t + s.dur; t = s.end; return; }
    const lead = s.lead ?? LEAD[s.kind];
    if (kB && s.switchAt !== undefined) {
      const sw0 = s.switchAt;
      const sw = Math.max(sw0, lead + kA.dur + 0.3);
      const bLead = sw + 0.15;
      s.sfx = (s.sfx ?? []).map(([x, ty]) => [x >= sw0 - 1e-6 ? x + (sw - sw0) : x, ty]);
      s.switchAt = sw;
      s.dur = Math.max(s.dur + (sw - sw0), bLead + kB.dur + TAIL.step);
      local.push([`v${video.id}_${i}a`, lead, kA], [`v${video.id}_${i}b`, bLead, kB]);
    } else {
      s.dur = Math.max(s.dur, lead + kA.dur + (s.tail ?? TAIL[s.kind]));
      local.push([kA === timings[`v${video.id}_${i}`] ? `v${video.id}_${i}` : `v${video.id}_${i}a`, lead, kA]);
    }
    if (s.kind === "hook") {
      // chaque ligne apparaît quand la voix la prononce : ligne n ↔ phrase n
      const ends = [0];
      kA.words.forEach((w, j) => { if (/[.?!]$/.test(w.text) && j < kA.words.length - 1) ends.push(kA.words[j + 1].s); });
      s.lines.forEach((l, j) => { if (j > 0 && ends[j] !== undefined) l.at = lead + ends[j] - 0.05; });
    }
    s.voiced = true;
    s.start = t;
    s.end = t + s.dur;
    s.words = []; // mots de la scène, en temps local : les dessins se calent dessus
    for (const [key, off, k] of local) {
      clips.push({ key, t: t + off });
      for (const w of k.words) s.words.push({ text: w.text, s: off + w.s, e: off + w.e });
      if (s.kind !== "hook") for (const w of k.words) words.push({ text: w.text, s: t + off + w.s, e: t + off + w.e, y: s.subY ?? SUB_Y[s.kind] ?? 1330 });
    }
    // bruitages calés sur les mots : [mot, type, décalage, options de recherche]
    if (s.sfxAt) s.sfx = s.sfxAt.map(([w, ty, d = 0, o]) => [at(s, w, null, o), ty, d]).filter(([x]) => x !== null).map(([x, ty, d]) => [x + d, ty]);
    t = s.end;
  });
  video.duration = t;
  video.clips = clips;
  video.subtitles = paginate(words);
}

// Pages de sous-titres : 26 caractères au plus, coupure aux fins de phrase
function paginate(words) {
  const pages = [];
  let cur = [];
  const flush = () => { if (cur.length) pages.push({ words: cur, y: cur[0].y }); cur = []; };
  for (const w of words) {
    const len = cur.reduce((n, x) => n + x.text.length + 1, 0) + w.text.length;
    const endsSentence = /[.?!]$/.test(w.text) && len <= 33; // pas de mot orphelin en fin de phrase
    if (cur.length && ((len > 26 && !endsSentence) || w.y !== cur[0].y || w.s - cur[cur.length - 1].e > 0.6)) flush();
    cur.push(w);
    if (/[.?!]$/.test(w.text)) flush();
  }
  flush();
  pages.forEach((p, i) => {
    p.t0 = p.words[0].s - 0.05;
    const next = pages[i + 1];
    p.t1 = next ? Math.min(next.words[0].s - 0.05, p.words[p.words.length - 1].e + 0.8) : p.words[p.words.length - 1].e + 0.8;
  });
  return pages;
}
