// Les 5 vidéos : textes et illustrations animées. Contenus tirés de l'ebook « Ma cuisine de A à Z »
// (chapitres 4, 7, 25, 31 et les erreurs de la conclusion). Coordonnées des illustrations centrées sur (0, 0),
// zone utile d'environ ±420 × ±300 px.
import { C, F, check, clamp, cross, dim, easeIn, easeInOut, easeOut, font, hatch, lerp, level, mm, pill, pointOn, polyline, pop, rr, screw, seg } from "./engine.js";

const txt = (ctx, s, x, y, size = 26, color = C.gris, fam = F.mono, weight = 600, align = "center") => {
  font(ctx, size, weight, fam); ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = "middle"; ctx.fillText(s, x, y);
};
const fade = (ctx, a, fn) => { if (a <= 0) return; ctx.save(); ctx.globalAlpha *= a; fn(); ctx.restore(); };

// =====================================================================================================
// VIDÉO 1 — Mesurer comme un pro (chapitre 4)
// =====================================================================================================
function wall3(ctx, lt, mode) {
  const L = -370, T = -270, B = 250;
  const rx = (y) => lerp(364, 386, (y - T) / (B - T)); // mur de droite légèrement de travers
  ctx.fillStyle = C.blanc; ctx.strokeStyle = C.encre; ctx.lineWidth = 6; ctx.lineJoin = "round";
  ctx.beginPath(); ctx.moveTo(L, T); ctx.lineTo(rx(T), T); ctx.lineTo(rx(B), B); ctx.lineTo(L, B); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = C.filet; ctx.fillRect(L - 30, B + 3, 816, 20);
  const rows = [{ y: 195, v: 3204, tag: "PRÈS DU SOL" }, { y: 5, v: 3200, tag: "MI-HAUTEUR" }, { y: -185, v: 3197, tag: "PRÈS DU PLAFOND" }];
  rows.forEach((r, i) => {
    const st = 0.9 + i * 0.75;
    const p = mode === "measure" ? seg(lt, st, st + 0.7) : 1;
    const pick = mode === "pick" ? seg(lt, 0.5, 0.9) : 0;
    const isMin = i === 2;
    const a = mode === "pick" && !isMin ? lerp(1, 0.28, pick) : 1;
    const col = mode === "pick" && isMin && pick > 0 ? C.vert : C.terra;
    const n = mode === "measure" ? lerp(3000, r.v, easeOut(seg(lt, st + 0.3, st + 0.9))) : r.v;
    fade(ctx, a, () => {
      if (p > 0) txt(ctx, r.tag, L + 24, r.y - 42, 24, C.gris, F.mono, 600, "left");
      dim(ctx, L + 10, r.y, rx(r.y) - 10, r.y, `${mm(n)} mm`, p, { color: col, size: 36 });
    });
    if (mode === "pick" && isMin) check(ctx, 200, r.y, 30, seg(lt, 0.8, 1.1));
  });
  if (mode === "pick") pop(ctx, seg(lt, 1.2, 1.5), 0, -235, () => pill(ctx, 0, 0, "ON RETIENT LA PLUS PETITE", { size: 28, bg: C.vert }));
}

const V1 = {
  id: 1, slug: "01-mesurer-comme-un-pro", title: "Mesurer sa cuisine comme un pro",
  scenes: [
    { kind: "hook", dur: 3.0, sticker: "TUTO 1/5 · MESURER", lines: [
      { text: "Ton meuble ne rentrera *pas*.", at: 0.05 },
      { text: "Sauf si tu mesures\n[comme un pro].", at: 1.15, size: 92 } ] },
    { kind: "step", dur: 5.0, chip: "ÉTAPE 1/4", title: "Mesure chaque mur en *3 points*",
      caption: "Un mur n'est jamais droit. Mesure près du sol, à mi-hauteur et près du plafond.",
      art: (ctx, lt) => wall3(ctx, lt, "measure"), sfx: [[1.5, "tick"], [2.25, "tick"], [3.0, "tick"]] },
    { kind: "step", dur: 4.4, chip: "ÉTAPE 2/4", title: "Garde la *plus petite* valeur",
      caption: "Trop long, le meuble ne rentre pas. Un peu court, un *fileur* rattrape l'écart.",
      art: (ctx, lt) => wall3(ctx, lt, "pick"), sfx: [[0.85, "ding"]] },
    { kind: "step", dur: 4.4, chip: "ÉTAPE 3/4", title: "Note tout en *millimètres*",
      caption: "« Environ 3,20 m » devient vite un meuble qui ne rentre pas.",
      art: (ctx, lt) => {
        pop(ctx, seg(lt, 0.45, 0.75), 0, -120, () => txt(ctx, "3,20 m", 0, 0, 150, C.gris));
        ctx.strokeStyle = C.rouge; ctx.lineWidth = 16; ctx.lineCap = "round";
        polyline(ctx, [[-270, -95], [270, -150]], seg(lt, 1.15, 1.4));
        pop(ctx, seg(lt, 1.75, 2.05), 0, 130, () => {
          ctx.rotate(-0.05);
          ctx.fillStyle = C.canard; rr(ctx, -345, -100, 690, 200, 26); ctx.fill();
          txt(ctx, "3 197 mm", 0, 6, 132, C.blanc);
        });
      }, sfx: [[1.15, "buzz"], [1.75, "stamp"]] },
    { kind: "step", dur: 4.8, chip: "ÉTAPE 4/4", title: "Compare les deux *diagonales*",
      caption: "Égales : la pièce est d'équerre. Sinon, un mur est de travers.",
      art: (ctx, lt) => {
        const P = [[-340, -230], [340, -248], [356, 215], [-340, 215]];
        ctx.fillStyle = C.blanc; ctx.beginPath(); P.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
        fade(ctx, seg(lt, 0.7, 1.0), () => ctx.fill());
        ctx.strokeStyle = C.encre; ctx.lineWidth = 8; ctx.lineJoin = "round";
        polyline(ctx, [...P, P[0]], seg(lt, 0.2, 1.0));
        const diag = (a, b, st, v) => {
          ctx.save(); ctx.strokeStyle = C.canard; ctx.lineWidth = 6; ctx.setLineDash([22, 14]);
          polyline(ctx, [a, b], seg(lt, st, st + 0.6)); ctx.restore();
          const n = lerp(3800, v, easeOut(seg(lt, st + 0.2, st + 0.8)));
          pop(ctx, seg(lt, st + 0.3, st + 0.6), lerp(a[0], b[0], 0.26), lerp(a[1], b[1], 0.26), () => pill(ctx, 0, 0, `${mm(n)} mm`, { size: 32, bg: C.canard }));
        };
        diag(P[0], P[2], 1.0, 4012);
        diag(P[3], P[1], 1.7, 4001);
        pop(ctx, seg(lt, 2.6, 2.95), 0, 285, () => pill(ctx, 0, 0, "11 mm d'écart = un mur de travers", { size: 32, bg: C.terra }));
      }, sfx: [[2.6, "pop"]] },
    { kind: "promo", dur: 3.8, chapter: "CHAPITRE 4 · PRENDRE LES MESURES" },
    { kind: "cta", dur: 3.8 },
  ],
};

