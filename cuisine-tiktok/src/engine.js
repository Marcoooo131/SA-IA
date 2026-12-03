// Primitives de dessin et d'animation. Tout est fonction pure du temps : aucune horloge, aucun hasard.

export const W = 1080;
export const H = 1920;

// Charte « Ma cuisine de A à Z »
export const C = {
  encre: "#1E2528", terra: "#D2603A", terraClair: "#F4D3C6", canard: "#2E6E7E", canardClair: "#D5E6EA",
  sable: "#F3EEE6", gris: "#6B7477", filet: "#DDD6CC", blanc: "#FFFFFF", bois: "#C9A27A",
  vert: "#2F8F5B", rouge: "#C8372D", meuble: "#F7F2EA",
};
export const F = { titre: '"Bricolage Grotesque"', texte: '"Source Sans 3"', mono: '"IBM Plex Mono"' };

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const lerp = (a, b, k) => a + (b - a) * k;
export const easeOut = (x) => 1 - Math.pow(1 - x, 3);
export const easeIn = (x) => x * x * x;
export const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const back = (x) => { const c1 = 1.9, c3 = c1 + 1; return x <= 0 ? 0 : 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
export const pulse = (t, f = 2) => 0.5 - 0.5 * Math.cos(t * Math.PI * 2 * f);
export const mm = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

export function font(ctx, size, weight = 800, fam = F.titre) {
  ctx.font = `${weight} ${size}px ${fam}`;
}

export function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// Apparition « pop » d'un élément autour de (x, y)
export function pop(ctx, k, x, y, fn) {
  if (k <= 0) return;
  ctx.save();
  ctx.globalAlpha *= clamp(k * 3);
  const s = back(k);
  ctx.translate(x, y);
  ctx.scale(s, s);
  fn();
  ctx.restore();
}

// ------------------------------------------------------------------ texte enrichi
// *mot* → couleur d'accent ; [mot] → mot blanc dans un bloc terracotta ; \n → retour à la ligne
function tokenize(str) {
  const out = [];
  let cur = "", mode = 0, wordMode = null, star = false, box = false;
  const push = () => { if (cur) out.push({ text: cur, mode: wordMode ?? 0 }); cur = ""; wordMode = null; };
  for (const ch of str) {
    if (ch === "*") { star = !star; continue; }
    if (ch === "[") { box = true; continue; }
    if (ch === "]") { box = false; continue; }
    mode = box ? 2 : star ? 1 : 0;
    if (ch === " ") { push(); continue; }
    if (ch === "\n") { push(); out.push({ br: true }); continue; }
    if (wordMode === null) wordMode = mode;
    cur += ch;
  }
  push();
  return out;
}

export function layoutRich(ctx, str, o) {
  font(ctx, o.size, o.weight, o.fam);
  const space = ctx.measureText(" ").width;
  const pad = o.size * 0.22;
  const lines = [[]];
  let lw = 0;
  for (const tk of tokenize(str)) {
    if (tk.br) { lines.push([]); lw = 0; continue; }
    const w = ctx.measureText(tk.text).width + (tk.mode === 2 ? pad * 2 : 0);
    const line = lines[lines.length - 1];
    if (line.length && lw + space + w > o.maxW) { lines.push([]); lw = 0; }
    lines[lines.length - 1].push({ ...tk, w });
    lw += (lines[lines.length - 1].length > 1 ? space : 0) + w;
  }
  return { lines, space, pad };
}

/**
 * Texte animé mot par mot. Retourne la hauteur occupée.
 * o: size, weight, fam, color, hl, maxW, lh, align ('center' | 'left'), t, start, stagger, pop (bool)
 */
export function rich(ctx, str, x, y, o = {}) {
  const opt = { size: 80, weight: 800, fam: F.titre, color: C.encre, hl: C.terra, maxW: 900, align: "center", t: 1e9, start: -1e9, stagger: 0.07, pop: true, ...o };
  const lh = opt.lh ?? opt.size * 1.14;
  const { lines, space, pad } = layoutRich(ctx, str, opt);
  font(ctx, opt.size, opt.weight, opt.fam);
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  let idx = 0;
  lines.forEach((line, li) => {
    const total = line.reduce((s, w, i) => s + w.w + (i ? space : 0), 0);
    let cx = opt.align === "center" ? x - total / 2 : x;
    const cy = y + li * lh + lh / 2;
    line.forEach((w, wi) => {
      const a = opt.start + idx * opt.stagger;
      const k = seg(opt.t, a, a + 0.3);
      idx++;
      if (k > 0) {
        ctx.save();
        ctx.globalAlpha *= clamp(k * 3);
        const s = opt.pop ? back(k) : 1;
        ctx.translate(cx + w.w / 2, cy);
        ctx.scale(s, s);
        if (w.mode === 2) {
          const next = line[wi + 1], prev = line[wi - 1];
          const joinR = next && next.mode === 2, joinL = prev && prev.mode === 2;
          const r = opt.size * 0.16;
          ctx.fillStyle = opt.hl;
          ctx.beginPath();
          ctx.roundRect(-w.w / 2 - (joinL ? 1 : 0), -opt.size * 0.62, w.w + (joinR ? space + 2 : 0) + (joinL ? 1 : 0), opt.size * 1.2,
            [joinL ? 0 : r, joinR ? 0 : r, joinR ? 0 : r, joinL ? 0 : r]);
          ctx.fill();
          ctx.fillStyle = C.blanc;
        } else ctx.fillStyle = w.mode === 1 ? opt.hl : opt.color;
        ctx.fillText(w.text, 0, opt.size * 0.04);
        ctx.restore();
      }
      cx += w.w + space;
    });
  });
  return lines.length * lh;
}

// ------------------------------------------------------------------ tracés
export function polyline(ctx, pts, p) {
  if (p <= 0) return;
  const lens = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); lens.push(d); total += d; }
  let left = total * clamp(p);
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length && left > 0; i++) {
    const k = Math.min(1, left / lens[i - 1]);
    ctx.lineTo(lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k));
    left -= lens[i - 1];
  }
  ctx.stroke();
}

