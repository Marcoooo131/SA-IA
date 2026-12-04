// Gabarits de scènes communs aux 5 vidéos : accroche, étape de tuto, ebook, appel à l'action.
import { BRAND } from "./config.js";
import { C, F, W, H, back, check, planCard, clamp, cross, easeInOut, easeOut, font, lerp, pill, pop, pulse, rich, rr, seg, arrow } from "./engine.js";

export const CX = 505;           // centre horizontal du contenu (colonne de boutons TikTok à droite)
export const ART_Y = 930;        // centre de la zone d'illustration
export const TR = 0.32;          // durée des transitions (s)

// ------------------------------------------------------------------ fond et habillage
export function background(ctx, t) {
  ctx.fillStyle = C.sable;
  ctx.fillRect(0, 0, W, H);
  // papier millimétré (le plan du cuisiniste), qui défile lentement
  const off = (t * 14) % 60;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(30,37,40,0.055)";
  ctx.beginPath();
  for (let x = 0; x <= W; x += 60) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = -60 + off; y <= H; y += 60) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(30,37,40,0.08)";
  ctx.beginPath();
  for (let x = 0; x <= W; x += 300) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = -300 + ((t * 14) % 300); y <= H; y += 300) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
  // vignette douce
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.75);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(60,40,20,0.10)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

export function overlay(ctx, t, video, dark = false) {
  // marque en haut à gauche
  font(ctx, 26, 600, F.mono);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = dark ? C.sable : C.encre;
  ctx.fillText("MA CUISINE DE A À Z", 74, 196);
  ctx.fillStyle = C.terra;
  ctx.fillRect(74, 218, 64, 5);
  // barre de progression fine sous la marque
  const p = clamp(t / video.duration);
  ctx.fillStyle = dark ? "rgba(243,238,230,0.2)" : "rgba(30,37,40,0.12)";
  rr(ctx, 74, 236, 420, 8, 4); ctx.fill();
  ctx.fillStyle = C.terra;
  rr(ctx, 74, 236, Math.max(8, 420 * p), 8, 4); ctx.fill();
}

export function safeGuides(ctx) {
  ctx.save();
  ctx.fillStyle = "rgba(255,0,80,0.18)";
  ctx.fillRect(0, 0, W, 160);          // onglets en haut
  ctx.fillRect(0, 1480, W, H - 1480);  // légende + nom du compte
  ctx.fillRect(950, 700, W - 950, 780); // boutons à droite
  ctx.restore();
}

// ------------------------------------------------------------------ couverture de l'ebook (redessinée)
export function drawBook(ctx, x, y, s, assets, tilt = 0) {
  const w = 520, h = 735;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(s, s);
  // ombre portée
  ctx.fillStyle = "rgba(30,37,40,0.22)";
  rr(ctx, -w / 2 + 26, -h / 2 + 30, w, h, 10); ctx.fill();
  // tranche des pages
  ctx.fillStyle = "#FBF8F2";
  rr(ctx, -w / 2 + 10, -h / 2 + 10, w, h, 8); ctx.fill();
  ctx.strokeStyle = C.filet; ctx.lineWidth = 2;
  for (let i = 3; i < 10; i += 3) { ctx.beginPath(); ctx.moveTo(w / 2 + i - 2, -h / 2 + 14); ctx.lineTo(w / 2 + i - 2, h / 2 + 6); ctx.stroke(); }
  // couverture : la vraie couverture de l'ebook si elle est chargée
  if (assets?.cover) {
    ctx.save(); rr(ctx, -w / 2, -h / 2, w, h, 8); ctx.clip();
    ctx.drawImage(assets.cover, -w / 2, -h / 2, w, h);
    const gl = ctx.createLinearGradient(-w / 2, 0, -w / 2 + 40, 0);
    gl.addColorStop(0, "rgba(0,0,0,0.25)"); gl.addColorStop(0.5, "rgba(255,255,255,0.12)"); gl.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gl; ctx.fillRect(-w / 2, -h / 2, 40, h);
    ctx.restore();
    ctx.restore();
    return;
  }
  ctx.fillStyle = C.canard;
  rr(ctx, -w / 2, -h / 2, w, h, 8); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.10)";
  ctx.fillRect(-w / 2, -h / 2, 26, h);
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.fillRect(-w / 2 + 26, -h / 2, 4, h);
  // fenêtre blanche
  const fx = -w / 2 + 50, fy = -h / 2 + 150, fw = w - 80, fh = h - 190;
  ctx.fillStyle = C.blanc;
  rr(ctx, fx, fy, fw, fh, 10); ctx.fill();
  font(ctx, 15, 600, F.mono); ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  ctx.fillStyle = C.blanc;
  ctx.fillText("GUIDE PRATIQUE · ÉDITION 2026", -w / 2 + 50, -h / 2 + 70);
  font(ctx, 19, 700, F.texte);
  ctx.fillText("Indépendant de toute marque", -w / 2 + 50, -h / 2 + 100);
  ctx.fillStyle = C.gris; font(ctx, 13, 600, F.mono);
  ctx.fillText("CONCEVOIR · CHOISIR · INSTALLER · ENTRETENIR", fx + 26, fy + 44);
  ctx.fillStyle = C.encre; font(ctx, 64, 800, F.titre);
  ctx.fillText("Ma cuisine", fx + 24, fy + 118);
  ctx.fillText("de A à Z", fx + 24, fy + 186);
  // A |——| Z
  ctx.strokeStyle = C.terra; ctx.fillStyle = C.terra; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(fx + 48, fy + 226); ctx.lineTo(fx + fw - 48, fy + 226);
  ctx.moveTo(fx + 48, fy + 216); ctx.lineTo(fx + 48, fy + 236); ctx.moveTo(fx + fw - 48, fy + 216); ctx.lineTo(fx + fw - 48, fy + 236); ctx.stroke();
  font(ctx, 18, 700, F.texte); ctx.fillText("A", fx + 24, fy + 233); ctx.fillText("Z", fx + fw - 34, fy + 233);
  ctx.fillStyle = C.encre; font(ctx, 24, 700, F.texte);
  ctx.fillText("Concevoir sa cuisine comme un cuisiniste", fx + 24, fy + 280);
  if (assets.elevation) ctx.drawImage(assets.elevation, fx + 30, fy + 310, fw - 60, (fw - 60) * 620 / 1400);
  ctx.fillStyle = C.gris; font(ctx, 13, 600, F.mono);
  ctx.fillText("35 chapitres · 4 projets complets · 21 fiches", fx + 24, fy + fh - 22);
  ctx.restore();
}