// =====================================================================================================
// VIDÉO 2 — Le triangle d'activité (chapitre 7)
// =====================================================================================================
const POSTES = { froid: [-268, 236], eau: [-15, -168], chaud: [250, -168] };

function kitchenPlan(ctx, lt, o = {}) {
  const pr = o.reveal ?? 1;
  fade(ctx, clamp(pr * 2), () => {
    ctx.fillStyle = "#FBF8F2"; ctx.fillRect(-400, -300, 800, 600);
    ctx.fillStyle = C.filet; ctx.strokeStyle = C.encre; ctx.lineWidth = 3;
    ctx.fillRect(-400, -300, 800, 112); ctx.strokeRect(-400, -300, 800, 112);
    ctx.fillRect(-400, -188, 112, 488); ctx.strokeRect(-400, -188, 112, 488);
    ctx.strokeStyle = C.encre; ctx.lineWidth = 12; ctx.strokeRect(-400, -300, 800, 600);
  });
  const k = o.postes ?? [1, 1, 1];
  // réfrigérateur
  pop(ctx, k[0], -344, 236, () => {
    ctx.fillStyle = C.canardClair; ctx.strokeStyle = C.encre; ctx.lineWidth = 4;
    rr(ctx, -54, -62, 108, 124, 8); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = C.canard; ctx.lineWidth = 6; ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) { const a = (i * Math.PI) / 3; ctx.beginPath(); ctx.moveTo(-Math.cos(a) * 30, -Math.sin(a) * 30); ctx.lineTo(Math.cos(a) * 30, Math.sin(a) * 30); ctx.stroke(); }
  });
  // évier
  pop(ctx, k[1], -15, -244, () => {
    ctx.fillStyle = C.blanc; ctx.strokeStyle = C.encre; ctx.lineWidth = 4;
    rr(ctx, -78, -42, 156, 84, 14); ctx.fill(); ctx.stroke();
    rr(ctx, -64, -30, 82, 60, 10); ctx.stroke();
    ctx.fillStyle = C.encre; ctx.beginPath(); ctx.arc(46, -18, 8, 0, Math.PI * 2); ctx.fill();
  });
  // plaque
  pop(ctx, k[2], 250, -244, () => {
    ctx.fillStyle = C.encre; rr(ctx, -80, -46, 160, 92, 10); ctx.fill();
    ctx.strokeStyle = C.terra; ctx.lineWidth = 5;
    for (const [x, y, r] of [[-38, -16, 20], [38, -16, 16], [-38, 20, 15], [38, 20, 21]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); }
  });
  if (o.labels !== false) {
    pop(ctx, k[0], -180, 236, () => pill(ctx, 0, 0, "FROID", { size: 28, bg: C.canard }));
    pop(ctx, k[1], -15, -128, () => pill(ctx, 0, 0, "EAU", { size: 28, bg: C.encre }));
    pop(ctx, k[2], 250, -128, () => pill(ctx, 0, 0, "CHAUD", { size: 28, bg: C.terra }));
  }
}

const TRI = [POSTES.froid, POSTES.eau, POSTES.chaud, POSTES.froid];