export function pointOn(pts, p) {
  const lens = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); lens.push(d); total += d; }
  let left = total * (((p % 1) + 1) % 1);
  for (let i = 1; i < pts.length; i++) {
    if (left <= lens[i - 1]) { const k = left / lens[i - 1]; return [lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k)]; }
    left -= lens[i - 1];
  }
  return pts[pts.length - 1];
}

// Étiquette pilule (cote, légende)
export function pill(ctx, x, y, text, o = {}) {
  const { size = 34, bg = C.encre, fg = C.blanc, fam = F.mono, weight = 600, padX = 18 } = o;
  font(ctx, size, weight, fam);
  const w = ctx.measureText(text).width + padX * 2;
  const h = size * 1.55;
  ctx.fillStyle = bg;
  rr(ctx, x - w / 2, y - h / 2, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 1);
  return w;
}

// Ligne de cote façon plan de cuisiniste : trait fin, tirets obliques aux extrémités, chiffres en mono
export function dim(ctx, x1, y1, x2, y2, label, p, o = {}) {
  if (p <= 0) return;
  const { color = C.terra, lw = 2.5, size = 34, tick = 13 } = o;
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const e = easeOut(clamp(p / 0.7));
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const ax = lerp(mx, x1, e), ay = lerp(my, y1, e), bx = lerp(mx, x2, e), by = lerp(my, y2, e);
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = "butt";
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  const nx = -Math.sin(ang), ny = Math.cos(ang);
  const ox = Math.cos(ang + Math.PI / 4) * tick, oy = Math.sin(ang + Math.PI / 4) * tick;
  ctx.lineWidth = lw * 1.4;
  for (const [px, py] of [[ax, ay], [bx, by]]) {
    ctx.beginPath(); ctx.moveTo(px - ox, py - oy); ctx.lineTo(px + ox, py + oy); ctx.stroke();       // tiret oblique
    ctx.lineWidth = lw * 0.8;
    ctx.beginPath(); ctx.moveTo(px - nx * tick * 1.3, py - ny * tick * 1.3); ctx.lineTo(px + nx * tick * 1.3, py + ny * tick * 1.3); ctx.stroke(); // ligne d'attache
    ctx.lineWidth = lw * 1.4;
  }
  ctx.restore();
  if (label) pop(ctx, seg(p, 0.55, 1), mx, my, () => {
    font(ctx, size * 0.82, 600, F.mono);
    const w = ctx.measureText(label).width + 16, h = size * 1.05;
    ctx.fillStyle = C.blanc; rr(ctx, -w / 2, -h / 2, w, h, 6); ctx.fill();
    ctx.fillStyle = color; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(label, 0, 1);
  });
}

// Fiche de plan blanche quadrillée (fond des illustrations), avec son onglet « ÉLÉVATION », « PLAN COTÉ »…
export function planCard(ctx, label, k = 1) {
  if (k <= 0) return;
  ctx.save();
  ctx.globalAlpha *= clamp(k * 1.5);
  const x = -458, y = -332, w = 916, h = 668;
  ctx.fillStyle = "rgba(30,37,40,0.07)"; rr(ctx, x + 6, y + 10, w, h, 30); ctx.fill();
  ctx.fillStyle = C.blanc; rr(ctx, x, y, w, h, 30); ctx.fill();
  ctx.save(); rr(ctx, x, y, w, h, 30); ctx.clip();
  ctx.strokeStyle = "rgba(30,37,40,0.045)"; ctx.lineWidth = 1.5; ctx.beginPath();
  for (let gx = x + 38; gx < x + w; gx += 46) { ctx.moveTo(gx, y); ctx.lineTo(gx, y + h); }
  for (let gy = y + 30; gy < y + h; gy += 46) { ctx.moveTo(x, gy); ctx.lineTo(x + w, gy); }
  ctx.stroke(); ctx.restore();
  ctx.strokeStyle = "rgba(30,37,40,0.10)"; ctx.lineWidth = 2; rr(ctx, x, y, w, h, 30); ctx.stroke();
  if (label) {
    font(ctx, 21, 600, F.mono);
    const tw = ctx.measureText(label).width + 30;
    ctx.fillStyle = C.encre; rr(ctx, x + 28, y - 19, tw, 38, 19); ctx.fill();
    ctx.fillStyle = C.sable; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText(label, x + 43, y + 1);
  }
  ctx.restore();
}