// ------------------------------------------------------------------ scènes
export function hookScene(ctx, lt, s, video, assets) {
  // pastille « TUTO n/5 »
  pop(ctx, seg(lt, 0.0, 0.3), CX, 330, () => {
    ctx.rotate(-0.05);
    pill(ctx, 0, 0, s.sticker, { size: 36, bg: C.encre, fam: F.mono });
  });
  let y = s.y ?? 470;
  for (const line of s.lines) {
    // léger zoom continu pour garder l'énergie
    const z = 1 + 0.02 * Math.sin(lt * 2.2);
    ctx.save();
    ctx.translate(CX, y);
    ctx.scale(z, z);
    const h = rich(ctx, line.text, 0, 0, { size: line.size ?? 104, maxW: 880, t: lt, start: line.at, stagger: 0.09, lh: (line.size ?? 104) * 1.08 });
    ctx.restore();
    y += h + 40;
  }
  if (s.art) {
    ctx.save();
    ctx.translate(CX, s.artY ?? 1180);
    s.art(ctx, lt, s.dur, assets);
    ctx.restore();
  }
  // flèche qui invite à rester
  if (s.downArrow !== false) {
    const k = seg(lt, s.dur - 1.1, s.dur - 0.7);
    const b = 14 * pulse(lt, 2.4);
    arrow(ctx, [[CX, 1330 + b], [CX, 1430 + b]], k, C.terra, 12);
  }
}

export function stepScene(ctx, lt, s, video, assets) {
  const bad = s.tone === "erreur";
  pop(ctx, seg(lt, 0.12, 0.42), CX, 320, () => pill(ctx, 0, 0, s.chip, { size: 34, bg: bad ? C.rouge : C.terra }));
  rich(ctx, s.title, CX, 372, { size: s.titleSize ?? 72, maxW: 860, t: lt, start: 0.28, stagger: 0.06 });
  ctx.save();
  ctx.translate(CX, s.artY ?? ART_Y);
  if (s.view !== false) planCard(ctx, s.view ?? "PLAN", seg(lt, 0.0, 0.25));
  s.art(ctx, lt, s.dur, assets, s);
  ctx.restore();
  const capY = s.capY ?? 1290;
  if (s.voiced) return; // la voix off et ses sous-titres remplacent la légende écrite
  if (s.caption2) {
    const sw = s.switchAt;
    const a1 = 1 - seg(lt, sw - 0.2, sw);
    if (a1 > 0) { ctx.save(); ctx.globalAlpha = a1; caption(ctx, s.caption, capY, lt, 0.9); ctx.restore(); }
    if (lt > sw) caption(ctx, s.caption2, capY, lt, sw + 0.1);
  } else caption(ctx, s.caption, capY, lt, 0.9);
}

function caption(ctx, text, y, lt, start) {
  rich(ctx, text, CX, y, { size: 46, weight: 700, fam: F.texte, maxW: 840, t: lt, start, stagger: 0.025, pop: false, lh: 56, color: C.encre, hl: C.canard });
}

