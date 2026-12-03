// Bande-son originale synthétisée (aucun sample externe) : boucle électro-pop à 120 BPM
// + effets sonores calés sur les instants fournis par la page (cues). Déterministe.
import { writeFileSync } from "node:fs";

const SR = 48000;
const BEAT = 0.5;            // 120 BPM
const STEP = BEAT / 2;       // croches

// accords (fondamentale basse + triade), une mesure (2 s) chacun : Am – F – C – G
const PROG = [
  { root: 110.0, tri: [220.0, 261.63, 329.63] },
  { root: 87.31, tri: [174.61, 220.0, 261.63] },
  { root: 130.81, tri: [261.63, 329.63, 392.0] },
  { root: 98.0, tri: [196.0, 246.94, 293.66] },
];

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
}

export function renderSoundtrack(duration, cues, file, voiceSpans = []) {
  const n = Math.ceil((duration + 0.05) * SR);
  const L = new Float32Array(n), R = new Float32Array(n);
  const noise = rng(42);
  const add = (i, v, pan = 0) => { if (i >= 0 && i < n) { L[i] += v * (1 - Math.max(0, pan)); R[i] += v * (1 + Math.min(0, pan)); } };

  // ---------------------------------------------------------------- musique
  const kicks = [];
  for (let t = 0; t < duration; t += BEAT) kicks.push(t);
  const duck = (t) => { // compression « pompe » déclenchée par la grosse caisse
    const k = Math.floor(t / BEAT) * BEAT;
    return 1 - 0.55 * Math.exp(-(t - k) * 9);
  };
  const steps = Math.ceil(duration / STEP);
  for (let s = 0; s < steps; s++) {
    const t0 = s * STEP;
    const bar = Math.floor(t0 / 2) % 4;
    const ch = PROG[bar];
    const i0 = Math.floor(t0 * SR);
    // grosse caisse (temps)
    if (s % 2 === 0) {
      let ph = 0;
      for (let j = 0; j < 0.32 * SR; j++) {
        const tt = j / SR;
        const f = 48 + 110 * Math.exp(-tt * 28);
        ph += (2 * Math.PI * f) / SR;
        add(i0 + j, Math.sin(ph) * Math.exp(-tt * 9) * 0.62);
      }
    }
    // clap (temps 2 et 4)
    if (s % 4 === 2) {
      let lp = 0;
      for (let j = 0; j < 0.2 * SR; j++) {
        const tt = j / SR;
        const env = Math.exp(-tt * 22) + 0.6 * Math.exp(-Math.abs(tt - 0.012) * 300);
        const x = noise(); lp += 0.45 * (x - lp);
        add(i0 + j, (x - lp) * env * 0.22);
      }
    }
    // charleston (contretemps) + doubles plus légers
    for (const [off, vol] of [[STEP / 2, 0.05], [0, s % 2 ? 0.1 : 0]]) {
      if (!vol) continue;
      let prev = 0;
      const ii = Math.floor((t0 + off) * SR);
      for (let j = 0; j < 0.05 * SR; j++) {
        const x = noise(); const hp = x - prev; prev = x;
        add(ii + j, hp * Math.exp(-(j / SR) * 70) * vol, s % 2 ? 0.25 : -0.25);
      }
    }
    // basse en croches, octave sur les contretemps
    {
      const f = ch.root * (s % 2 ? 2 : 1);
      let ph = 0;
      for (let j = 0; j < STEP * SR * 0.92; j++) {
        const tt = j / SR;
        ph += (2 * Math.PI * f) / SR;
        const v = (Math.sin(ph) + 0.35 * Math.sin(2 * ph) + 0.12 * Math.sin(3 * ph)) * Math.min(1, tt * 200) * Math.exp(-tt * 5);
        add(i0 + j, v * 0.2 * duck(t0 + tt));
      }
    }
    // accords syncopés
    if ([1, 3, 6].includes(s % 8)) {
      for (let j = 0; j < 0.45 * SR; j++) {
        const tt = j / SR;
        let v = 0;
        for (const [k, f] of ch.tri.entries()) {
          const p = 2 * Math.PI * f * tt;
          v += (Math.sin(p) + 0.3 * Math.sin(2 * p + k)) * (k === 1 ? 0.9 : 1);
        }
        v *= Math.min(1, tt * 300) * Math.exp(-tt * 7) * 0.055 * duck(t0 + tt);
        add(i0 + j, v, (s % 8 === 3 ? 0.3 : -0.3) * 0.5);
      }
    }
    // petite mélodie arpégée en fin de mesure
    if (s % 8 === 7) {
      const f = ch.tri[2] * 2;
      for (let j = 0; j < 0.22 * SR; j++) {
        const tt = j / SR;
        add(i0 + j, Math.sin(2 * Math.PI * f * tt) * Math.exp(-tt * 14) * 0.06);
      }
    }
  }

  // musique baissée sous la voix off (rampes de 150 ms)
  if (voiceSpans.length) {
    const DUCK = 0.3, R0 = 0.15;
    for (let j = 0; j < n; j++) {
      const t = j / SR;
      let g = 1;
      for (const [a, b] of voiceSpans) {
        const k = Math.min(Math.max((t - (a - R0)) / R0, 0), 1) * Math.min(Math.max((b + R0 - t) / R0, 0), 1);
        g = Math.min(g, 1 - (1 - DUCK) * k);
      }
      L[j] *= g; R[j] *= g;
    }
  }

  // ---------------------------------------------------------------- effets
  const SFX = {
    whoosh(i) {
      let lp = 0;
      const len = 0.42 * SR;
      for (let j = 0; j < len; j++) {
        const x = j / len;
        const a = 0.04 + 0.5 * Math.sin(Math.PI * x);
        lp += a * (noise() - lp);
        add(i - len * 0.6 + j, lp * Math.pow(Math.sin(Math.PI * x), 2) * 0.55, (x - 0.5) * 0.8);
      }
    },
    pop(i) {
      let ph = 0;
      for (let j = 0; j < 0.1 * SR; j++) {
        const tt = j / SR;
        ph += (2 * Math.PI * (480 + 700 * (1 - Math.exp(-tt * 60)))) / SR;
        add(i + j, Math.sin(ph) * Math.exp(-tt * 38) * 0.32);
      }
    },
    hit(i) {
      let ph = 0, lp = 0;
      for (let j = 0; j < 0.6 * SR; j++) {
        const tt = j / SR;
        ph += (2 * Math.PI * (42 + 90 * Math.exp(-tt * 18))) / SR;
        lp += 0.2 * (noise() - lp);
        add(i + j, Math.sin(ph) * Math.exp(-tt * 5) * 0.55 + lp * Math.exp(-tt * 9) * 0.35);
      }
    },
    ding(i) {
      for (let j = 0; j < 0.7 * SR; j++) {
        const tt = j / SR;
        add(i + j, (Math.sin(2 * Math.PI * 1318.5 * tt) + 0.6 * Math.sin(2 * Math.PI * 1975.5 * tt)) * Math.exp(-tt * 7) * 0.13);
      }
    },
    buzz(i) {
      let lp = 0;
      for (let j = 0; j < 0.3 * SR; j++) {
        const tt = j / SR;
        const sq = Math.sign(Math.sin(2 * Math.PI * 118 * tt)) + Math.sign(Math.sin(2 * Math.PI * 125 * tt));
        lp += 0.15 * (sq - lp);
        add(i + j, lp * Math.min(1, tt * 300) * Math.min(1, (0.3 - tt) * 40) * 0.12);
      }
    },
    tick(i) {
      for (let j = 0; j < 0.04 * SR; j++) {
        const tt = j / SR;
        add(i + j, Math.sin(2 * Math.PI * 2100 * tt) * Math.exp(-tt * 120) * 0.22);
      }
    },
    stamp(i) {
      let ph = 0;
      for (let j = 0; j < 0.3 * SR; j++) {
        const tt = j / SR;
        ph += (2 * Math.PI * (45 + 70 * Math.exp(-tt * 25))) / SR;
        add(i + j, Math.sin(ph) * Math.exp(-tt * 12) * 0.6 + noise() * Math.exp(-tt * 45) * 0.25);
      }
    },
    screw(i) {
      for (let c = 0; c < 18; c++) {
        const ii = i + Math.floor(c * 0.065 * SR);
        for (let j = 0; j < 0.012 * SR; j++) add(ii + j, noise() * Math.exp(-(j / SR) * 400) * 0.16);
      }
    },
  };
  for (const c of cues) SFX[c.type]?.(Math.floor(c.t * SR));

  // fondu de fin + normalisation crête
  const fadeN = Math.floor(0.5 * SR);
  for (let j = 0; j < fadeN; j++) { const g = j / fadeN; L[n - 1 - j] *= g; R[n - 1 - j] *= g; }
  let peak = 0;
  for (let j = 0; j < n; j++) peak = Math.max(peak, Math.abs(L[j]), Math.abs(R[j]));
  const gain = 0.89 / (peak || 1);

  const buf = Buffer.alloc(44 + n * 4);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * 4, 40);
  for (let j = 0; j < n; j++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[j] * gain)) * 32767), 44 + j * 4);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[j] * gain)) * 32767), 46 + j * 4);
  }
  writeFileSync(file, buf);
}
