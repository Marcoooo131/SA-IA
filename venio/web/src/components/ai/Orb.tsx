"use client";
// L'orbe de Veanio : une pelote de fil lumineuse, faite des trois signes du logo. Le point orange est au cœur, le fil s'enroule autour,
// l'anneau tourne pendant une action et se ferme quand elle est faite. Le fil vibre à gauche quand on lui parle, à droite quand Veanio répond.
import { useEffect, useRef, type RefObject } from "react";
import { calm } from "@/lib/motion";

export type Mood = "idle" | "listen" | "think" | "speak" | "act" | "done" | "trouble";
/** Force de la voix, de 0 à 1 : écrite par le micro et la parole, lue à chaque image, sans redessiner la page. */
export type Signal = { level: number };

type V3 = [number, number, number];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

const PTS = 64, CHUNK = 8, PARTS = PTS / CHUNK;
const COS = Array.from({ length: PTS + 1 }, (_, k) => Math.cos((k / PTS) * Math.PI * 2)), SIN = Array.from({ length: PTS + 1 }, (_, k) => Math.sin((k / PTS) * Math.PI * 2));
/** Tours de fil : des cercles inclinés chacun à sa façon, plus ou moins loin du centre, comme sur une vraie pelote. */
const turnsOf = (n: number) => Array.from({ length: n }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / n, th = i * 2.39996, w = Math.sqrt(1 - y * y), axis: V3 = [Math.cos(th) * w, y, Math.sin(th) * w];
  const u = unit(cross(axis, Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), off = ((i * 7) % 9 - 4) * 0.11;
  return { axis, u, v: cross(axis, u), off, q: Math.sqrt(1 - off * off), warm: i % 6 === 2, seed: i * 1.7 };
});
const DUST = Array.from({ length: 76 }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / 76, th = i * 2.39996, w = Math.sqrt(1 - y * y); return { p: [Math.cos(th) * w, y, Math.sin(th) * w] as V3, r: 1.12 + ((i * 37) % 60) / 85, warm: i % 5 === 0 }; });

type Look = { amp: number; voice: number; spin: number; light: number; left: number; right: number; size: number; pulse: number; ill: number };
const LOOKS: Record<Mood, Look> = {
  idle: { amp: 0.035, voice: 0, spin: 0.16, light: 0.72, left: 0.12, right: 0.12, size: 1, pulse: 0.25, ill: 0 },
  listen: { amp: 0.045, voice: 0.17, spin: 0.24, light: 1, left: 1, right: 0.08, size: 1.03, pulse: 0.4, ill: 0 },
  think: { amp: 0.03, voice: 0, spin: 1.9, light: 0.95, left: 0.05, right: 0.05, size: 0.86, pulse: 1, ill: 0 },
  speak: { amp: 0.05, voice: 0.2, spin: 0.38, light: 1, left: 0.08, right: 1, size: 1.05, pulse: 0.5, ill: 0 },
  act: { amp: 0.02, voice: 0, spin: 1.1, light: 1.1, left: 0.5, right: 0.5, size: 0.94, pulse: 0.9, ill: 0 },
  trouble: { amp: 0.15, voice: 0, spin: 0.07, light: 0.66, left: 0.03, right: 0.03, size: 0.96, pulse: 0.05, ill: 1 },
  done: { amp: 0.015, voice: 0, spin: 0.5, light: 1.1, left: 0.05, right: 0.05, size: 1.02, pulse: 0.2, ill: 0 },
};

function halo(rgb: string) {
  const c = document.createElement("canvas"), g = c.getContext("2d")!, s = 256;
  c.width = c.height = s;
  const f = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  f.addColorStop(0, `rgb(${rgb} / 1)`); f.addColorStop(0.25, `rgb(${rgb} / .42)`); f.addColorStop(0.6, `rgb(${rgb} / .1)`); f.addColorStop(1, `rgb(${rgb} / 0)`);
  g.fillStyle = f; g.fillRect(0, 0, s, s);
  return c;
}