// Arc d'ouverture de porte (plan) : centre = charnière, de a0 à a1, en pointillés
export function swing(ctx, x, y, r, a0, a1, color = C.gris) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.setLineDash([10, 8]);
  ctx.beginPath(); ctx.arc(x, y, r, Math.min(a0, a1), Math.max(a0, a1)); ctx.stroke(); ctx.restore();
}

export function check(ctx, x, y, r, k, color = C.vert) {
  pop(ctx, k, x, y, () => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C.blanc; ctx.lineWidth = r * 0.22; ctx.lineCap = "round"; ctx.lineJoin = "round";
    polyline(ctx, [[-r * 0.45, 0], [-r * 0.1, r * 0.35], [r * 0.5, -r * 0.35]], clamp(k * 1.6));
  });
}

export function cross(ctx, x, y, r, k, color = C.rouge) {
  pop(ctx, k, x, y, () => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C.blanc; ctx.lineWidth = r * 0.22; ctx.lineCap = "round";
    const d = r * 0.38;
    polyline(ctx, [[-d, -d], [d, d]], clamp(k * 2));
    polyline(ctx, [[d, -d], [-d, d]], clamp(k * 2 - 0.5));
  });
}

// Flèche courbe dessinée à la main
export function arrow(ctx, pts, p, color = C.terra, lw = 9) {
  if (p <= 0) return;
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = lw; ctx.lineCap = "round"; ctx.lineJoin = "round";
  polyline(ctx, pts, p);
  if (p > 0.85) {
    const [x, y] = pts[pts.length - 1], [px, py] = pts[pts.length - 2];
    const a = Math.atan2(y - py, x - px);
    const s = lw * 3.2 * seg(p, 0.85, 1);
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * s * 0.6, y + Math.sin(a) * s * 0.6);
    ctx.lineTo(x + Math.cos(a + 2.4) * s, y + Math.sin(a + 2.4) * s);
    ctx.lineTo(x + Math.cos(a - 2.4) * s, y + Math.sin(a - 2.4) * s);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

// Tête de vis vue de face, fente qui tourne
export function screw(ctx, x, y, r, angle, color = C.gris) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color; ctx.strokeStyle = C.encre; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.rotate(angle);
  ctx.strokeStyle = C.encre; ctx.lineWidth = r * 0.25; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-r * 0.6, 0); ctx.lineTo(r * 0.6, 0); ctx.moveTo(0, -r * 0.6); ctx.lineTo(0, r * 0.6); ctx.stroke();
  ctx.restore();
}

// Niveau à bulle (centre x, y), écart de la bulle entre -1 et 1
export function level(ctx, x, y, w, off) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#E8B931"; ctx.strokeStyle = C.encre; ctx.lineWidth = 4;
  rr(ctx, -w / 2, -22, w, 44, 8); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#D9F2C4";
  rr(ctx, -60, -13, 120, 26, 13); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = C.encre; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-18, -13); ctx.lineTo(-18, 13); ctx.moveTo(18, -13); ctx.lineTo(18, 13); ctx.stroke();
  ctx.fillStyle = C.blanc; ctx.strokeStyle = "#7FAF5B"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(clamp(off, -1, 1) * 40, 0, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
}

// Hachures (mur en coupe)
export function hatch(ctx, x, y, w, h, step = 18, color = C.gris) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = "#EEE9E1"; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = color; ctx.lineWidth = 1.5;
  for (let i = -h; i < w + h; i += step) { ctx.beginPath(); ctx.moveTo(x + i, y + h); ctx.lineTo(x + i + h, y); ctx.stroke(); }
  ctx.restore();
  ctx.strokeStyle = C.encre; ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h);
}

// Instant (temps local de la scène) où la voix off dit `word` ; `fb` sans voix off (aperçu ?muet).
// « mot* » = préfixe ; after = ignorer les mots dits avant cet instant ; end = fin du mot plutôt que début.
const N = (x) => x.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
export function at(sc, word, fb, { after = -1, end = false, n = 0 } = {}) {
  const ws = sc?.words;
  if (!ws) return fb;
  const pre = word.endsWith("*"), k = N(word);
  const m = ws.filter((w) => w.s > after && (pre ? N(w.text).startsWith(k) : N(w.text) === k));
  return m[n] ? (end ? m[n].e : m[n].s) : fb;
}