const V2 = {
  id: 2, slug: "02-triangle-d-activite", title: "Le triangle d'activité",
  scenes: [
    { kind: "hook", dur: 3.0, sticker: "TUTO 2/5 · AMÉNAGER", lines: [
      { text: "Tu fais *10 allers-retours* pour cuire des pâtes ?", at: 0.05, size: 92 },
      { text: "Le secret des cuisinistes :\n[le triangle].", at: 1.3, size: 84 } ] },
    { kind: "step", dur: 4.6, chip: "ÉTAPE 1/4", title: "Repère tes 3 postes : *froid*, *eau*, *chaud*",
      caption: "Réfrigérateur, évier, plaque de cuisson. Tout part de là.",
      art: (ctx, lt) => kitchenPlan(ctx, lt, { reveal: seg(lt, 0.2, 0.7), postes: [seg(lt, 1.0, 1.35), seg(lt, 1.5, 1.85), seg(lt, 2.0, 2.35)] }),
      sfx: [[1.0, "pop"], [1.5, "pop"], [2.0, "pop"]] },
    { kind: "step", dur: 4.6, chip: "ÉTAPE 2/4", title: "Relie-les : un *triangle* court et équilibré",
      caption: "Des postes proches les uns des autres, ce sont des pas en moins à chaque repas.",
      art: (ctx, lt) => {
        kitchenPlan(ctx, lt);
        ctx.save(); ctx.strokeStyle = C.terra; ctx.lineWidth = 9; ctx.setLineDash([26, 16]); ctx.lineCap = "round";
        polyline(ctx, TRI, seg(lt, 0.5, 1.6)); ctx.restore();
        if (lt > 1.6) {
          const [x, y] = pointOn(TRI, (lt - 1.6) * 0.42);
          pop(ctx, seg(lt, 1.6, 1.9), x, y, () => {
            ctx.fillStyle = C.encre; ctx.strokeStyle = C.blanc; ctx.lineWidth = 6;
            ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          });
        }
      } },
    { kind: "step", dur: 4.6, chip: "ÉTAPE 3/4", title: "Garde un plan *continu* entre évier et plaque",
      caption: "80 à 120 cm d'un seul tenant : c'est là que tu prépares.",
      art: (ctx, lt) => {
        kitchenPlan(ctx, lt);
        const k = seg(lt, 0.5, 0.9);
        fade(ctx, k, () => { ctx.fillStyle = "rgba(46,110,126,0.45)"; ctx.fillRect(66, -296, 100, 104); });
        dim(ctx, 66, -60, 166, -60, "80 à 120 cm", seg(lt, 0.9, 1.6), { color: C.canard, size: 32 });
        pop(ctx, seg(lt, 1.6, 1.9), 116, 40, () => pill(ctx, 0, 0, "ZONE DE PRÉPARATION", { size: 26, bg: C.blanc, fg: C.canard }));
      }, sfx: [[0.9, "pop"]] },
    { kind: "step", dur: 5.0, chip: "ÉTAPE 4/4", title: "Passage : *90 cm* minimum, *120* à deux",
      caption: "En dessous, on se gêne et les portes ouvertes se percutent.",
      art: (ctx, lt) => {
        const side = (x0, cm, good, st) => {
          const g = cm * 2.0;
          const k = seg(lt, st, st + 0.5);
          fade(ctx, clamp(k * 2), () => {
            ctx.fillStyle = C.filet; ctx.strokeStyle = C.encre; ctx.lineWidth = 4;
            ctx.fillRect(x0 - 175, -g / 2 - 80, 350, 80); ctx.strokeRect(x0 - 175, -g / 2 - 80, 350, 80);
            ctx.fillRect(x0 - 175, g / 2, 350, 80); ctx.strokeRect(x0 - 175, g / 2, 350, 80);
            txt(ctx, good ? "IDÉAL" : "À ÉVITER", x0, -g / 2 - 112, 28, good ? C.vert : C.rouge);
          });
          const col = good ? C.vert : C.rouge;
          dim(ctx, x0 + 120, -g / 2 + 6, x0 + 120, g / 2 - 6, `${cm} cm`, seg(lt, st + 0.4, st + 1.0), { color: col, size: 30 });
          const jit = good ? 0 : 5 * Math.sin(lt * 30) * seg(lt, st + 0.9, st + 1.1);
          const off = good ? 70 : 28;
          for (const [dx, dy] of [[-70, -off], [-30 + jit, off]]) {
            pop(ctx, seg(lt, st + 0.6, st + 0.9), x0 + dx, dy, () => {
              ctx.fillStyle = C.encre; ctx.strokeStyle = C.blanc; ctx.lineWidth = 5;
              ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            });
          }
          (good ? check : cross)(ctx, x0, g / 2 + 140, 34, seg(lt, st + 1.1, st + 1.4));
        };
        side(-215, 70, false, 0.3);
        side(215, 120, true, 1.5);
      }, sfx: [[1.4, "buzz"], [2.6, "ding"]] },
    { kind: "promo", dur: 3.8, chapter: "CHAPITRE 7 · L'ERGONOMIE DE LA CUISINE" },
    { kind: "cta", dur: 3.8 },
  ],
};