/** Le dessin remplit son parent ; l'orbe se place au centre de `slot`, qu'elle suit quand la mise en page change. */
export function Orb({ mood, signal, slot, turns = 28, threads = true, slow = false }: { mood: Mood; signal?: RefObject<Signal>; slot?: RefObject<HTMLElement | null>; turns?: number; threads?: boolean; slow?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null), now = useRef(mood), wake = useRef<() => void>(() => {});
  useEffect(() => { now.current = mood; wake.current(); }, [mood]);

  useEffect(() => {
    const cv = ref.current!, g = cv.getContext("2d")!, still = calm(), strands = turnsOf(turns), blue = halo("96 150 255"), orange = halo("255 160 66");
    const look: Look = { ...LOOKS[now.current] }, at = { x: 0, y: 0, r: 0 };
    let w = 0, h = 0, raf = 0, last = 0, t = 0, spin = 0.6, level = 0, ring = 0, frame = 0, was = now.current;

    const place = (snap: boolean) => {
      const box = cv.getBoundingClientRect(), s = slot?.current?.getBoundingClientRect() ?? box, k = snap ? 1 : 0.085;
      const to = { x: s.left - box.left + s.width / 2, y: s.top - box.top + s.height / 2, r: Math.min(s.width, s.height) * (threads ? 0.35 : 0.37) };
      at.x += (to.x - at.x) * k; at.y += (to.y - at.y) * k; at.r += (to.r - at.r) * k;
    };
    const fit = () => {
      const box = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      w = box.width; h = box.height;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!at.r || still) place(true);
      if (still) paint(0);
    };

    /** Le fil hors de la pelote : il arrive d'en bas à gauche et repart en haut à droite, comme dans le logo. */
    const thread = (side: -1 | 1, power: number, R: number) => {
      const from = at.x + side * R * 1.02, far = side < 0 ? Math.min(from, R * 3.4) : Math.min(w - from, R * 3.4);
      if (far < 12) return;
      const swing = (0.05 + power * (0.12 + level * 0.5)) * R;
      for (let n = 0; n < (power > 0.3 ? 3 : 1); n++) {
        const a = (n ? 0.3 * power : 0.3 + 0.55 * power) * look.light, rgb = n === 1 ? "255 176 92" : "214 229 255", line = g.createLinearGradient(from, 0, from + side * far, 0);
        line.addColorStop(0, `rgb(${rgb} / ${a})`); line.addColorStop(0.55, `rgb(${rgb} / ${a * 0.7})`); line.addColorStop(1, `rgb(${rgb} / 0)`);
        g.strokeStyle = line; g.lineWidth = n ? 1 : 1.7; g.beginPath();
        for (let k = 0; k <= 48; k++) {
          const p = k / 48, ease = p * p * (3 - 2 * p), bow = Math.sin(Math.PI * Math.min(1, p * 1.15));
          const y = at.y - side * ease * R * 0.42 + bow * swing * Math.sin(p * (9 + n * 3) * side - t * (5 + n) + n * 2) * (1 - n * 0.22);
          if (k) g.lineTo(from + side * far * p, y); else g.moveTo(from, y);
        }
        g.stroke();
      }
      if (power > 0.4) for (let n = 0; n < 3; n++) {   // petits points orange : la parole qui entre, ou qui sort
        const p0 = (t * 0.55 + n / 3) % 1, p = side < 0 ? 1 - p0 : p0, ease = p * p * (3 - 2 * p), bow = Math.sin(Math.PI * Math.min(1, p * 1.15));
        g.fillStyle = `rgb(255 176 92 / ${(1 - p) * 0.95 * power})`; g.beginPath();
        g.arc(from + side * far * p, at.y - side * ease * R * 0.42 + bow * swing * Math.sin(p * 9 * side - t * 5), 2.4, 0, 7); g.fill();
      }
    };

    const paint = (dt: number) => {
      const target = LOOKS[now.current], k = still ? 1 : 1 - Math.exp(-dt * 5.5);
      for (const key of Object.keys(look) as (keyof Look)[]) look[key] += (target[key] - look[key]) * k;
      if (was !== now.current) { was = now.current; if (was === "done") ring = still ? 1 : 0.001; }
      if (ring > 0 && ring < 1) ring = Math.min(1, ring + dt * 1.6);
      if (was !== "done") ring = 0;
      // Sans mesure du son, la parole garde un rythme de syllabes.
      const want = signal?.current ? signal.current.level * (now.current === "speak" ? 0.45 + 0.55 * Math.abs(Math.sin(t * 9.3) * Math.sin(t * 3.1 + 1)) : 1) : 0;
      level += (want - level) * (still ? 1 : 1 - Math.exp(-dt * 14));
      if (signal?.current) signal.current.level *= Math.exp(-dt * (now.current === "speak" ? 0.5 : 2.1));
      spin += look.spin * dt; t += dt;

      const breath = 1 + Math.sin(t * 1.3) * 0.012, R = at.r * look.size * breath, amp = look.amp + look.voice * level;
      const ry = spin, rx = 0.42 + Math.sin(t * 0.23) * 0.12, cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
      g.clearRect(0, 0, w, h);
      g.globalCompositeOperation = "lighter"; g.lineJoin = "round";

      const glow = (img: HTMLCanvasElement, r: number, a: number) => { g.globalAlpha = Math.min(1, a); g.drawImage(img, at.x - r, at.y - r, r * 2, r * 2); };
      glow(blue, R * (2.15 + level * 0.35), 0.4 * look.light);
      glow(orange, R * (0.95 + level * 0.5), (0.42 + level * 0.3) * look.light);
      g.globalAlpha = 1;
      if (threads) { thread(-1, look.left, R); thread(1, look.right, R); }

      for (const s of strands) {
        const pulse = (t * (0.22 + look.pulse * 0.75) + s.seed * 0.31) % 1;
        let px = 0, py = 0;
        for (let c = 0; c < PARTS; c++) {
          let depth = 0;
          g.beginPath();
          for (let j = 0; j <= CHUNK; j++) {
            const n = c * CHUNK + j, a = (n / PTS) * Math.PI * 2;
            const m = 1 + amp * (0.55 * Math.sin(3 * a + t * 1.7 + s.seed) + 0.35 * Math.sin(5 * a - t * 2.3 + s.seed * 2) + 0.3 * Math.sin(8 * a + t * 4.1 + s.seed) * level);
            const X = (s.axis[0] * s.off + (s.u[0] * COS[n] + s.v[0] * SIN[n]) * s.q) * m, Y = (s.axis[1] * s.off + (s.u[1] * COS[n] + s.v[1] * SIN[n]) * s.q) * m, Z = (s.axis[2] * s.off + (s.u[2] * COS[n] + s.v[2] * SIN[n]) * s.q) * m;
            const x1 = X * cy + Z * sy, z1 = Z * cy - X * sy, y1 = Y * cx - z1 * sx, z2 = Y * sx + z1 * cx, f = 1 / (1 - z2 * 0.16);
            px = at.x + x1 * R * f; py = at.y + y1 * R * f; depth += z2;
            if (j) g.lineTo(px, py); else g.moveTo(px, py);
          }
          const near = (depth / (CHUNK + 1) + 1) / 2, d = Math.abs(((c + 0.5) / PARTS - pulse + 1.5) % 1 - 0.5), spark = Math.max(0, 1 - d * 7) * look.pulse;
          const al = Math.min(1, (0.06 + 0.42 * near * near + spark * 0.55) * look.light * (s.warm ? 1.35 : 1));
          const dull = 1 - look.ill * 0.72;   // un souci : le fil se détend et perd ses couleurs
          g.strokeStyle = s.warm ? `rgb(255 ${Math.round((158 + 50 * near) * (1 - look.ill * 0.42))} ${Math.round((66 + 70 * near) * (1 - look.ill * 0.1))} / ${al})` : `rgb(${Math.round(120 + 100 * near)} ${Math.round((168 + 66 * near) * (1 - look.ill * 0.16))} ${Math.round(255 * (0.62 + 0.38 * dull))} / ${al * (0.7 + 0.3 * dull)})`;
          g.lineWidth = (0.7 + near * 0.95) * (s.warm ? 1.25 : 1) * Math.max(0.75, Math.min(1.35, R / 120));
          g.stroke();
        }
      }
      for (const p of DUST) {
        const r = p.r + level * 0.12, x1 = (p.p[0] * cy + p.p[2] * sy) * r, z1 = (p.p[2] * cy - p.p[0] * sy) * r, y1 = p.p[1] * r * cx - z1 * sx, z2 = (p.p[1] * r * sx + z1 * cx) / r;
        g.fillStyle = p.warm ? `rgb(255 176 92 / ${0.12 + 0.4 * (z2 + 1) / 2})` : `rgb(196 218 255 / ${0.08 + 0.34 * (z2 + 1) / 2})`;
        const z = 0.8 + (z2 + 1) * 0.55; g.fillRect(at.x + x1 * R - z / 2, at.y + y1 * R - z / 2, z, z);
      }
      // Le cœur : le point orange du logo.
      const core = R * (0.075 + level * 0.03);
      glow(orange, core * 5.5, 0.9); g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over"; g.fillStyle = "#f28c28"; g.beginPath(); g.arc(at.x, at.y, core, 0, 7); g.fill();
      g.fillStyle = "rgb(255 226 190 / .9)"; g.beginPath(); g.arc(at.x - core * 0.22, at.y - core * 0.24, core * 0.42, 0, 7); g.fill();
      if (now.current === "act") {   // l'action est en cours : l'anneau cherche à se fermer
        g.strokeStyle = "rgb(255 176 92 / .95)"; g.lineCap = "round"; g.lineWidth = Math.max(2.5, R * 0.03); g.beginPath(); g.arc(at.x, at.y, R * 1.2, t * 4.2, t * 4.2 + 1.5 + Math.sin(t * 2.4) * 0.9); g.stroke(); g.lineCap = "butt";
      }
      // L'anneau : il se ferme quand c'est fait.
      if (ring) {
        const e = 1 - (1 - ring) ** 3;
        g.strokeStyle = "#fff"; g.lineWidth = Math.max(3, R * 0.035); g.beginPath(); g.arc(at.x, at.y, R * 1.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * e); g.stroke();
        g.strokeStyle = `rgb(255 176 92 / ${1 - ring})`; g.lineWidth = 1.5; g.beginPath(); g.arc(at.x, at.y, R * (1.2 + e * 0.75), 0, 7); g.stroke();
      }
    };

    const loop = (ms: number) => {
      if (slow && now.current === "idle" && ms - last < 90) { raf = requestAnimationFrame(loop); return; }   // au repos sur toutes les pages : une dizaine d'images par seconde suffit
      const dt = Math.min(slow ? 0.1 : 0.05, (ms - (last || ms)) / 1000);
      last = ms;
      if (frame++ % 90 === 0 && Math.abs(cv.getBoundingClientRect().width - w) > 1) fit();
      place(false); paint(dt);
      raf = requestAnimationFrame(loop);
    };
    const sizes = new ResizeObserver(fit);
    sizes.observe(cv);
    if (slot?.current) sizes.observe(slot.current);
    fit();
    if (still) wake.current = () => { place(true); paint(0); };
    else raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); sizes.disconnect(); wake.current = () => {}; };
  }, [signal, slot, threads, turns, slow]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />;
}