export function promoScene(ctx, lt, s, video, assets) {
  rich(ctx, "Ce tuto ? C'est *1 page*\nsur les 216 de l'ebook.", CX, 300, { size: 66, maxW: 900, t: lt, start: 0.1, stagger: 0.06 });
  const k = easeOut(seg(lt, 0.35, 1.1));
  const bob = Math.sin(lt * 2.4) * 10;
  ctx.save();
  ctx.globalAlpha = clamp(k * 2);
  drawBook(ctx, lerp(CX + 600, CX, k), 880 + bob, 0.86 * lerp(0.7, 1, k), assets, lerp(0.35, -0.04, k) + Math.sin(lt * 1.7) * 0.012);
  ctx.restore();
  // chapitre d'origine
  pop(ctx, seg(lt, 1.0, 1.35), CX, 1260, () => pill(ctx, 0, 0, s.chapter, { size: 30, bg: C.terra, fam: F.mono }));
  const chips = s.voiced ? [] : ["35 chapitres", "4 projets complets", "21 fiches à remplir"];
  chips.forEach((c, i) => {
    const x = CX + (i - 1) * 290;
    pop(ctx, seg(lt, 1.5 + i * 0.22, 1.85 + i * 0.22), x, 1350, () => pill(ctx, 0, 0, c, { size: 30, bg: C.blanc, fg: C.encre, fam: F.texte, weight: 700, padX: 22 }));
  });
}

export function ctaScene(ctx, lt, s, video, assets) {
  // fin courte : l'ebook + « lien en bio », rien d'autre
  rich(ctx, s.headline ?? "L'*ebook* complet", CX, 330, { size: 84, maxW: 900, t: lt, start: 0.05, stagger: 0.06 });
  const kb = easeOut(seg(lt, 0.0, 0.5));
  ctx.save();
  ctx.globalAlpha = clamp(kb * 2);
  drawBook(ctx, CX, 790 + Math.sin(lt * 2.4) * 10, 0.74 * lerp(0.8, 1, kb), assets, lerp(0.12, -0.04, kb));
  ctx.restore();
  const k = seg(lt, 0.3, 0.65);
  const pz = 1 + 0.06 * pulse(lt, 1.6) * (lt > 0.7 ? 1 : 0);
  pop(ctx, k, CX, 1200, () => {
    ctx.scale(pz, pz);
    ctx.fillStyle = C.terra;
    rr(ctx, -310, -72, 620, 144, 72); ctx.fill();
    font(ctx, 72, 800, F.titre); ctx.fillStyle = C.blanc; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(BRAND.ctaButton, 0, 4);
  });
  // flèche vers la photo de profil (colonne de droite)
  const b = 10 * pulse(lt, 1.6);
  arrow(ctx, [[CX + 330, 1160], [CX + 410 + b, 1090], [CX + 440 + b, 1020 - b]], seg(lt, 0.6, 1.0), C.encre, 10);
}

// Sous-titres synchronisés mot à mot (mot prononcé en terracotta)
export function subtitles(ctx, t, video, dark = false) {
  const page = (video.subtitles ?? []).find((p) => t >= p.t0 && t < p.t1);
  if (!page) return;
  const size = 56, lh = 68, maxW = 860;
  font(ctx, size, 800, F.titre);
  const space = ctx.measureText(" ").width;
  const lines = [[]];
  let lw = 0;
  for (const w of page.words) {
    const ww = ctx.measureText(w.text).width;
    if (lines[lines.length - 1].length && lw + space + ww > maxW) { lines.push([]); lw = 0; }
    lines[lines.length - 1].push({ ...w, w: ww });
    lw += (lines[lines.length - 1].length > 1 ? space : 0) + ww;
  }
  const appear = easeOut(seg(t, page.t0, page.t0 + 0.12));
  ctx.save();
  ctx.globalAlpha = appear;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((line, li) => {
    const total = line.reduce((n, w, i) => n + w.w + (i ? space : 0), 0);
    let x = CX - total / 2;
    const y = page.y + li * lh + lh / 2 + (1 - appear) * 12;
    for (const w of line) {
      const active = t >= w.s - 0.03 && t < w.e + 0.05;
      const said = t >= w.s - 0.03;
      ctx.save();
      ctx.translate(x + w.w / 2, y);
      if (active) {
        ctx.fillStyle = C.terra;
        rr(ctx, -w.w / 2 - 6, -size * 0.6, w.w + 12, size * 1.18, 10); ctx.fill();
        ctx.fillStyle = C.blanc;
      } else {
        ctx.lineWidth = 10; ctx.lineJoin = "round"; ctx.strokeStyle = dark ? C.encre : C.blanc;
        ctx.strokeText(w.text, 0, 2);
        ctx.fillStyle = dark ? (said ? C.sable : "rgba(243,238,230,0.55)") : said ? C.encre : "rgba(30,37,40,0.55)";
      }
      ctx.fillText(w.text, 0, 2);
      ctx.restore();
      x += w.w + space;
    }
  });
  ctx.restore();
}

export const KINDS = { hook: hookScene, step: stepScene, promo: promoScene, cta: ctaScene, free: (ctx, lt, s, video, assets) => s.draw(ctx, lt, s, video, assets) };

export { check, cross, easeInOut };