// =====================================================================================================
// VIDÉO 3 — La bonne hauteur de plan de travail (chapitres 7 et 25)
// =====================================================================================================
function person(ctx, x, floor, h, color = C.encre) {
  const r = h * 0.072;
  ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath(); ctx.arc(x, floor - h + r, r, 0, Math.PI * 2); ctx.fill();
  rr(ctx, x - h * 0.1, floor - h * 0.82, h * 0.2, h * 0.36, h * 0.06); ctx.fill();
  ctx.lineWidth = h * 0.075;
  ctx.beginPath(); ctx.moveTo(x - h * 0.04, floor - h * 0.5); ctx.lineTo(x - h * 0.04, floor - h * 0.04);
  ctx.moveTo(x + h * 0.04, floor - h * 0.5); ctx.lineTo(x + h * 0.05, floor - h * 0.04); ctx.stroke();
  ctx.lineWidth = h * 0.055;
  const ey = floor - h * 0.62;
  ctx.beginPath(); ctx.moveTo(x + h * 0.02, floor - h * 0.78); ctx.lineTo(x + h * 0.03, ey); ctx.lineTo(x + h * 0.3, ey + h * 0.01); ctx.stroke();
  return ey;
}

function counter(ctx, x1, x2, top, floor, o = {}) {
  ctx.fillStyle = C.blanc; ctx.strokeStyle = C.encre; ctx.lineWidth = 4;
  ctx.fillRect(x1, top + 14, x2 - x1, floor - top - 14 - 22); ctx.strokeRect(x1, top + 14, x2 - x1, floor - top - 14 - 22);
  ctx.fillStyle = C.encre; ctx.fillRect(x1 + 8, floor - 22, x2 - x1 - 16, 22);
  ctx.fillStyle = C.bois; ctx.fillRect(x1 - 10, top, x2 - x1 + 20, 16); ctx.strokeRect(x1 - 10, top, x2 - x1 + 20, 16);
  if (o.drawers !== false) {
    ctx.lineWidth = 3;
    const n = Math.max(1, Math.round((x2 - x1) / 200));
    for (let i = 1; i < n; i++) { const x = x1 + (i * (x2 - x1)) / n; ctx.beginPath(); ctx.moveTo(x, top + 14); ctx.lineTo(x, floor - 22); ctx.stroke(); }
  }
}

function slopeCabinets(ctx, k, o = {}) {
  // meubles bas posés sur un sol en pente ; k = 0 (posés tels quels) → 1 (réglés de niveau)
  const slope = o.slope ?? 0.075, x1 = o.x1 ?? -330, x2 = o.x2 ?? 330, hgt = o.h ?? 230, leg = 22;
  const fy = (x) => 255 + (x + 400) * slope;
  ctx.strokeStyle = C.encre; ctx.lineWidth = 7; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-410, fy(-410)); ctx.lineTo(410, fy(410)); ctx.stroke();
  ctx.fillStyle = C.filet; ctx.beginPath(); ctx.moveTo(-410, fy(-410)); ctx.lineTo(410, fy(410)); ctx.lineTo(410, 330); ctx.lineTo(-410, 330); ctx.closePath(); ctx.fill();
  const levelBottom = fy(x1) - leg;
  const ang = lerp(Math.atan(slope), 0, k);
  const cy = lerp(fy(0) - leg, levelBottom, k);
  const world = (lx, ly) => [lx * Math.cos(ang) - ly * Math.sin(ang), cy + lx * Math.sin(ang) + ly * Math.cos(ang)];
  // pieds
  ctx.strokeStyle = C.gris; ctx.lineWidth = 12; ctx.lineCap = "butt";
  for (const lx of [x1 + 30, 0, x2 - 30]) {
    const [wx, wy] = world(lx, 0);
    ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx, fy(wx)); ctx.stroke();
  }
  ctx.save();
  ctx.translate(0, cy); ctx.rotate(ang);
  counter(ctx, x1, x2, -hgt, 22, { drawers: true });
  if (o.ball !== undefined) {
    ctx.fillStyle = C.terra; ctx.beginPath(); ctx.arc(o.ball, -hgt - 26, 24, 0, Math.PI * 2); ctx.fill();
  }
  if (o.level) level(ctx, o.levelX ?? 0, -hgt - 24, 260, lerp(1, 0, k));
  ctx.restore();
  return { fy, levelBottom };
}

const V3 = {
  id: 3, slug: "03-hauteur-plan-de-travail", title: "La bonne hauteur de plan de travail",
  scenes: [
    { kind: "hook", dur: 3.0, sticker: "TUTO 3/5 · ERGONOMIE", lines: [
      { text: "*Mal au dos* en cuisinant ?", at: 0.05 },
      { text: "Ce n'est pas toi.\nC'est [ton plan de travail].", at: 1.15, size: 84 } ] },
    { kind: "step", dur: 4.8, chip: "ÉTAPE 1/4", title: "Le repère : *10 à 15 cm* sous tes coudes",
      caption: "Debout devant le plan, bras pliés : regarde où tombent tes coudes.",
      art: (ctx, lt) => {
        const floor = 300;
        fade(ctx, seg(lt, 0.2, 0.5), () => {
          ctx.fillStyle = C.filet; ctx.fillRect(-420, floor, 840, 18);
          counter(ctx, -110, 330, 6, floor);
          person(ctx, -240, floor, 544);
        });
        const ey = floor - 544 * 0.62;
        ctx.save(); ctx.strokeStyle = C.terra; ctx.lineWidth = 4; ctx.setLineDash([14, 10]);
        polyline(ctx, [[-200, ey], [380, ey]], seg(lt, 0.8, 1.3)); ctx.restore();
        dim(ctx, 250, ey + 4, 250, 2, null, seg(lt, 1.3, 1.9), { color: C.terra, tick: 14 });
        pop(ctx, seg(lt, 1.7, 2.0), 250, ey - 60, () => pill(ctx, 0, 0, "10 à 15 cm", { size: 32, bg: C.terra }));
        pop(ctx, seg(lt, 1.0, 1.3), -60, ey - 46, () => pill(ctx, 0, 0, "COUDE", { size: 24, bg: C.encre }));
      }, sfx: [[1.7, "pop"]] },
    { kind: "step", dur: 4.6, chip: "ÉTAPE 2/4", title: "Soit entre *85 et 95 cm* selon ta taille",
      caption: "La hauteur « standard » ne convient pas à tout le monde. Adapte-la à *toi*.",
      art: (ctx, lt) => {
        const floor = 300, px = 3.2;
        const k = easeInOut(clamp(0.5 - 0.5 * Math.cos(seg(lt, 0.4, 4.4) * Math.PI * 2)));
        const hcm = lerp(85, 95, k), pcm = lerp(155, 190, k);
        const top = floor - hcm * px;
        ctx.fillStyle = C.filet; ctx.fillRect(-420, floor, 840, 18);
        person(ctx, -250, floor, pcm * px);
        counter(ctx, -120, 300, top, floor);
        dim(ctx, 360, top, 360, floor, null, 1, { color: C.terra, tick: 14 });
        pill(ctx, 360, (top + floor) / 2, `${Math.round(hcm)} cm`, { size: 40, bg: C.terra });
      } },
    { kind: "step", dur: 4.6, chip: "ÉTAPE 3/4", title: "Meubles hauts : *50 cm* au-dessus, au moins",
      caption: "Davantage pour une personne grande, pour travailler sans se cogner.",
      art: (ctx, lt) => {
        const floor = 300, px = 2.6, top = floor - 90 * px, wb = floor - 145 * px;
        fade(ctx, seg(lt, 0.2, 0.5), () => {
          ctx.fillStyle = C.filet; ctx.fillRect(-420, floor, 840, 18);
          counter(ctx, -360, 360, top, floor);
          ctx.fillStyle = C.encre; rr(ctx, -80, top - 8, 160, 10, 4); ctx.fill();
        });
        const k = easeOut(seg(lt, 0.6, 1.2));
        fade(ctx, k, () => {
          ctx.save(); ctx.translate(0, (1 - k) * -60);
          ctx.fillStyle = C.blanc; ctx.strokeStyle = C.encre; ctx.lineWidth = 4;
          for (const x of [-360, -120, 120]) { ctx.fillRect(x, wb - 160, 240, 160); ctx.strokeRect(x, wb - 160, 240, 160); ctx.fillStyle = C.encre; ctx.fillRect(x + 100, wb - 26, 40, 8); ctx.fillStyle = C.blanc; }
          ctx.restore();
        });
        dim(ctx, 250, wb + 4, 250, top - 4, null, seg(lt, 1.2, 1.8), { color: C.terra, tick: 14 });
        pop(ctx, seg(lt, 1.6, 1.9), 250, (wb + top) / 2, () => pill(ctx, 0, 0, "50 cm min.", { size: 34, bg: C.terra }));
      }, sfx: [[1.6, "pop"]] },
    { kind: "step", dur: 5.0, chip: "ÉTAPE 4/4", title: "Règle les *pieds* depuis le point haut du sol",
      caption: "Dessus des caissons = hauteur voulue moins l'épaisseur du plan.",
      art: (ctx, lt) => {
        const k = easeInOut(seg(lt, 1.2, 2.8));
        const { fy } = slopeCabinets(ctx, k, { level: true, x1: -300, x2: 300 });
        pop(ctx, seg(lt, 0.5, 0.8), -330, fy(-330) + 40, () => pill(ctx, 0, 0, "POINT HAUT", { size: 24, bg: C.canard }));
        check(ctx, 0, -200, 32, seg(lt, 2.9, 3.2));
      }, sfx: [[2.9, "ding"]] },
    { kind: "promo", dur: 3.8, chapter: "CHAPITRES 7 ET 25 · ERGONOMIE ET POSE" },
    { kind: "cta", dur: 3.8 },
  ],
};

// =====================================================================================================
// VIDÉO 4 — Régler une porte de cuisine (chapitre 31)
// =====================================================================================================
function door(ctx, x, y, w, h, rot = 0, o = {}) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.fillStyle = o.fill ?? C.blanc; ctx.strokeStyle = C.encre; ctx.lineWidth = 5;
  rr(ctx, -w / 2, -h / 2, w, h, 6); ctx.fill(); ctx.stroke();
  ctx.fillStyle = C.encre;
  const hx = o.handle === "left" ? -w / 2 + 28 : w / 2 - 36;
  rr(ctx, hx, -h / 2 + 40, 8, 90, 4); ctx.fill();
  ctx.restore();
}

const V4 = {
  id: 4, slug: "04-regler-une-porte", title: "Régler une porte de cuisine",
  scenes: [
    { kind: "hook", dur: 3.2, sticker: "TUTO 4/5 · RÉGLAGES", downArrow: false, artY: 1250, lines: [
      { text: "Porte de cuisine *de travers* ?", at: 0.05 },
      { text: "[3 vis.]\n30 secondes.", at: 1.2, size: 92 } ],
      art: (ctx, lt) => {
        const a = seg(lt, 0.3, 0.7);
        fade(ctx, a, () => {
          ctx.fillStyle = C.filet; ctx.fillRect(-260, -160, 520, 320);
          door(ctx, -126, 0, 232, 300, 0, { handle: "right" });
          door(ctx, 130, 18, 232, 300, 0.035 + 0.012 * Math.sin(lt * 7), { handle: "left" });
        });
        cross(ctx, 262, -150, 32, seg(lt, 0.9, 1.2));
      }, sfx: [[0.9, "buzz"]] },
    { kind: "step", dur: 4.8, chip: "LA CHARNIÈRE", title: "Une charnière a *3 vis* de réglage",
      caption: "Profondeur, hauteur, latéral. Et *l'ordre* compte.",
      art: (ctx, lt) => {
        fade(ctx, seg(lt, 0.2, 0.5), () => {
          ctx.fillStyle = C.blanc; ctx.strokeStyle = C.encre; ctx.lineWidth = 5;
          ctx.fillRect(-420, -200, 190, 400); ctx.strokeRect(-420, -200, 190, 400);
          txt(ctx, "PORTE", -325, 160, 24);
          ctx.fillStyle = "#C9CED0"; ctx.beginPath(); ctx.arc(-300, 0, 80, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = "#B8BEC0"; rr(ctx, -250, -46, 380, 92, 20); ctx.fill(); ctx.stroke();
          ctx.fillStyle = "#9AA2A5"; rr(ctx, 70, -90, 210, 180, 16); ctx.fill(); ctx.stroke();
          txt(ctx, "CAISSON", 175, 130, 24);
        });
        const S = [
          { x: 120, y: 0, n: "1", label: "PROFONDEUR", lx: 120, ly: -160, st: 1.0 },
          { x: 230, y: -45, n: "2", label: "HAUTEUR", lx: 250, ly: 200, st: 1.7 },
          { x: -110, y: 0, n: "3", label: "LATÉRAL", lx: -90, ly: 200, st: 2.4 },
        ];
        for (const s of S) {
          const k = seg(lt, s.st, s.st + 0.3);
          screw(ctx, s.x, s.y, 22, k * 6 + (lt > s.st ? (lt - s.st) * 0.5 : 0));
          pop(ctx, k, s.lx, s.ly, () => pill(ctx, 0, 0, `${s.n} · ${s.label}`, { size: 28, bg: C.terra }));
          if (k > 0) { ctx.save(); ctx.globalAlpha = k; ctx.strokeStyle = C.terra; ctx.lineWidth = 3; ctx.setLineDash([8, 8]); ctx.beginPath(); ctx.moveTo(s.x, s.y + (s.ly > 0 ? 24 : -24)); ctx.lineTo(s.lx, s.ly + (s.ly > 0 ? -24 : 24)); ctx.stroke(); ctx.restore(); }
        }
      }, sfx: [[1.0, "pop"], [1.7, "pop"], [2.4, "pop"]] },
    { kind: "step", dur: 4.4, chip: "1 · PROFONDEUR", title: "D'abord la *profondeur*",
      caption: "La porte vient se *plaquer* contre le caisson.",
      art: (ctx, lt) => {
        // vue de dessus : caisson + porte
        ctx.fillStyle = C.blanc; ctx.strokeStyle = C.encre; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(-300, 60); ctx.lineTo(-300, -220); ctx.lineTo(300, -220); ctx.lineTo(300, 60); ctx.stroke();
        txt(ctx, "CAISSON (VUE DE DESSUS)", 0, -80, 26);
        const k = easeInOut(seg(lt, 1.0, 2.3));
        const gap = lerp(46, 4, k), tilt = lerp(0.07, 0, k);
        ctx.save(); ctx.translate(-300, 64 + gap); ctx.rotate(tilt);
        ctx.fillStyle = C.canardClair; rr(ctx, 0, 0, 600, 26, 4); ctx.fill(); ctx.stroke(); ctx.restore();
        fade(ctx, 1 - seg(lt, 1.6, 2.0), () => pop(ctx, seg(lt, 0.3, 0.6), 380, 120, () => pill(ctx, 0, 0, "ÉCART", { size: 26, bg: C.rouge })));
        screw(ctx, 0, 230, 46, lt > 1 && lt < 2.3 ? lt * 5 : 0);
        txt(ctx, "VIS 1", 0, 300, 26, C.terra);
        check(ctx, 330, -150, 32, seg(lt, 2.4, 2.7));
      }, sfx: [[1.0, "screw"], [2.4, "ding"]] },
    { kind: "step", dur: 4.4, chip: "2 · HAUTEUR", title: "Puis la *hauteur*",
      caption: "Aligne le haut des portes voisines.",
      art: (ctx, lt) => {
        ctx.fillStyle = C.filet; ctx.fillRect(-300, -215, 600, 430);
        const k = easeInOut(seg(lt, 1.0, 2.3));
        door(ctx, -146, 0, 270, 380, 0, { handle: "right" });
        door(ctx, 150, lerp(30, 0, k), 270, 380, lerp(0.03, 0, easeInOut(seg(lt, 0.0, 1.0))) * 0, { handle: "left" });
        ctx.save(); ctx.strokeStyle = C.terra; ctx.lineWidth = 5; ctx.setLineDash([18, 12]);
        polyline(ctx, [[-330, -190], [330, -190]], seg(lt, 0.4, 0.9)); ctx.restore();
        screw(ctx, 150, 260, 34, lt > 1 && lt < 2.3 ? lt * 5 : 0);
        txt(ctx, "VIS 2", 230, 260, 26, C.terra, F.mono, 600, "left");
        check(ctx, 0, -270, 32, seg(lt, 2.4, 2.7));
      }, sfx: [[1.0, "screw"], [2.4, "ding"]] },
    { kind: "step", dur: 4.8, chip: "3 · LATÉRAL", title: "Enfin le *latéral*",
      caption: "Des jeux *réguliers* partout. Refais un réglage après quelques semaines.",
      art: (ctx, lt) => {
        ctx.fillStyle = C.filet; ctx.fillRect(-340, -215, 680, 430);
        const k = easeInOut(seg(lt, 1.0, 2.3));
        const w = 190, mx = lerp(-16, 0, k);
        door(ctx, -220, 0, w, 380, 0, { handle: "right" });
        door(ctx, mx, 0, w, 380, 0, { handle: "right" });
        door(ctx, 220, 0, w, 380, 0, { handle: "left" });
        for (const gx of [(-125 + mx - 95) / 2, (mx + 95 + 125) / 2]) {
          pop(ctx, seg(lt, 2.4, 2.7), gx, 250, () => txt(ctx, "=", 0, 0, 60, C.vert, F.titre, 800));
        }
        screw(ctx, -330, 280, 30, lt > 1 && lt < 2.3 ? lt * 5 : 0);
        txt(ctx, "VIS 3", -290, 280, 26, C.terra, F.mono, 600, "left");
        check(ctx, 0, -270, 32, seg(lt, 2.5, 2.8));
      }, sfx: [[1.0, "screw"], [2.5, "ding"]] },
    { kind: "promo", dur: 3.8, chapter: "CHAPITRE 31 · FAÇADES ET RÉGLAGES" },
    { kind: "cta", dur: 3.6 },
  ],
};

// =====================================================================================================
// VIDÉO 5 — 3 erreurs qui ruinent une cuisine neuve (conclusion, chapitres 10, 25, 7)
// =====================================================================================================
const SW = 3.1; // bascule erreur → solution

function phases(ctx, lt, drawA, drawB, sw = SW) {
  fade(ctx, 1 - seg(lt, sw - 0.15, sw + 0.05), () => drawA(lt));
  fade(ctx, seg(lt, sw, sw + 0.2), () => drawB(lt - sw));
}

function fileurArt(ctx, lt, dur, assets, sc) {
  const doorScene = (lt2, withFileur) => {
    hatch(ctx, -410, -270, 60, 575);
    hatch(ctx, -350, -270, 760, 50);
    const left = withFileur ? -270 : -350;
    if (withFileur) {
      ctx.fillStyle = C.terra; ctx.fillRect(-350, -220, 80, 220);
      ctx.strokeStyle = C.encre; ctx.lineWidth = 4; ctx.strokeRect(-350, -220, 80, 220);
    }
    ctx.fillStyle = C.blanc; ctx.strokeStyle = C.encre; ctx.lineWidth = 5;
    ctx.fillRect(left, -220, 320, 220); ctx.strokeRect(left, -220, 320, 220);
    txt(ctx, "MEUBLE", left + 160, -110, 26);
    const L = 300, T = 18;
    let th;
    if (!withFileur) {
      th = lerp(0, 1.4, easeOut(seg(lt2, 0.5, 1.2)));
      th += 0.05 * Math.sin(lt2 * 45) * seg(lt2, 1.2, 1.3) * (1 - seg(lt2, 1.3, 1.9));
    } else th = lerp(0, 1.68, easeOut(seg(lt2, 0.4, 1.4)));
    ctx.save(); ctx.translate(left + 4, 4); ctx.rotate(th);
    ctx.fillStyle = C.canardClair; ctx.fillRect(0, 0, L, T); ctx.strokeRect(0, 0, L, T);
    ctx.fillStyle = C.encre; ctx.fillRect(L - 70, T, 46, 18);
    ctx.restore();
    if (!withFileur) {
      const k = seg(lt2, 1.15, 1.35) * (1 - seg(lt2, 2.4, 2.8));
      pop(ctx, k, -345, 282, () => { ctx.fillStyle = "rgba(200,55,45,0.35)"; ctx.beginPath(); ctx.arc(0, 0, 50, 0, Math.PI * 2); ctx.fill(); });
      cross(ctx, 220, 160, 38, seg(lt2, 1.4, 1.7));
    } else {
      pop(ctx, seg(lt2, 0.2, 0.5), -190, 120, () => pill(ctx, 0, 0, "FILEUR", { size: 30, bg: C.terra }));
      check(ctx, 220, 160, 38, seg(lt2, 1.4, 1.7));
    }
  };
  phases(ctx, lt, (l) => doorScene(l, false), (l) => doorScene(l, true), sc?.switchAt);
}

function niveauArt(ctx, lt, dur, assets, sc) {
  phases(ctx, lt,
    (l) => {
      const bx = lerp(-260, 290, easeIn(seg(l, 0.6, 2.2)));
      slopeCabinets(ctx, 0, { ball: bx, x1: -360, x2: 360, slope: 0.07 });
      cross(ctx, 0, -250, 36, seg(l, 1.6, 1.9));
    },
    (l) => {
      const k = easeInOut(seg(l, 0.2, 1.3));
      const { levelBottom } = slopeCabinets(ctx, k, { ball: 0, x1: -360, x2: 360, slope: 0.07 });
      ctx.save(); ctx.strokeStyle = C.canard; ctx.lineWidth = 4; ctx.setLineDash([16, 10]);
      polyline(ctx, [[-410, levelBottom - 230 - 14], [410, levelBottom - 230 - 14]], seg(l, 0.1, 0.6)); ctx.restore();
      pop(ctx, seg(l, 0.3, 0.6), -230, -265, () => pill(ctx, 0, 0, "LIGNE DE NIVEAU", { size: 24, bg: C.canard }));
      check(ctx, 250, -265, 36, seg(l, 1.4, 1.7));
    }, sc?.switchAt);
}

function laveVaisselleArt(ctx, lt, dur, assets, sc) {
  const run = (l, lvx, good) => {
    hatch(ctx, -410, -270, 820, 50);
    ctx.fillStyle = C.filet; ctx.strokeStyle = C.encre; ctx.lineWidth = 4;
    ctx.fillRect(-410, -220, 820, 160); ctx.strokeRect(-410, -220, 820, 160);
    // évier
    ctx.fillStyle = C.blanc; rr(ctx, -340, -200, 150, 110, 14); ctx.fill(); ctx.stroke();
    txt(ctx, "ÉVIER", -265, -20, 26, C.encre);
    // lave-vaisselle
    ctx.fillStyle = C.canardClair; ctx.fillRect(lvx - 75, -218, 150, 156); ctx.strokeRect(lvx - 75, -218, 150, 156);
    txt(ctx, "LV", lvx, -140, 40, C.canard, F.titre, 800);
    // tuyau
    ctx.save(); ctx.strokeStyle = good ? C.vert : C.rouge; ctx.lineWidth = 8; ctx.setLineDash([18, 12]); ctx.lineCap = "round";
    const pts = [[lvx - 40, -218], [lvx - 40, -236], [-265, -236], [-265, -200]];
    polyline(ctx, pts, seg(l, 0.3, 1.0)); ctx.restore();
    if (!good) {
      pop(ctx, seg(l, 0.9, 1.2), 30, 40, () => pill(ctx, 0, 0, "TUYAUX TROP COURTS", { size: 28, bg: C.rouge }));
      cross(ctx, 30, 160, 38, seg(l, 1.3, 1.6));
    } else {
      pop(ctx, seg(l, 0.9, 1.2), 30, 40, () => pill(ctx, 0, 0, "JUSTE À CÔTÉ", { size: 28, bg: C.vert }));
      check(ctx, 30, 160, 38, seg(l, 1.3, 1.6));
    }
  };
  phases(ctx, lt, (l) => run(l, 300, false), (l) => run(l, lerp(300, -110, easeInOut(seg(l, 0.0, 0.8))), true), sc?.switchAt);
}

const V5 = {
  id: 5, slug: "05-trois-erreurs", title: "3 erreurs qui ruinent une cuisine neuve",
  scenes: [
    { kind: "hook", dur: 3.0, sticker: "TUTO 5/5 · ERREURS", lines: [
      { text: "3 erreurs qui *ruinent* une cuisine neuve", at: 0.05, size: 98 },
      { text: "Vérifie la [n°3]\navant de commander.", at: 1.4, size: 80 } ] },
    { kind: "step", tone: "erreur", dur: 6.0, chip: "ERREUR 1/3", title: "Oublier le *fileur*",
      caption: "Sans lui, la porte bute contre le mur et ne s'ouvre pas en grand.",
      caption2: "La solution : un fileur contre chaque mur et dans chaque angle.", switchAt: SW,
      art: fileurArt, sfx: [[1.4, "buzz"], [SW, "whoosh"], [SW + 1.4, "ding"]] },
    { kind: "step", tone: "erreur", dur: 6.0, chip: "ERREUR 2/3", title: "Poser les meubles *sans niveau*",
      caption: "Un sol n'est jamais plat : le plan penche, les portes se décalent.",
      caption2: "Trace une ligne de niveau et règle chaque pied.", switchAt: SW,
      art: niveauArt, sfx: [[1.6, "buzz"], [SW, "whoosh"], [SW + 1.4, "ding"]] },
    { kind: "step", tone: "erreur", dur: 6.0, chip: "ERREUR 3/3", title: "Lave-vaisselle *loin* de l'évier",
      caption: "Ses tuyaux sont courts : la notice limite leur longueur.",
      caption2: "Place-le juste à côté de l'évier, côté rangement de la vaisselle.", switchAt: SW,
      art: laveVaisselleArt, sfx: [[1.3, "buzz"], [SW, "whoosh"], [SW + 1.3, "ding"]] },
    { kind: "promo", dur: 3.8, chapter: "LES 9 ERREURS À ÉVITER · CONCLUSION" },
    { kind: "cta", dur: 3.8 },
  ],
};

export const VIDEOS = [V1, V2, V3, V4, V5];

// Calcule les instants de début et la durée totale
for (const v of VIDEOS) {
  let t = 0;
  for (const s of v.scenes) { s.start = t; s.end = t + s.dur; t += s.dur; }
  v.duration = t;
}

