// Les 5 vidéos : textes et illustrations animées. Contenus tirés de l'ebook « Ma cuisine de A à Z »
// (chapitres 4, 7, 25, 31 et les erreurs de la conclusion). Coordonnées des illustrations centrées sur (0, 0),
// zone utile d'environ ±420 × ±300 px.
import { C, F, at, rich, swing, arrow, planCard, back, check, clamp, cross, dim, easeIn, easeInOut, easeOut, font, hatch, lerp, level, mm, pill, pointOn, polyline, pop, rr, screw, seg } from "./engine.js";
import { CX, drawBook } from "./scenes.js";
import { BRAND } from "./config.js";

const txt = (ctx, s, x, y, size = 26, color = C.gris, fam = F.mono, weight = 600, align = "center") => {
  font(ctx, size, weight, fam); ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = "middle"; ctx.fillText(s, x, y);
};
const fade = (ctx, a, fn) => { if (a <= 0) return; ctx.save(); ctx.globalAlpha *= a; fn(); ctx.restore(); };

// =====================================================================================================
// VIDÉO 1 — Mesurer comme un pro (chapitre 4)
// =====================================================================================================
function wall3(ctx, lt, mode, sc) {
  const L = -370, T = -270, B = 250;
  const rx = (y) => lerp(364, 386, (y - T) / (B - T)); // mur de droite légèrement de travers
  ctx.fillStyle = C.meuble; ctx.strokeStyle = C.encre; ctx.lineWidth = 4; ctx.lineJoin = "round";
  ctx.beginPath(); ctx.moveTo(L, T); ctx.lineTo(rx(T), T); ctx.lineTo(rx(B), B); ctx.lineTo(L, B); ctx.closePath(); ctx.fill(); ctx.stroke();
  hatch(ctx, L - 30, B + 3, 816, 26);
  const rows = [{ y: 195, v: 3204, tag: "PRÈS DU SOL", w: "sol" }, { y: 5, v: 3200, tag: "MI-HAUTEUR", w: "mi-hauteur" }, { y: -185, v: 3197, tag: "PRÈS DU PLAFOND", w: "plafond*" }];
  const tPick = at(sc, "petite", 0.5);
  rows.forEach((r, i) => {
    const st = at(sc, r.w, 0.9 + i * 0.75) - 0.25;
    const p = mode === "measure" ? seg(lt, st, st + 0.6) : 1;
    const pick = mode === "pick" ? seg(lt, tPick, tPick + 0.4) : 0;
    const isMin = i === 2;
    const a = mode === "pick" && !isMin ? lerp(1, 0.28, pick) : 1;
    const col = mode === "pick" && isMin && pick > 0 ? C.vert : C.terra;
    const n = mode === "measure" ? lerp(3000, r.v, easeOut(seg(lt, st + 0.3, st + 0.9))) : r.v;
    fade(ctx, a, () => {
      if (p > 0) txt(ctx, r.tag, L + 24, r.y - 42, 24, C.gris, F.mono, 600, "left");
      dim(ctx, L + 10, r.y, rx(r.y) - 10, r.y, `${mm(n)} mm`, p, { color: col, size: 36 });
    });
    if (mode === "pick" && isMin) check(ctx, 200, r.y, 30, seg(lt, tPick + 0.3, tPick + 0.6));
  });
  if (mode === "measure") {
    // « un mur n'est jamais droit » : fil à plomb contre le mur de droite
    const tj = at(sc, "jamais", 3.4);
    const k = seg(lt, tj - 0.2, tj + 0.4);
    if (k > 0) {
      ctx.save(); ctx.strokeStyle = C.rouge; ctx.lineWidth = 4; ctx.setLineDash([14, 10]);
      polyline(ctx, [[rx(T) - 4, T + 6], [rx(T) - 4, B - 30]], k); ctx.restore();
      fade(ctx, k, () => { ctx.fillStyle = C.rouge; ctx.beginPath(); ctx.moveTo(rx(T) - 16, B - 46); ctx.lineTo(rx(T) + 8, B - 46); ctx.lineTo(rx(T) - 4, B - 20); ctx.closePath(); ctx.fill(); });
      pop(ctx, seg(lt, tj + 0.2, tj + 0.5), 180, 105, () => pill(ctx, 0, 0, "PAS D'APLOMB", { size: 28, bg: C.rouge }));
    }
  }
  if (mode === "pick") pop(ctx, seg(lt, tPick + 0.6, tPick + 0.9), 0, 100, () => pill(ctx, 0, 0, "ON RETIENT LA PLUS PETITE", { size: 28, bg: C.vert }));
}

const baseRow = (ctx, x1, x2, top, floor, o = {}) => counter(ctx, x1, x2, top, floor, { n: 3, ...o });

// niche entre deux murs : meubles trop longs (bloqués), puis un peu courts + fileur
function nicheArt(ctx, lt, sc) {
  const top = -40, floor = 230, WL = -370, WR = 370;
  hatch(ctx, -420, -300, 50, 550); hatch(ctx, WR, -300, 50, 550);
  ctx.strokeStyle = C.encre; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-420, floor); ctx.lineTo(420, floor); ctx.stroke();
  const tTrop = at(sc, "trop", 1.2), tCourt = at(sc, "court*", 2.6), tFil = at(sc, "fileur", 3.2), tEc = at(sc, "lecart*", 3.8);
  if (lt < tCourt) {
    // trop long : la rangée descend et bute sur les murs
    const drop = easeOut(seg(lt, tTrop, tTrop + 0.5));
    const y = lerp(-260, 0, drop) - (drop >= 1 ? 0 : 0);
    const stuck = Math.min(y, -60); // bloquée au-dessus : elle ne passe pas entre les murs
    const shake = 6 * Math.sin(lt * 50) * seg(lt, tTrop + 0.45, tTrop + 0.55) * (1 - seg(lt, tTrop + 0.9, tTrop + 1.2));
    ctx.save(); ctx.translate(shake, stuck);
    baseRow(ctx, WL - 22, WR + 22, top, floor);
    ctx.restore();
    const k = seg(lt, tTrop + 0.45, tTrop + 0.7);
    fade(ctx, k, () => {
      ctx.fillStyle = "rgba(200,55,45,0.45)";
      ctx.fillRect(WL - 22, top - 60, 22, floor - top); ctx.fillRect(WR, top - 60, 22, floor - top);
    });
    pop(ctx, k, 0, -230, () => pill(ctx, 0, 0, "TROP LONG : ÇA BLOQUE", { size: 30, bg: C.rouge }));
    cross(ctx, 0, 300, 34, seg(lt, tTrop + 0.6, tTrop + 0.9));
  } else {
    const l = lt - tCourt;
    const gx = 286; // fin des meubles : il reste un écart contre le mur
    fade(ctx, seg(l, 0, 0.25), () => baseRow(ctx, WL, gx, top, floor));
    dim(ctx, gx + 4, -110, WR - 4, -110, null, seg(l, 0.25, 0.6), { color: C.terra, tick: 12 });
    pop(ctx, seg(l, 0.4, 0.7), WR - 30, -270, () => pill(ctx, 0, 0, "ÉCART", { size: 26, bg: C.terra }));
    // le fileur descend dans l'écart
    const kf = easeOut(seg(lt, tFil - 0.1, tFil + 0.45));
    if (kf > 0) {
      const fy = lerp(-330, 0, kf);
      ctx.save(); ctx.translate(0, fy);
      ctx.fillStyle = C.terraClair; ctx.strokeStyle = C.terra; ctx.lineWidth = 3;
      ctx.fillRect(gx + 3, top + 16, WR - gx - 6, floor - top - 36); ctx.strokeRect(gx + 3, top + 16, WR - gx - 6, floor - top - 36);
      ctx.restore();
      ctx.fillStyle = C.bois; ctx.strokeStyle = C.encre; ctx.lineWidth = 4;
      fade(ctx, seg(lt, tFil + 0.4, tFil + 0.6), () => { ctx.fillRect(gx, top, WR - gx, 18); ctx.strokeRect(gx, top, WR - gx, 18); });
    }
    // à quoi ressemble un fileur : une bande de façade, recoupée à la largeur de l'écart
    const kd = seg(lt, tFil + 0.3, tFil + 0.7);
    pop(ctx, kd, -200, -190, () => {
      // le fileur, seul, en perspective : une bande de façade verticale, recoupée à la largeur de l'écart
      ctx.strokeStyle = C.encre; ctx.lineWidth = 3;
      ctx.fillStyle = C.filet; ctx.beginPath(); ctx.moveTo(26, -95); ctx.lineTo(44, -110); ctx.lineTo(44, 80); ctx.lineTo(26, 95); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = C.blanc; ctx.beginPath(); ctx.moveTo(-26, -95); ctx.lineTo(-8, -110); ctx.lineTo(44, -110); ctx.lineTo(26, -95); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = C.terraClair; ctx.fillRect(-26, -95, 52, 190); ctx.strokeRect(-26, -95, 52, 190);
      ctx.save(); ctx.strokeStyle = C.terra; ctx.setLineDash([8, 6]); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(10, -125); ctx.lineTo(10, 110); ctx.stroke(); ctx.restore();
      txt(ctx, "✂", 10, -135, 30, C.terra, F.texte, 700);
      pill(ctx, 160, -30, "LE FILEUR", { size: 28, bg: C.terra });
      txt(ctx, "recoupé à la cote", 160, 20, 22, C.gris, F.mono, 600);
    });
    if (kd > 0) arrow(ctx, [[-40, -150], [150, -170], [gx + 40, -70]], kd, C.terra, 4);
    check(ctx, 0, 310, 34, seg(lt, tEc, tEc + 0.3));
  }
}

function tapeArt(ctx, lt, sc) {
  const tMm = at(sc, "millimetres*", 1.0), tEnv = at(sc, "environ", 1.8), tBad = at(sc, "meilleur", 2.6), tRat = at(sc, "commande*", 3.2);
  // mètre ruban : le ruban sort, graduations en millimètres
  const k = easeOut(seg(lt, 0.2, tMm + 0.2));
  const x0 = -300, len = lerp(0, 640, k);
  ctx.fillStyle = "#F2D06B"; ctx.strokeStyle = C.encre; ctx.lineWidth = 3;
  ctx.fillRect(x0, -215, len, 46); ctx.strokeRect(x0, -215, len, 46);
  ctx.beginPath();
  for (let i = 0; i * 8 < len; i++) { const x = x0 + i * 8, h = i % 10 === 0 ? 22 : i % 5 === 0 ? 15 : 8; ctx.moveTo(x, -215); ctx.lineTo(x, -215 + h); }
  ctx.stroke();
  ctx.fillStyle = C.encre; ctx.fillRect(x0 + len - 6, -225, 12, 66);
  ctx.fillStyle = C.terra; rr(ctx, x0 - 130, -260, 140, 140, 26); ctx.fill(); ctx.stroke();
  ctx.fillStyle = C.blanc; ctx.beginPath(); ctx.arc(x0 - 60, -190, 34, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  pop(ctx, seg(lt, tMm, tMm + 0.3), 60, -60, () => {
    ctx.rotate(-0.04);
    ctx.fillStyle = C.canard; rr(ctx, -300, -70, 600, 140, 24); ctx.fill();
    txt(ctx, "3 197 mm", 0, 6, 104, C.blanc);
  });
  check(ctx, 360, -60, 30, seg(lt, tMm + 0.3, tMm + 0.6));
  pop(ctx, seg(lt, tEnv - 0.1, tEnv + 0.2), 0, 170, () => txt(ctx, "≈ 3,20 m", 0, 0, 120, C.gris));
  ctx.strokeStyle = C.rouge; ctx.lineWidth = 14; ctx.lineCap = "round";
  polyline(ctx, [[-260, 195], [260, 140]], seg(lt, tBad, tBad + 0.25));
  cross(ctx, 330, 170, 32, seg(lt, tRat, tRat + 0.3));
}

function diagArt(ctx, lt, sc) {
  const tD = at(sc, "diagonales*", 0.9), tEg = at(sc, "egales*", 2.0), tSi = at(sc, "sinon*", 3.0);
  const sk = easeInOut(seg(lt, tSi, tSi + 0.6)); // la pièce se déforme : un mur de travers
  const P = [[-340, -230], [340, lerp(-230, -262, sk)], [lerp(340, 372, sk), 215], [-340, 215]];
  ctx.fillStyle = C.meuble; ctx.beginPath(); P.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
  fade(ctx, seg(lt, 0.5, 0.8), () => ctx.fill());
  ctx.strokeStyle = C.encre; ctx.lineWidth = 14; ctx.lineJoin = "round";
  polyline(ctx, [...P, P[0]], seg(lt, 0.1, 0.8));
  if (sk > 0) { ctx.save(); ctx.strokeStyle = C.rouge; ctx.lineWidth = 10; ctx.globalAlpha = sk; ctx.beginPath(); ctx.moveTo(...P[1]); ctx.lineTo(...P[2]); ctx.stroke(); ctx.restore(); }
  const diag = (a, b, st, v0, v1) => {
    ctx.save(); ctx.strokeStyle = C.canard; ctx.lineWidth = 6; ctx.setLineDash([22, 14]);
    polyline(ctx, [a, b], seg(lt, st, st + 0.5)); ctx.restore();
    const n = lerp(lerp(3800, v0, easeOut(seg(lt, st + 0.2, st + 0.7))), v1, sk);
    pop(ctx, seg(lt, st + 0.3, st + 0.6), lerp(a[0], b[0], 0.26), lerp(a[1], b[1], 0.26), () => pill(ctx, 0, 0, `${mm(n)} mm`, { size: 32, bg: sk > 0.5 ? C.rouge : C.canard }));
  };
  diag(P[0], P[2], tD - 0.1, 4006, 4017);
  diag(P[3], P[1], tD + 0.4, 4006, 4006);
  fade(ctx, 1 - sk, () => {
    pop(ctx, seg(lt, tEg, tEg + 0.3), 0, 0, () => { ctx.fillStyle = C.vert; ctx.beginPath(); ctx.arc(0, 0, 46, 0, Math.PI * 2); ctx.fill(); txt(ctx, "=", 0, 4, 72, C.blanc, F.mono, 700); });
    pop(ctx, seg(lt, tEg + 0.3, tEg + 0.6), 0, 285, () => pill(ctx, 0, 0, "PIÈCE D'ÉQUERRE", { size: 32, bg: C.vert }));
  });
  pop(ctx, seg(lt, tSi + 0.5, tSi + 0.8), 0, 0, () => { ctx.fillStyle = C.rouge; ctx.beginPath(); ctx.arc(0, 0, 46, 0, Math.PI * 2); ctx.fill(); txt(ctx, "≠", 0, 4, 72, C.blanc, F.mono, 700); });
  pop(ctx, seg(lt, tSi + 0.6, tSi + 0.9), 0, 285, () => pill(ctx, 0, 0, "11 mm d'écart = un mur de travers", { size: 32, bg: C.terra }));
}

const V1 = {
  id: 1, slug: "01-mesurer-comme-un-pro", title: "Mesurer sa cuisine comme un pro",
  scenes: [
    { kind: "hook", dur: 3.0, sticker: "TUTO 1/5 · MESURER", lines: [
      { text: "Ton meuble ne rentrera *pas*.", at: 0.05 },
      { text: "Sauf si tu mesures\n[comme un pro].", at: 1.15, size: 92 } ] },
    { kind: "step", dur: 5.0, chip: "ÉTAPE 1/4", title: "Mesure chaque mur en *3 points*", view: "ÉLÉVATION · MUR 1",
      caption: "Un mur n'est jamais droit. Mesure près du sol, à mi-hauteur et près du plafond.",
      art: (ctx, lt, d, a, sc) => wall3(ctx, lt, "measure", sc), sfx: [[1.5, "tick"], [2.25, "tick"], [3.0, "tick"]],
      sfxAt: [["sol", "tick"], ["mi-hauteur", "tick"], ["plafond*", "tick"], ["jamais", "pop"]] },
    { kind: "step", dur: 5.4, chip: "ÉTAPE 2/4", title: "Garde la *plus petite* valeur", view: "ÉLÉVATION · MUR 1",
      caption: "Trop long, le meuble ne rentre pas. Un peu court, un *fileur* rattrape l'écart.",
      art: (ctx, lt, d, a, sc) => (lt < at(sc, "trop", 1.2) ? wall3(ctx, lt, "pick", sc) : nicheArt(ctx, lt, sc)),
      sfx: [[0.85, "ding"]], sfxAt: [["petite", "ding", 0.3], ["trop", "whoosh"], ["trop", "buzz", 0.5], ["court*", "whoosh"], ["fileur", "pop", 0.35], ["lecart*", "ding"]] },
    { kind: "step", dur: 4.4, chip: "ÉTAPE 3/4", title: "Note tout en *millimètres*", view: "RELEVÉ",
      caption: "« Environ 3,20 m » devient vite un meuble qui ne rentre pas.",
      art: (ctx, lt, d, a, sc) => tapeArt(ctx, lt, sc), sfx: [[1.15, "buzz"], [1.75, "stamp"]],
      sfxAt: [["millimetres*", "stamp"], ["meilleur", "buzz"]] },
    { kind: "step", dur: 4.8, chip: "ÉTAPE 4/4", title: "Compare les deux *diagonales*", view: "PLAN · VUE DE DESSUS",
      caption: "Égales : la pièce est d'équerre. Sinon, un mur est de travers.",
      art: (ctx, lt, d, a, sc) => diagArt(ctx, lt, sc), sfx: [[2.6, "pop"]],
      sfxAt: [["egales*", "ding"], ["sinon*", "buzz", 0.5]] },
    { kind: "cta", dur: 2.6 },
  ],
};

// =====================================================================================================
// VIDÉO 2 — Le triangle d'activité (chapitre 7)
// =====================================================================================================
const POSTES = { froid: [-344, 222], eau: [-15, -244], chaud: [250, -244] };

// Plan coté de la cuisine (style du Plan 2D de l'Atelier) : murs épais, meubles crème, façade en trait épais
function kitchenPlan(ctx, lt, o = {}) {
  const pr = o.reveal ?? 1;
  fade(ctx, clamp(pr * 2), () => {
    ctx.lineWidth = 3; ctx.strokeStyle = C.encre;
    // meubles bas le long du mur du haut et du mur de gauche
    ctx.fillStyle = C.meuble;
    for (let x = -288; x < 400; x += 115) { ctx.fillRect(x, -300, Math.min(115, 400 - x), 112); ctx.strokeRect(x, -300, Math.min(115, 400 - x), 112); }
    for (let y = -188; y < 160; y += 116) { ctx.fillRect(-400, y, 112, 116); ctx.strokeRect(-400, y, 112, 116); }
    ctx.fillRect(-400, -300, 112, 112); ctx.strokeRect(-400, -300, 112, 112);
    ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(-288, -188); ctx.lineTo(400, -188); ctx.moveTo(-288, -188); ctx.lineTo(-288, 160); ctx.stroke();
    // porte d'entrée (ouverture dans le mur du bas + arc)
    ctx.strokeStyle = C.encre; ctx.lineWidth = 14; ctx.strokeRect(-400, -300, 800, 600);
    ctx.fillStyle = C.blanc; ctx.fillRect(196, 290, 170, 20);
    ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(366, 300); ctx.lineTo(366, 140); ctx.stroke();
    swing(ctx, 366, 300, 160, Math.PI, Math.PI * 1.5);
  });
  const k = o.postes ?? [1, 1, 1];
  // réfrigérateur (colonne)
  pop(ctx, k[0], -344, 222, () => {
    ctx.fillStyle = C.canardClair; ctx.strokeStyle = C.encre; ctx.lineWidth = 3;
    ctx.fillRect(-56, -62, 112, 140); ctx.strokeRect(-56, -62, 112, 140);
    ctx.beginPath(); ctx.moveTo(-56, -62); ctx.lineTo(56, 78); ctx.moveTo(56, -62); ctx.lineTo(-56, 78); ctx.globalAlpha *= 0.35; ctx.stroke();
  });
  // évier : deux bacs au trait terracotta
  pop(ctx, k[1], -15, -244, () => {
    ctx.strokeStyle = C.terra; ctx.lineWidth = 4;
    rr(ctx, -80, -36, 92, 72, 14); ctx.stroke(); rr(ctx, 22, -30, 56, 60, 12); ctx.stroke();
    ctx.fillStyle = C.terra; ctx.beginPath(); ctx.arc(-34, -46, 6, 0, Math.PI * 2); ctx.fill();
  });
  // plaque : quatre foyers au trait
  pop(ctx, k[2], 250, -244, () => {
    ctx.strokeStyle = C.terra; ctx.lineWidth = 4;
    for (const [x, y, r] of [[-30, -18, 18], [30, -18, 14], [-30, 20, 14], [30, 20, 19]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); }
  });
  if (o.labels !== false) {
    pop(ctx, k[0], -180, 222, () => pill(ctx, 0, 0, "FROID", { size: 28, bg: C.canard }));
    pop(ctx, k[1], -15, -128, () => pill(ctx, 0, 0, "EAU", { size: 28, bg: C.encre }));
    pop(ctx, k[2], 250, -128, () => pill(ctx, 0, 0, "CHAUD", { size: 28, bg: C.terra }));
  }
}

// le plan, réduit pour laisser la place aux cotes générales
function planWrap(ctx, lt, fn) {
  ctx.save(); ctx.translate(14, 18); ctx.scale(0.86, 0.86); fn(); ctx.restore();
  dim(ctx, -330, -300, 358, -300, "3 800", seg(lt, 0.2, 0.8), { color: C.gris, size: 26, tick: 9 });
  dim(ctx, -410, -240, -410, 276, "2 900", seg(lt, 0.3, 0.9), { color: C.gris, size: 26, tick: 9 });
}

const TRI = [POSTES.froid, POSTES.eau, POSTES.chaud, POSTES.froid];

function footprints(ctx, p, n = 34) {
  for (let i = 0; i < n; i++) {
    const q = i / n;
    if (q > p) break;
    const [x, y] = pointOn(TRI, q), [x2, y2] = pointOn(TRI, Math.min(1, q + 0.004));
    const a = Math.atan2(y2 - y, x2 - x), side = i % 2 ? 1 : -1;
    ctx.save(); ctx.translate(x - Math.sin(a) * 12 * side, y + Math.cos(a) * 12 * side); ctx.rotate(a);
    ctx.globalAlpha *= lerp(0.25, 0.9, clamp((q - p + 0.3) / 0.3));
    ctx.fillStyle = C.encre; ctx.beginPath(); ctx.ellipse(0, 0, 13, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

const V2 = {
  id: 2, slug: "02-triangle-d-activite", title: "Le triangle d'activité",
  scenes: [
    { kind: "hook", dur: 3.0, sticker: "TUTO 2/5 · AMÉNAGER", lines: [
      { text: "Tu fais *10 allers-retours* pour cuire des pâtes ?", at: 0.05, size: 92 },
      { text: "Le secret des cuisinistes :\n[le triangle].", at: 1.3, size: 84 } ] },
    { kind: "step", dur: 4.6, chip: "ÉTAPE 1/4", title: "Repère tes 3 postes : *froid*, *eau*, *chaud*", view: "PLAN COTÉ",
      caption: "Réfrigérateur, évier, plaque de cuisson. Tout part de là.",
      art: (ctx, lt, d, a, sc) => planWrap(ctx, lt, () => kitchenPlan(ctx, lt, { reveal: seg(lt, 0.1, 0.6),
        postes: [seg(lt, at(sc, "froid*", 1.0) - 0.1, at(sc, "froid*", 1.0) + 0.25), seg(lt, at(sc, "eau*", 1.5) - 0.1, at(sc, "eau*", 1.5) + 0.25), seg(lt, at(sc, "chaud*", 2.0) - 0.1, at(sc, "chaud*", 2.0) + 0.25)] })),
      sfx: [[1.0, "pop"], [1.5, "pop"], [2.0, "pop"]], sfxAt: [["froid*", "pop"], ["eau*", "pop"], ["chaud*", "pop"]] },
    { kind: "step", dur: 4.6, chip: "ÉTAPE 2/4", title: "Relie-les : un *triangle* court et équilibré", view: "PLAN COTÉ",
      caption: "Des postes proches les uns des autres, ce sont des pas en moins à chaque repas.",
      art: (ctx, lt, d, a, sc) => planWrap(ctx, lt, () => {
        kitchenPlan(ctx, lt);
        const tR = at(sc, "relieles*", 0.3), tM = at(sc, "moins", 1.6);
        ctx.save(); ctx.strokeStyle = C.terra; ctx.lineWidth = 7; ctx.setLineDash([24, 14]); ctx.lineCap = "round";
        polyline(ctx, TRI, seg(lt, tR, tR + 1.0)); ctx.restore();
        // des pas qui suivent le triangle
        footprints(ctx, clamp((lt - tM + 0.2) * 0.4));
        pop(ctx, seg(lt, tM, tM + 0.3), 100, 120, () => pill(ctx, 0, 0, "MOINS DE PAS", { size: 28, bg: C.vert }));
      }), sfxAt: [["relieles*", "whoosh"], ["moins", "pop"]] },
    { kind: "step", dur: 4.6, chip: "ÉTAPE 3/4", title: "Garde un plan *continu* entre évier et plaque", view: "PLAN COTÉ",
      caption: "80 à 120 cm d'un seul tenant : c'est là que tu prépares.",
      art: (ctx, lt, d, a, sc) => planWrap(ctx, lt, () => {
        kitchenPlan(ctx, lt);
        const tP = at(sc, "plan", 0.5), tD = at(sc, "80", 1.0), tPr = at(sc, "prepares*", 2.0);
        fade(ctx, seg(lt, tP, tP + 0.3), () => { ctx.fillStyle = "rgba(46,110,126,0.30)"; ctx.fillRect(68, -294, 98, 104); });
        dim(ctx, 68, -206, 166, -206, "800 à 1 200", seg(lt, tD, tD + 0.6), { color: C.canard, size: 30 });
        // planche à découper + couteau dans la zone de préparation
        pop(ctx, seg(lt, tPr - 0.1, tPr + 0.25), 117, -244, () => {
          ctx.fillStyle = C.bois; ctx.strokeStyle = C.encre; ctx.lineWidth = 3;
          rr(ctx, -40, -28, 80, 56, 10); ctx.fill(); ctx.stroke();
          ctx.fillStyle = C.blanc; ctx.beginPath(); ctx.moveTo(-26, 8); ctx.lineTo(22, -14); ctx.lineTo(26, -6); ctx.closePath(); ctx.fill(); ctx.stroke();
        });
        pop(ctx, seg(lt, tPr, tPr + 0.3), 117, 30, () => pill(ctx, 0, 0, "ZONE DE PRÉPARATION", { size: 26, bg: C.canard }));
      }), sfxAt: [["plan", "pop"], ["prepares*", "pop"]] },
    { kind: "step", dur: 5.0, chip: "ÉTAPE 4/4", title: "Passage : *90 cm* minimum, *120* à deux", view: "PLAN · VUE DE DESSUS",
      caption: "En dessous, on se gêne et les portes ouvertes se percutent.",
      art: (ctx, lt, d, a, sc) => {
        const t90 = at(sc, "90", 0.4), t120 = at(sc, "120", 1.4), tDes = at(sc, "dessous*", 3.0), tPer = at(sc, "percutent*", 3.8);
        const rows = (x0, gpx, w = 360) => {
          ctx.fillStyle = C.meuble; ctx.strokeStyle = C.encre; ctx.lineWidth = 3;
          for (const y of [-gpx / 2 - 90, gpx / 2]) for (let i = 0; i < 3; i++) { ctx.fillRect(x0 - w / 2 + i * w / 3, y, w / 3, 90); ctx.strokeRect(x0 - w / 2 + i * w / 3, y, w / 3, 90); }
          ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x0 - w / 2, -gpx / 2); ctx.lineTo(x0 + w / 2, -gpx / 2); ctx.moveTo(x0 - w / 2, gpx / 2); ctx.lineTo(x0 + w / 2, gpx / 2); ctx.stroke();
        };
        const person = (x, y, k) => pop(ctx, k, x, y, () => { ctx.fillStyle = C.encre; ctx.strokeStyle = C.blanc; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(0, 0, 34, 22, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fillStyle = C.gris; ctx.fill(); });
        fade(ctx, 1 - seg(lt, tDes - 0.2, tDes), () => {
          // 90 cm : une personne
          fade(ctx, seg(lt, t90 - 0.2, t90 + 0.2), () => {
            rows(-215, 180, 340); txt(ctx, "SEUL", -215, -230, 26, C.gris);
            dim(ctx, -100, -88, -100, 88, "900", seg(lt, t90, t90 + 0.6), { color: C.vert, size: 30 });
            person(-250, 0, seg(lt, t90 + 0.3, t90 + 0.6)); check(ctx, -215, 250, 30, seg(lt, t90 + 0.6, t90 + 0.9));
          });
          // 120 cm : à deux
          fade(ctx, seg(lt, t120 - 0.2, t120 + 0.2), () => {
            rows(215, 240, 340); txt(ctx, "À DEUX", 215, -260, 26, C.gris);
            dim(ctx, 340, -118, 340, 118, "1 200", seg(lt, t120, t120 + 0.6), { color: C.vert, size: 30 });
            person(170, -50, seg(lt, t120 + 0.3, t120 + 0.6)); person(250, 50, seg(lt, t120 + 0.4, t120 + 0.7)); check(ctx, 215, 280, 30, seg(lt, t120 + 0.7, t120 + 1.0));
          });
        });
        // en dessous : les portes ouvertes se percutent
        fade(ctx, seg(lt, tDes - 0.1, tDes + 0.2), () => {
          rows(0, 130, 720); txt(ctx, "700", 330, 0, 28, C.rouge);
          const kd = easeOut(seg(lt, tDes + 0.2, tPer + 0.1));
          ctx.fillStyle = C.meuble; ctx.strokeStyle = C.encre; ctx.lineWidth = 3;
          // porte du haut qui pivote vers le bas
          ctx.save(); ctx.translate(-120, -65); ctx.rotate(lerp(0, 1.25, kd)); ctx.fillRect(0, -10, 240, 12); ctx.strokeRect(0, -10, 240, 12); ctx.restore();
          swing(ctx, -120, -65, 240, 0, lerp(0, 1.25, kd));
          // porte de lave-vaisselle qui s'abat vers le haut
          ctx.fillStyle = C.canardClair; ctx.fillRect(-20, 65 - lerp(0, 150, kd), 240, lerp(0, 150, kd)); ctx.strokeRect(-20, 65 - lerp(0, 150, kd), 240, lerp(0, 150, kd));
          txt(ctx, "LAVE-VAISSELLE", 100, 200, 22, C.gris);
          const hit = seg(lt, tPer, tPer + 0.15) * (1 - seg(lt, tPer + 0.8, tPer + 1.2));
          pop(ctx, hit, 60, 0, () => { ctx.fillStyle = "rgba(200,55,45,0.35)"; ctx.beginPath(); ctx.arc(0, 0, 70, 0, Math.PI * 2); ctx.fill(); });
          cross(ctx, 0, 270, 34, seg(lt, tPer + 0.1, tPer + 0.4));
        });
      }, sfxAt: [["90", "ding", 0.6], ["120", "ding", 0.7], ["dessous*", "whoosh"], ["percutent*", "buzz"]] },
    { kind: "cta", dur: 2.6 },
  ],
};

// =====================================================================================================
// VIDÉO 3 — La bonne hauteur de plan de travail (chapitres 7 et 25)
// =====================================================================================================
function person(ctx, x, floor, h, color = "#8E979A") {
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

// meubles bas en élévation (style plan de cuisiniste) : socle, caissons crème, poignées, plan de travail
function counter(ctx, x1, x2, top, floor, o = {}) {
  const plinth = 22, n = o.n ?? (o.drawers === false ? 1 : Math.max(1, Math.round((x2 - x1) / 200))), w = (x2 - x1) / n;
  ctx.lineWidth = 3; ctx.strokeStyle = C.encre;
  ctx.fillStyle = "#E4DED4"; ctx.fillRect(x1 + 10, floor - plinth, x2 - x1 - 20, plinth); ctx.strokeRect(x1 + 10, floor - plinth, x2 - x1 - 20, plinth);
  for (let i = 0; i < n; i++) {
    const x = x1 + i * w;
    ctx.fillStyle = o.fill ?? C.meuble; ctx.fillRect(x, top + 16, w, floor - plinth - top - 16); ctx.strokeRect(x, top + 16, w, floor - plinth - top - 16);
    ctx.fillStyle = C.encre; rr(ctx, i % 2 ? x + 14 : x + w - 20, top + 34, 6, Math.min(52, (floor - top) * 0.25), 3); ctx.fill();
  }
  ctx.fillStyle = C.bois; ctx.fillRect(x1 - 10, top, x2 - x1 + 20, 16); ctx.strokeRect(x1 - 10, top, x2 - x1 + 20, 16);
}

function slopeCabinets(ctx, k, o = {}) {
  // meubles bas posés sur un sol en pente ; k = 0 (posés tels quels) → 1 (réglés de niveau)
  const slope = o.slope ?? 0.075, x1 = o.x1 ?? -330, x2 = o.x2 ?? 330, hgt = o.h ?? 230, leg = 22;
  const fy = (x) => 255 + (x + 400) * slope;
  ctx.strokeStyle = C.encre; ctx.lineWidth = 4; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-420, fy(-420)); ctx.lineTo(420, fy(420)); ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.moveTo(-420, fy(-420)); ctx.lineTo(420, fy(420)); ctx.lineTo(420, 334); ctx.lineTo(-420, 334); ctx.closePath(); ctx.clip();
  hatch(ctx, -420, fy(-420), 840, 120, 18); ctx.restore();
  const levelBottom = fy(x1) - leg;
  const ang = lerp(Math.atan(slope), 0, k);
  const cy = lerp(fy(0) - leg, levelBottom, k);
  const world = (lx, ly) => [lx * Math.cos(ang) - ly * Math.sin(ang), cy + lx * Math.sin(ang) + ly * Math.cos(ang)];
  ctx.strokeStyle = C.gris; ctx.lineWidth = 10; ctx.lineCap = "butt";
  for (const lx of [x1 + 30, 0, x2 - 30]) {
    const [wx, wy] = world(lx, 0);
    ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx, fy(wx)); ctx.stroke();
  }
  ctx.save();
  ctx.translate(0, cy); ctx.rotate(ang);
  counter(ctx, x1, x2, -hgt, 22, { drawers: true });
  if (o.ball !== undefined) { ctx.fillStyle = C.terra; ctx.beginPath(); ctx.arc(o.ball, -hgt - 26, 24, 0, Math.PI * 2); ctx.fill(); }
  if (o.level) level(ctx, o.levelX ?? 0, -hgt - 24, 260, lerp(1, 0, k));
  ctx.restore();
  return { fy, levelBottom, world };
}

const V3 = {
  id: 3, slug: "03-hauteur-plan-de-travail", title: "La bonne hauteur de plan de travail",
  scenes: [
    { kind: "hook", dur: 3.0, sticker: "TUTO 3/5 · ERGONOMIE", lines: [
      { text: "*Mal au dos* en cuisinant ?", at: 0.05 },
      { text: "Ce n'est pas toi.\nC'est [ton plan de travail].", at: 1.15, size: 84 } ] },
    { kind: "step", dur: 4.8, chip: "ÉTAPE 1/4", title: "Le repère : *10 à 15 cm* sous tes coudes", view: "ÉLÉVATION",
      caption: "Debout devant le plan, bras pliés : regarde où tombent tes coudes.",
      art: (ctx, lt, d, a, sc) => {
        const floor = 300, tC = at(sc, "coudes*", 1.0), tD = at(sc, "10", 1.4);
        fade(ctx, seg(lt, 0.1, 0.4), () => {
          ctx.strokeStyle = C.encre; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-430, floor); ctx.lineTo(430, floor); ctx.stroke();
          counter(ctx, -110, 330, 6, floor);
          person(ctx, -240, floor, 544);
        });
        const ey = floor - 544 * 0.62;
        pop(ctx, seg(lt, tC - 0.1, tC + 0.2), -60, ey - 46, () => pill(ctx, 0, 0, "COUDE", { size: 24, bg: C.encre }));
        ctx.save(); ctx.strokeStyle = C.terra; ctx.lineWidth = 3; ctx.setLineDash([14, 10]);
        polyline(ctx, [[-200, ey], [400, ey]], seg(lt, tC, tC + 0.5)); ctx.restore();
        dim(ctx, 250, ey + 4, 250, 2, "100 à 150", seg(lt, tD - 0.1, tD + 0.5), { color: C.terra, size: 30 });
        dim(ctx, 380, 6, 380, floor, "900", seg(lt, tD + 0.3, tD + 0.9), { color: C.gris, size: 26, tick: 9 });
      }, sfxAt: [["coudes*", "pop"], ["10", "pop"]] },
    { kind: "step", dur: 4.6, chip: "ÉTAPE 2/4", title: "Soit entre *85 et 95 cm* selon ta taille", view: "ÉLÉVATION",
      caption: "La hauteur « standard » ne convient pas à tout le monde. Adapte-la à *toi*.",
      art: (ctx, lt, d, a, sc) => {
        const floor = 300, px = 3.2, t0 = at(sc, "85", 0.4);
        const k = easeInOut(clamp(0.5 - 0.5 * Math.cos(seg(lt, t0, t0 + 4.0) * Math.PI * 2)));
        const hcm = lerp(85, 95, k), pcm = lerp(155, 190, k);
        const top = floor - hcm * px;
        ctx.strokeStyle = C.encre; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-430, floor); ctx.lineTo(430, floor); ctx.stroke();
        person(ctx, -250, floor, pcm * px);
        counter(ctx, -120, 300, top, floor);
        dim(ctx, 370, top, 370, floor, `${Math.round(hcm) * 10}`, 1, { color: C.terra, size: 40 });
        txt(ctx, `${Math.round(pcm)} cm`, -150, floor - pcm * px + 30, 26, C.gris, F.mono, 600, "left");
      } },
    { kind: "step", dur: 4.6, chip: "ÉTAPE 3/4", title: "Meubles hauts : *50 cm* au-dessus, au moins", view: "ÉLÉVATION",
      caption: "Davantage pour une personne grande, pour travailler sans se cogner.",
      art: (ctx, lt, d, a, sc) => {
        const floor = 300, px = 2.6, top = floor - 90 * px, tM = at(sc, "meubles", 0.6), tG = at(sc, "grand*", 2.6);
        const g = easeInOut(seg(lt, tG - 0.2, tG + 0.5));
        const wb = floor - 145 * px - g * 26;
        fade(ctx, seg(lt, 0.1, 0.4), () => {
          ctx.strokeStyle = C.encre; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-430, floor); ctx.lineTo(430, floor); ctx.stroke();
          counter(ctx, -170, 380, top, floor);
          ctx.strokeStyle = C.terra; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-110, top - 30); ctx.lineTo(-110, top - 4); ctx.lineTo(-40, top - 4); ctx.stroke(); // robinet
        });
        person(ctx, -320, floor, lerp(165, 192, g) * px);
        const k = easeOut(seg(lt, tM, tM + 0.5));
        fade(ctx, k, () => {
          ctx.save(); ctx.translate(0, (1 - k) * -60);
          ctx.lineWidth = 3; ctx.strokeStyle = C.encre;
          for (const x of [-170, 105]) { ctx.fillStyle = C.meuble; ctx.fillRect(x, wb - 170, 275, 170); ctx.strokeRect(x, wb - 170, 275, 170); ctx.beginPath(); ctx.moveTo(x + 137, wb - 170); ctx.lineTo(x + 137, wb); ctx.stroke(); ctx.fillStyle = C.encre; rr(ctx, x + 118, wb - 56, 6, 40, 3); ctx.fill(); rr(ctx, x + 150, wb - 56, 6, 40, 3); ctx.fill(); }
          ctx.restore();
        });
        dim(ctx, 250, wb + 4, 250, top - 4, g > 0.5 ? "600" : "500 min.", seg(lt, tM + 0.4, tM + 1.0), { color: C.terra, size: 32 });
        pop(ctx, seg(lt, tG, tG + 0.3), -300, -268, () => pill(ctx, 0, 0, "GRAND ? PLUS HAUT", { size: 24, bg: C.canard }));
      }, sfxAt: [["meubles", "whoosh"], ["50", "pop"], ["grand*", "pop"]] },
    { kind: "step", dur: 5.0, chip: "ÉTAPE 4/4", title: "Règle les *pieds* depuis le point haut du sol", view: "ÉLÉVATION",
      caption: "Dessus des caissons = hauteur voulue moins l'épaisseur du plan.",
      art: (ctx, lt, d, a, sc) => {
        const tP = at(sc, "pieds", 1.0), tH = at(sc, "haut", 2.0);
        const k = easeInOut(seg(lt, tP, tP + 2.2));
        const { fy, world } = slopeCabinets(ctx, k, { level: true, x1: -300, x2: 300 });
        pop(ctx, seg(lt, tH - 0.1, tH + 0.2), -330, fy(-330) + 40, () => pill(ctx, 0, 0, "POINT HAUT", { size: 24, bg: C.canard }));
        // loupe sur un pied réglable : la tige filetée tourne et monte
        const kz = seg(lt, tP - 0.1, tP + 0.3);
        if (kz > 0) {
          const [fx, fyy] = world(270, 0);
          ctx.save(); ctx.globalAlpha *= kz; ctx.strokeStyle = C.terra; ctx.lineWidth = 3; ctx.setLineDash([8, 8]);
          ctx.beginPath(); ctx.moveTo(fx, fyy + 10); ctx.lineTo(250, -150); ctx.stroke(); ctx.restore();
          pop(ctx, kz, 300, -215, () => {
            ctx.fillStyle = C.blanc; ctx.strokeStyle = C.terra; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, 100, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.save(); ctx.beginPath(); ctx.arc(0, 0, 96, 0, Math.PI * 2); ctx.clip();
            const ext = lerp(10, 40, k);
            ctx.fillStyle = C.meuble; ctx.strokeStyle = C.encre; ctx.lineWidth = 3; ctx.fillRect(-90, -100, 180, 50); ctx.strokeRect(-90, -100, 180, 50);
            ctx.fillStyle = "#C9CED0"; ctx.fillRect(-22, -50, 44, 40); ctx.strokeRect(-22, -50, 44, 40);
            ctx.fillStyle = "#B8BEC0"; ctx.fillRect(-12, -10, 24, ext + 20); ctx.strokeRect(-12, -10, 24, ext + 20);
            ctx.lineWidth = 2; for (let y = -10 + ((lt * 30 * (k > 0 && k < 1 ? 1 : 0)) % 8); y < ext + 10; y += 8) { ctx.beginPath(); ctx.moveTo(-12, y); ctx.lineTo(12, y + 4); ctx.stroke(); }
            ctx.fillStyle = "#9AA2A5"; rr(ctx, -34, ext + 10, 68, 18, 6); ctx.fill(); ctx.stroke();
            ctx.restore();
          });
          pop(ctx, kz, 300, -90, () => pill(ctx, 0, 0, "PIED RÉGLABLE", { size: 22, bg: C.terra }));
        }
        check(ctx, -60, -200, 32, seg(lt, tP + 2.2, tP + 2.5));
      }, sfxAt: [["pieds", "screw"], ["haut", "pop"]] },
    { kind: "cta", dur: 2.6 },
  ],
};

// =====================================================================================================
// VIDÉO 4 — Régler une porte de cuisine (chapitre 31)
// =====================================================================================================
function door(ctx, x, y, w, h, rot = 0, o = {}) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.fillStyle = o.fill ?? C.meuble; ctx.strokeStyle = C.encre; ctx.lineWidth = 3;
  ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.fillStyle = C.encre;
  const hx = o.handle === "left" ? -w / 2 + 22 : w / 2 - 28;
  rr(ctx, hx, -h / 2 + 34, 6, 70, 3); ctx.fill();
  ctx.restore();
}

// tournevis cruciforme pointé sur une vis ; spin fait défiler les cannelures du manche
function driver(ctx, x, y, ang, spin, k) {
  if (k <= 0) return;
  ctx.save(); ctx.globalAlpha *= clamp(k * 2); ctx.translate(x, y); ctx.rotate(ang);
  const d = lerp(60, 0, easeOut(k));
  ctx.strokeStyle = C.gris; ctx.lineWidth = 10; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(d + 8, 0); ctx.lineTo(d + 120, 0); ctx.stroke();
  ctx.fillStyle = C.terra; ctx.strokeStyle = C.encre; ctx.lineWidth = 3;
  rr(ctx, d + 120, -22, 120, 44, 14); ctx.fill(); ctx.stroke();
  ctx.save(); rr(ctx, d + 120, -22, 120, 44, 14); ctx.clip();
  ctx.strokeStyle = "rgba(0,0,0,0.25)"; ctx.lineWidth = 4;
  for (let i = -2; i < 8; i++) { const yy = -22 + ((i * 11 + spin * 40) % 66 + 66) % 66 - 11; ctx.beginPath(); ctx.moveTo(d + 124, yy); ctx.lineTo(d + 236, yy); ctx.stroke(); }
  ctx.restore(); ctx.restore();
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
          ctx.fillStyle = C.blanc; rr(ctx, -270, -170, 540, 340, 20); ctx.fill();
          door(ctx, -126, 0, 232, 300, 0, { handle: "right" });
          door(ctx, 130, 18, 232, 300, 0.035 + 0.012 * Math.sin(lt * 7), { handle: "left" });
        });
        cross(ctx, 262, -150, 32, seg(lt, 0.9, 1.2));
      }, sfx: [[0.9, "buzz"]] },
    { kind: "step", dur: 4.8, chip: "LA CHARNIÈRE", title: "Une charnière a *3 vis* de réglage", view: "DÉTAIL · CHARNIÈRE",
      caption: "Profondeur, hauteur, latéral. Et *l'ordre* compte.",
      art: (ctx, lt, d, a, sc) => {
        fade(ctx, seg(lt, 0.1, 0.4), () => {
          ctx.fillStyle = C.meuble; ctx.strokeStyle = C.encre; ctx.lineWidth = 3;
          ctx.fillRect(-420, -200, 190, 400); ctx.strokeRect(-420, -200, 190, 400);
          txt(ctx, "PORTE", -325, 160, 24);
          ctx.fillStyle = "#DADEE0"; ctx.beginPath(); ctx.arc(-300, 0, 80, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = "#C9CED0"; rr(ctx, -250, -46, 380, 92, 20); ctx.fill(); ctx.stroke();
          ctx.fillStyle = "#B8BEC0"; rr(ctx, 70, -90, 210, 180, 16); ctx.fill(); ctx.stroke();
          txt(ctx, "EMBASE (CAISSON)", 175, 130, 22);
        });
        const S = [
          { x: 120, y: 0, n: "1", label: "PROFONDEUR", lx: 120, ly: -160, w: "profondeur*" },
          { x: 230, y: -45, n: "2", label: "HAUTEUR", lx: 250, ly: 200, w: "hauteur*" },
          { x: -110, y: 0, n: "3", label: "LATÉRAL", lx: -90, ly: 200, w: "lateral*" },
        ];
        S.forEach((s, i) => {
          const st = at(sc, s.w, 1.0 + i * 0.7) - 0.1;
          const k = seg(lt, st, st + 0.3);
          screw(ctx, s.x, s.y, 22, k * 6 + (lt > st ? (lt - st) * 0.5 : 0));
          pop(ctx, k, s.lx, s.ly, () => pill(ctx, 0, 0, `${s.n} · ${s.label}`, { size: 28, bg: C.terra }));
          if (k > 0) { ctx.save(); ctx.globalAlpha = k; ctx.strokeStyle = C.terra; ctx.lineWidth = 3; ctx.setLineDash([8, 8]); ctx.beginPath(); ctx.moveTo(s.x, s.y + (s.ly > 0 ? 24 : -24)); ctx.lineTo(s.lx, s.ly + (s.ly > 0 ? -24 : 24)); ctx.stroke(); ctx.restore(); }
        });
        const tO = at(sc, "lordre", 3.2);
        pop(ctx, seg(lt, tO, tO + 0.3), -325, -260, () => pill(ctx, 0, 0, "1 → 2 → 3", { size: 30, bg: C.encre }));
      }, sfxAt: [["profondeur*", "pop"], ["hauteur*", "pop"], ["lateral*", "pop"], ["lordre", "stamp"]] },
    { kind: "step", dur: 4.4, chip: "1 · PROFONDEUR", title: "D'abord la *profondeur*", view: "VUE DE DESSUS",
      caption: "La porte vient se *plaquer* contre le caisson.",
      art: (ctx, lt, d, a, sc) => {
        const t0 = at(sc, "vient", 1.0), t1 = at(sc, "caisson*", 2.3, { end: true });
        ctx.fillStyle = C.meuble; ctx.strokeStyle = C.encre; ctx.lineWidth = 3;
        ctx.fillRect(-300, -220, 600, 280); ctx.strokeRect(-300, -220, 600, 280);
        ctx.fillStyle = C.blanc; ctx.fillRect(-282, -202, 564, 262); ctx.strokeRect(-282, -202, 564, 262);
        txt(ctx, "CAISSON", 0, -80, 26);
        const k = easeInOut(seg(lt, t0, t1));
        const gap = lerp(46, 3, k), tilt = lerp(0.07, 0, k);
        ctx.save(); ctx.translate(-300, 62 + gap); ctx.rotate(tilt);
        ctx.fillStyle = C.canardClair; ctx.fillRect(0, 0, 600, 24); ctx.strokeRect(0, 0, 600, 24); ctx.restore();
        txt(ctx, "PORTE", 0, 160, 24, C.canard);
        fade(ctx, 1 - seg(lt, t1 - 0.4, t1), () => dim(ctx, 330, 62, 330, 62 + gap + 40 * 0.07 * 8, null, seg(lt, 0.3, 0.6), { color: C.rouge, tick: 8 }));
        screw(ctx, 0, 250, 40, lt > t0 && lt < t1 ? lt * 5 : 0);
        driver(ctx, 0, 250, -0.5, lt > t0 && lt < t1 ? lt : 0, seg(lt, t0 - 0.4, t0));
        txt(ctx, "VIS 1", -90, 250, 26, C.terra);
        check(ctx, 330, -150, 32, seg(lt, t1, t1 + 0.3));
      }, sfxAt: [["vient", "screw"], ["caisson*", "ding", 0.3]] },
    { kind: "step", dur: 4.4, chip: "2 · HAUTEUR", title: "Puis la *hauteur*", view: "ÉLÉVATION",
      caption: "Aligne le haut des portes voisines.",
      art: (ctx, lt, d, a, sc) => {
        const t0 = at(sc, "aligne", 1.0), t1 = at(sc, "voisines*", 2.3, { end: true });
        ctx.fillStyle = "#EEE9E1"; ctx.fillRect(-300, -215, 600, 430); ctx.strokeStyle = C.encre; ctx.lineWidth = 3; ctx.strokeRect(-300, -215, 600, 430);
        const k = easeInOut(seg(lt, t0, t1));
        door(ctx, -146, 0, 270, 380, 0, { handle: "right" });
        door(ctx, 150, lerp(30, 0, k), 270, 380, 0, { handle: "left" });
        ctx.save(); ctx.strokeStyle = C.terra; ctx.lineWidth = 3; ctx.setLineDash([18, 12]);
        polyline(ctx, [[-340, -190], [340, -190]], seg(lt, t0 - 0.4, t0)); ctx.restore();
        fade(ctx, 1 - k, () => dim(ctx, 320, -190, 320, -160, null, 1, { color: C.rouge, tick: 8 }));
        screw(ctx, 150, 262, 30, lt > t0 && lt < t1 ? lt * 5 : 0);
        driver(ctx, 150, 262, -0.35, lt > t0 && lt < t1 ? lt : 0, seg(lt, t0 - 0.4, t0));
        txt(ctx, "VIS 2", 60, 262, 26, C.terra, F.mono, 600, "right");
        check(ctx, 0, -270, 32, seg(lt, t1, t1 + 0.3));
      }, sfxAt: [["aligne", "screw"], ["voisines*", "ding", 0.3]] },
    { kind: "step", dur: 4.8, chip: "3 · LATÉRAL", title: "Enfin le *latéral*", view: "ÉLÉVATION",
      caption: "Des jeux *réguliers* partout. Refais un réglage après quelques semaines.",
      art: (ctx, lt, d, a, sc) => {
        const t0 = at(sc, "lateral*", 1.0), t1 = at(sc, "partout*", 2.3, { end: true }), tR = at(sc, "refais", 3.0);
        ctx.fillStyle = "#EEE9E1"; ctx.fillRect(-340, -215, 680, 430); ctx.strokeStyle = C.encre; ctx.lineWidth = 3; ctx.strokeRect(-340, -215, 680, 430);
        const k = easeInOut(seg(lt, t0, t1));
        const w = 190, mx = lerp(-16, 0, k);
        door(ctx, -220, 0, w, 380, 0, { handle: "right" });
        door(ctx, mx, 0, w, 380, 0, { handle: "right" });
        door(ctx, 220, 0, w, 380, 0, { handle: "left" });
        for (const gx of [(-125 + mx - 95) / 2, (mx + 95 + 125) / 2]) pop(ctx, seg(lt, t1, t1 + 0.3), gx, 245, () => txt(ctx, "3", 0, 0, 30, C.vert, F.mono, 700));
        screw(ctx, -330, 280, 28, lt > t0 && lt < t1 ? lt * 5 : 0);
        driver(ctx, -330, 280, -0.3, lt > t0 && lt < t1 ? lt : 0, seg(lt, t0 - 0.4, t0) * (1 - seg(lt, tR - 0.3, tR)));
        txt(ctx, "VIS 3", -290, 280, 26, C.terra, F.mono, 600, "left");
        check(ctx, 0, -270, 32, seg(lt, t1, t1 + 0.3) * (1 - seg(lt, tR - 0.2, tR)));
        // « refais un petit réglage après quelques semaines » : calendrier
        pop(ctx, seg(lt, tR, tR + 0.3), 0, -268, () => {
          ctx.fillStyle = C.blanc; ctx.strokeStyle = C.encre; ctx.lineWidth = 3;
          rr(ctx, -150, -42, 300, 84, 14); ctx.fill(); ctx.stroke();
          ctx.fillStyle = C.terra; rr(ctx, -150, -42, 70, 84, 14); ctx.fill();
          ctx.fillStyle = C.blanc; ctx.fillRect(-140, -16, 50, 3); ctx.fillRect(-140, 0, 50, 3); ctx.fillRect(-140, 16, 50, 3);
          txt(ctx, "+ 3 SEMAINES", 38, 2, 28, C.encre, F.mono, 700);
        });
      }, sfxAt: [["lateral*", "screw"], ["partout*", "ding", 0.3], ["refais", "pop"]] },
    { kind: "cta", dur: 2.6 },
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
// mot dit après la bascule, en temps relatif à la bascule
const atB = (sc, w, fb) => (sc?.words ? at(sc, w, (sc.switchAt ?? SW) + fb, { after: (sc.switchAt ?? SW) - 0.01 }) - (sc.switchAt ?? SW) : fb);

function fileurArt(ctx, lt, dur, assets, sc) {
  const doorScene = (lt2, withFileur) => {
    hatch(ctx, -410, -270, 60, 575);
    hatch(ctx, -350, -270, 760, 50);
    const left = withFileur ? -270 : -350;
    if (withFileur) {
      const kf = easeOut(seg(lt2, atB(sc, "fileur", 0.3) - 0.1, atB(sc, "fileur", 0.3) + 0.3));
      ctx.save(); ctx.translate(0, lerp(-80, 0, kf)); ctx.globalAlpha *= kf;
      ctx.fillStyle = C.terraClair; ctx.fillRect(-350, -220, 80, 220); ctx.strokeStyle = C.terra; ctx.lineWidth = 3; ctx.strokeRect(-350, -220, 80, 220);
      ctx.restore();
    }
    ctx.fillStyle = C.meuble; ctx.strokeStyle = C.encre; ctx.lineWidth = 3;
    ctx.fillRect(left, -220, 320, 220); ctx.strokeRect(left, -220, 320, 220);
    ctx.beginPath(); ctx.moveTo(left, -220); ctx.lineTo(left + 320, 0); ctx.globalAlpha *= 1; ctx.stroke();
    txt(ctx, "MEUBLE", left + 160, -140, 24);
    const L = 300, T = 18;
    const tP = withFileur ? 0.4 : at(sc, "porte", 0.5), tB = withFileur ? 0 : at(sc, "bute", 1.2);
    let th;
    if (!withFileur) {
      th = lerp(0, 1.4, easeOut(seg(lt2, tP, tB)));
      th += 0.05 * Math.sin(lt2 * 45) * seg(lt2, tB, tB + 0.1) * (1 - seg(lt2, tB + 0.1, tB + 0.7));
    } else th = lerp(0, 1.68, easeOut(seg(lt2, atB(sc, "fileur", 0.3) + 0.2, atB(sc, "fileur", 0.3) + 1.2)));
    swing(ctx, left + 4, 4, L, 0, th);
    ctx.save(); ctx.translate(left + 4, 4); ctx.rotate(th);
    ctx.fillStyle = C.canardClair; ctx.fillRect(0, 0, L, T); ctx.strokeRect(0, 0, L, T);
    ctx.fillStyle = C.encre; ctx.fillRect(L - 70, T, 46, 14);
    ctx.restore();
    if (!withFileur) {
      const k = seg(lt2, tB - 0.05, tB + 0.15) * (1 - seg(lt2, tB + 1.2, tB + 1.6));
      pop(ctx, k, -345, 282, () => { ctx.fillStyle = "rgba(200,55,45,0.35)"; ctx.beginPath(); ctx.arc(0, 0, 50, 0, Math.PI * 2); ctx.fill(); });
      cross(ctx, 220, 160, 38, seg(lt2, tB + 0.2, tB + 0.5));
    } else {
      pop(ctx, seg(lt2, atB(sc, "fileur", 0.3), atB(sc, "fileur", 0.3) + 0.3), -190, 120, () => pill(ctx, 0, 0, "FILEUR", { size: 30, bg: C.terra }));
      dim(ctx, -350, -246, -270, -246, "80", seg(lt2, atB(sc, "mur", 0.8), atB(sc, "mur", 0.8) + 0.5), { color: C.terra, size: 26, tick: 8 });
      check(ctx, 220, 160, 38, seg(lt2, atB(sc, "angle*", 1.4), atB(sc, "angle*", 1.4) + 0.3));
    }
  };
  phases(ctx, lt, (l) => doorScene(l, false), (l) => doorScene(l, true), sc?.switchAt);
}

function niveauArt(ctx, lt, dur, assets, sc) {
  phases(ctx, lt,
    (l) => {
      const tPen = at(sc, "penche", 1.0), tSol = at(sc, "sol", 0.6);
      pop(ctx, seg(l, tSol, tSol + 0.3), -250, 210, () => pill(ctx, 0, 0, "SOL EN PENTE", { size: 24, bg: C.rouge }));
      const bx = lerp(-260, 290, easeIn(seg(l, tPen - 0.2, tPen + 1.2)));
      slopeCabinets(ctx, 0, { ball: bx, x1: -360, x2: 360, slope: 0.07 });
      cross(ctx, 0, -250, 36, seg(l, tPen + 0.3, tPen + 0.6));
    },
    (l) => {
      const tL = atB(sc, "ligne", 0.2), tR = atB(sc, "regle*", 1.0);
      const k = easeInOut(seg(l, tR, tR + 1.1));
      const { levelBottom } = slopeCabinets(ctx, k, { ball: 0, x1: -360, x2: 360, slope: 0.07 });
      // niveau laser : trait de niveau projeté sur le mur
      ctx.save(); ctx.strokeStyle = C.rouge; ctx.lineWidth = 3; ctx.setLineDash([16, 10]);
      polyline(ctx, [[-410, levelBottom - 230 - 14], [410, levelBottom - 230 - 14]], seg(l, tL, tL + 0.5)); ctx.restore();
      pop(ctx, seg(l, tL, tL + 0.3), -380, levelBottom - 244, () => { ctx.fillStyle = C.encre; rr(ctx, -26, -22, 52, 44, 8); ctx.fill(); ctx.fillStyle = C.rouge; ctx.beginPath(); ctx.arc(14, 0, 7, 0, Math.PI * 2); ctx.fill(); });
      pop(ctx, seg(l, tL + 0.1, tL + 0.4), -200, -275, () => pill(ctx, 0, 0, "LIGNE DE NIVEAU", { size: 24, bg: C.rouge }));
      check(ctx, 250, -265, 36, seg(l, tR + 1.1, tR + 1.4));
    }, sc?.switchAt);
}

function laveVaisselleArt(ctx, lt, dur, assets, sc) {
  const run = (l, lvx, good) => {
    hatch(ctx, -410, -300, 820, 40);
    const floor = 240, top = -40;
    ctx.strokeStyle = C.encre; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-430, floor); ctx.lineTo(430, floor); ctx.stroke();
    counter(ctx, -400, 400, top, floor, { n: 4 });
    // évier encastré (vu de face : bac + robinet) au-dessus du 1er meuble
    ctx.strokeStyle = C.encre; ctx.lineWidth = 3; ctx.fillStyle = C.blanc;
    ctx.beginPath(); ctx.moveTo(-345, top); ctx.lineTo(-335, top + 60); ctx.lineTo(-205, top + 60); ctx.lineTo(-195, top); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-270, top); ctx.lineTo(-270, top - 70); ctx.quadraticCurveTo(-270, top - 90, -245, top - 90); ctx.lineTo(-225, top - 70); ctx.stroke();
    txt(ctx, "ÉVIER", -270, top - 120, 24, C.gris);
    // lave-vaisselle (façade bleutée + bandeau)
    ctx.fillStyle = C.canardClair; ctx.fillRect(lvx - 96, top + 16, 192, floor - 22 - top - 16); ctx.strokeRect(lvx - 96, top + 16, 192, floor - 22 - top - 16);
    ctx.fillStyle = C.encre; ctx.fillRect(lvx - 96, top + 16, 192, 16);
    txt(ctx, "LV", lvx, 110, 40, C.canard, F.titre, 800);
    // tuyaux (vidange + arrivée) qui doivent rejoindre le siphon sous l'évier
    ctx.save(); ctx.strokeStyle = good ? C.vert : C.rouge; ctx.lineWidth = 6; ctx.setLineDash([16, 10]); ctx.lineCap = "round";
    const pts = good ? [[lvx - 60, 180], [-200, 180], [-270, 150], [-270, top + 70]] : [[lvx - 60, 180], [lvx - 300, 180]];
    polyline(ctx, pts, seg(l, good ? 0.9 : at(sc, "tuyaux", 1.0) - 0.2, good ? 1.5 : at(sc, "tuyaux", 1.0) + 0.5)); ctx.restore();
    if (!good) {
      const tT = at(sc, "courts*", 1.6);
      dim(ctx, -270, 270, lvx - 300, 270, "manque 1 m", seg(l, tT - 0.1, tT + 0.4), { color: C.rouge, size: 26 });
      cross(ctx, 30, -200, 38, seg(l, tT + 0.2, tT + 0.5));
    } else {
      pop(ctx, seg(l, 1.0, 1.3), 160, -200, () => pill(ctx, 0, 0, "JUSTE À CÔTÉ", { size: 28, bg: C.vert }));
      check(ctx, 340, -200, 38, seg(l, 1.4, 1.7));
    }
  };
  phases(ctx, lt, (l) => run(l, 300, false), (l) => run(l, lerp(300, -100, easeInOut(seg(l, atB(sc, "placele*", 0.1), atB(sc, "placele*", 0.1) + 0.8))), true), sc?.switchAt);
}

const V5 = {
  id: 5, slug: "05-trois-erreurs", title: "3 erreurs qui ruinent une cuisine neuve",
  scenes: [
    { kind: "hook", dur: 3.0, sticker: "TUTO 5/5 · ERREURS", lines: [
      { text: "3 erreurs qui *ruinent* une cuisine neuve", at: 0.05, size: 98 },
      { text: "Vérifie la [n°3]\navant de commander.", at: 1.4, size: 80 } ] },
    { kind: "step", tone: "erreur", dur: 6.0, chip: "ERREUR 1/3", title: "Oublier le *fileur*", view: "PLAN · VUE DE DESSUS",
      caption: "Sans lui, la porte bute contre le mur et ne s'ouvre pas en grand.",
      caption2: "La solution : un fileur contre chaque mur et dans chaque angle.", switchAt: SW,
      art: fileurArt, sfx: [[1.4, "buzz"], [SW, "whoosh"], [SW + 1.4, "ding"]],
      sfxAt: [["bute", "buzz"], ["solution", "whoosh", -0.1], ["angle*", "ding"]] },
    { kind: "step", tone: "erreur", dur: 6.0, chip: "ERREUR 2/3", title: "Poser les meubles *sans niveau*", view: "ÉLÉVATION",
      caption: "Un sol n'est jamais plat : le plan penche, les portes se décalent.",
      caption2: "Trace une ligne de niveau et règle chaque pied.", switchAt: SW,
      art: niveauArt, sfx: [[1.6, "buzz"], [SW, "whoosh"], [SW + 1.4, "ding"]],
      sfxAt: [["penche", "buzz", 0.3], ["trace", "whoosh", -0.1], ["regle*", "screw"]] },
    { kind: "step", tone: "erreur", dur: 6.0, chip: "ERREUR 3/3", title: "Lave-vaisselle *loin* de l'évier", view: "ÉLÉVATION",
      caption: "Ses tuyaux sont courts : la notice limite leur longueur.",
      caption2: "Place-le juste à côté de l'évier, côté rangement de la vaisselle.", switchAt: SW,
      art: laveVaisselleArt, sfx: [[1.3, "buzz"], [SW, "whoosh"], [SW + 1.3, "ding"]],
      sfxAt: [["courts*", "buzz", 0.2], ["placele*", "whoosh"], ["levier*", "ding", 0.6, { n: 1 }]] },
    { kind: "cta", dur: 2.6 },
  ],
};

// =====================================================================================================
// VIDÉO 6 — Pub : le guide, l'Atelier et l'accompagnement (faits repris du site, aucun prix inventé)
// =====================================================================================================
const PCX = CX;
const W6 = 1080, H6 = 1920;
const beat = (sc, lt) => Math.exp(-(((sc.start ?? 0) + lt) % 0.5) * 9); // pulsation sur le tempo (120 BPM)

function darkBg(ctx, lt) {
  ctx.fillStyle = C.encre; ctx.fillRect(-60, -60, W6 + 120, H6 + 120);
  ctx.strokeStyle = "rgba(243,238,230,0.05)"; ctx.lineWidth = 1.5; ctx.beginPath();
  const off = (lt * 20) % 60;
  for (let x = 0; x <= W6; x += 60) { ctx.moveTo(x, 0); ctx.lineTo(x, H6); }
  for (let y = -60 + off; y <= H6; y += 60) { ctx.moveTo(0, y); ctx.lineTo(W6, y); }
  ctx.stroke();
  const g = ctx.createRadialGradient(W6 / 2, H6 / 2, 200, W6 / 2, H6 / 2, H6 * 0.7);
  g.addColorStop(0, "rgba(210,96,58,0.10)"); g.addColorStop(1, "rgba(0,0,0,0.35)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W6, H6);
}
// photo d'ambiance plein cadre, lent zoom (Ken Burns) sous un voile sombre
function photoBg(ctx, lt, assets, idx, veil = 0.78, dur = 6) {
  const img = assets?.photos?.[idx % (assets.photos.length || 1)];
  if (!img) return;
  const z = 1.0 + 0.08 * clamp(lt / dur), sc = (H6 / img.height) * 1.02 * z;
  const w = img.width * sc, h = img.height * sc;
  ctx.save();
  ctx.filter = "blur(3px)";
  ctx.drawImage(img, (W6 - w) / 2 - lt * 6, (H6 - h) / 2, w, h);
  ctx.filter = "none";
  ctx.fillStyle = `rgba(20,26,29,${veil})`; ctx.fillRect(-60, -60, W6 + 120, H6 + 120);
  const g = ctx.createLinearGradient(0, 0, 0, H6);
  g.addColorStop(0, "rgba(20,26,29,0.5)"); g.addColorStop(0.35, "rgba(20,26,29,0)"); g.addColorStop(0.7, "rgba(20,26,29,0)"); g.addColorStop(1, "rgba(20,26,29,0.6)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W6, H6);
  ctx.restore();
}
// vraie page de l'ebook, posée comme une feuille
function pageCard(ctx, img, x, y, k, tilt = 0, s = 1, tag) {
  if (!img) return;
  pop(ctx, k, x, y, () => {
    ctx.rotate(tilt); ctx.scale(s, s);
    const w = 380, h = w * img.height / img.width;
    ctx.fillStyle = "rgba(30,37,40,0.22)"; rr(ctx, -w / 2 + 12, -h / 2 + 16, w, h, 8); ctx.fill();
    ctx.save(); rr(ctx, -w / 2, -h / 2, w, h, 8); ctx.clip(); ctx.drawImage(img, -w / 2, -h / 2, w, h); ctx.restore();
    ctx.strokeStyle = "rgba(30,37,40,0.15)"; ctx.lineWidth = 2; rr(ctx, -w / 2, -h / 2, w, h, 8); ctx.stroke();
    if (tag) pill(ctx, 0, -h / 2 - 4, tag, { size: 24, bg: C.encre, fam: F.mono });
  });
}
const shakeAt = (ctx, lt, t0, amp = 18, d = 0.35) => {
  const k = seg(lt, t0, t0 + d);
  if (k <= 0 || k >= 1) return;
  const a = amp * (1 - k);
  ctx.translate(Math.sin(lt * 90) * a, Math.cos(lt * 70) * a * 0.6);
};
const kicker = (ctx, text, y, k, color = C.terra) => pop(ctx, k, PCX, y, () => pill(ctx, 0, 0, text, { size: 30, bg: color, fam: F.mono }));
const flash = (ctx, lt, t0, color = "rgba(255,255,255,0.5)", d = 0.25) => {
  const k = seg(lt, t0, t0 + d);
  if (k <= 0 || k >= 1) return;
  ctx.save(); ctx.globalAlpha *= 1 - k; ctx.fillStyle = color; ctx.fillRect(-60, -60, W6 + 120, H6 + 120); ctx.restore();
};

// ---------------------------------------------------------------- 0. accroche
const CHOIX = ["FAÇADES", "PLAN DE TRAVAIL", "HOTTE", "ÉVIER", "PRISES", "CRÉDENCE", "POIGNÉES", "FILEURS", "PLINTHES", "LAVE-VAISSELLE",
  "ÉCLAIRAGE", "IMPLANTATION", "BUDGET", "DEVIS", "COLONNE FOUR", "ÎLOT", "SOL", "ROBINET"];
function hook6(ctx, lt, s, video, assets) {
  darkBg(ctx, lt);
  const tC = at(s, "centaines", 1.5), tCote = at(s, "cote", 4.0), tF = at(s, "fausse", 4.2), tR = at(s, "rien", 5.0), tE = at(s, "et", 2.9);
  // vraies cuisines qui défilent, de plus en plus vite, puis s'effacent pour la cote
  {
    const kOut = seg(lt, tE - 0.2, tE + 0.2);
    if (kOut < 1) {
      const step = lt < tC ? 0.55 : 0.28, idx = [0, 4, 1, 7, 2, 5, 8, 3, 9, 6, 10][Math.floor(lt / step) % 11];
      ctx.save(); ctx.globalAlpha *= 1 - kOut;
      photoBg(ctx, lt % step, assets, idx, lt < tC ? 0.45 : 0.72, step * 4);
      ctx.restore();
    }
  }
  ctx.save();
  shakeAt(ctx, lt, tR + 0.25, 22);
  // texte 1
  fade(ctx, 1 - seg(lt, tE - 0.1, tE + 0.15), () => {
    rich(ctx, "Refaire sa *cuisine*,", PCX, 380, { size: 96, color: C.sable, t: lt, start: 0.0, stagger: 0.08 });
    rich(ctx, "c'est des [centaines]\nde décisions.", PCX, 500, { size: 84, color: C.sable, t: lt, start: tC - 0.35, stagger: 0.08 });
  });
  // pluie de décisions
  CHOIX.forEach((c, i) => {
    const st = tC + i * 0.07;
    const x = 140 + ((i * 377) % 720), y = 760 + ((i * 211) % 560);
    const k = seg(lt, st, st + 0.3) * (1 - seg(lt, tCote - 0.3, tCote));
    pop(ctx, k, x, y + Math.sin(lt * 2 + i) * 8, () => {
      ctx.rotate(((i % 5) - 2) * 0.05);
      font(ctx, 26, 600, F.mono); const w = ctx.measureText(c).width + 36;
      ctx.strokeStyle = i % 4 === 0 ? C.terra : "rgba(243,238,230,0.7)"; ctx.lineWidth = 2.5;
      rr(ctx, -w / 2, -24, w, 48, 24); ctx.stroke();
      ctx.fillStyle = i % 4 === 0 ? C.terra : C.sable; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(c, 0, 1);
    });
  });
  // texte 2 : une seule cote fausse
  fade(ctx, seg(lt, tE, tE + 0.2), () => {
    rich(ctx, "Une seule [cote fausse]…", PCX, 400, { size: 88, color: C.sable, t: lt, start: tE + 0.1, stagger: 0.08 });
    rich(ctx, "… et *rien* ne rentre.", PCX, 1360, { size: 80, color: C.sable, t: lt, start: tR - 0.1, stagger: 0.08 });
  });
  // la cote, puis le meuble qui bute
  const kd = seg(lt, tCote - 0.2, tCote + 0.3);
  if (kd > 0) {
    const bad = seg(lt, tF, tF + 0.15) > 0;
    // murs en coupe au trait clair
    ctx.save(); ctx.globalAlpha *= clamp(kd * 2);
    ctx.strokeStyle = "rgba(243,238,230,0.85)"; ctx.lineWidth = 4;
    for (const x0 of [110, 860]) { ctx.strokeRect(x0, 760, 40, 480); for (let y = 760; y < 1240; y += 22) { ctx.beginPath(); ctx.moveTo(x0, y + 22); ctx.lineTo(x0 + 40, y); ctx.stroke(); } }
    ctx.beginPath(); ctx.moveTo(80, 1240); ctx.lineTo(930, 1240); ctx.stroke();
    ctx.restore();
    dim(ctx, 150, 700, 860, 700, bad ? "3 197" : "3 200", kd, { color: bad ? C.rouge : C.sable, size: 40 });
    // rangée de meubles au trait qui arrive et bute
    const kr = easeOut(seg(lt, tR - 0.25, tR + 0.25));
    if (kr > 0) {
      const x1 = lerp(1100, 150 - 4 + 14, kr), x2 = x1 + 720;
      ctx.save(); ctx.strokeStyle = C.sable; ctx.lineWidth = 4;
      for (let i = 0; i < 3; i++) ctx.strokeRect(x1 + i * 240, 960, 240, 260);
      ctx.fillStyle = C.terra; ctx.fillRect(x1 - 6, 940, 732, 20);
      ctx.restore();
      fade(ctx, seg(lt, tR + 0.2, tR + 0.3), () => { ctx.fillStyle = "rgba(200,55,45,0.55)"; ctx.fillRect(840, 940, x2 - 840 + 6, 280); });
      cross(ctx, PCX, 1090, 70, seg(lt, tR + 0.3, tR + 0.6));
    }
  }
  ctx.restore();
  flash(ctx, lt, tR + 0.25, "rgba(200,55,45,0.35)");
}

// ---------------------------------------------------------------- 1. la promesse
function logoMark(ctx, x, y, s = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = "#11171a"; rr(ctx, -60, -60, 120, 120, 26); ctx.fill();
  ctx.strokeStyle = C.terra; ctx.lineWidth = 9; ctx.lineCap = "square";
  ctx.beginPath(); ctx.moveTo(-34, -16); ctx.lineTo(34, -16); ctx.moveTo(-34, 4); ctx.lineTo(34, 4);
  ctx.moveTo(-24, -16); ctx.lineTo(-24, 32); ctx.moveTo(24, -16); ctx.lineTo(24, 32); ctx.moveTo(0, -16); ctx.lineTo(0, 4); ctx.stroke();
  ctx.restore();
}
// cuisine en élévation, au trait, qui se dessine (comme l'en-tête du site)
const ELEV_LINES = [
  [[-420, 170], [420, 170]],
  [[-330, 150], [-330, 40], [60, 40], [60, 150]], [[-200, 40], [-200, 150]], [[-70, 40], [-70, 150]],
  [[-60, 40], [-60, 150]], [[-60, 76], [60, 76]], [[-60, 112], [60, 112]],
  [[-330, 150], [60, 150]],
  [[-300, -110], [-300, -40], [-120, -40], [-120, -110], [-300, -110]], [[-210, -110], [-210, -40]],
  [[-20, -150], [-20, -100]], [[20, -150], [20, -100]], [[-50, -100], [50, -100], [70, -70], [-70, -70], [-50, -100]],
  [[150, -150], [150, 170]], [[150, -150], [290, -150], [290, 170]], [[170, -40], [270, -40], [270, 40], [170, 40], [170, -40]],
  [[-250, 40], [-250, 0], [-232, -10], [-222, 0]],
  [[370, -170], [370, -110]], [[350, -100], [390, -100], [370, -112], [350, -100]],
];
function elevArt(ctx, p, color) {
  ctx.strokeStyle = color; ctx.lineWidth = 3.5; ctx.lineJoin = "round"; ctx.lineCap = "round";
  ELEV_LINES.forEach((l, i) => polyline(ctx, l, seg(p, i / ELEV_LINES.length * 0.8, i / ELEV_LINES.length * 0.8 + 0.25)));
  ctx.fillStyle = C.terra; ctx.globalAlpha *= seg(p, 0.5, 0.7);
  ctx.fillRect(-342, 28, 414, 12);
}
function reveal6(ctx, lt, s, video, assets) {
  darkBg(ctx, lt);
  photoBg(ctx, lt, assets, 7, 0.8);
  const tP = at(s, "conçoives*", 1.4), tMa = at(s, "ma", 2.9), tZ = at(s, "z*", 4.2);
  rich(ctx, "Conçois-la\ncomme un *pro*.", PCX, 300, { size: 92, color: C.sable, t: lt, start: tP - 0.4, stagger: 0.08 });
  ctx.save(); ctx.translate(PCX, 830); ctx.scale(1.0 + 0.02 * beat(s, lt), 1.0 + 0.02 * beat(s, lt));
  elevArt(ctx, seg(lt, 0.0, tMa), "rgba(243,238,230,0.9)");
  ctx.restore();
  const kl = seg(lt, tMa - 0.15, tMa + 0.25);
  pop(ctx, kl, PCX, 1110, () => {
    logoMark(ctx, -330, 0, 0.9);
    font(ctx, 76, 800, F.titre); ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillStyle = C.sable; ctx.fillText("Ma cuisine", -255, -4);
    const w = ctx.measureText("Ma cuisine ").width; ctx.fillStyle = C.terra; ctx.fillText("de A à Z", -255 + w, -4);
  });
  // reflet qui balaie le titre
  const ks = seg(lt, tMa + 0.3, tMa + 1.0);
  if (ks > 0 && ks < 1) {
    ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.25;
    const x = lerp(-100, 1100, ks); const g = ctx.createLinearGradient(x - 80, 0, x + 80, 0);
    g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 1050, 1080, 120); ctx.restore();
  }
  ["LE GUIDE", "L'ATELIER", "L'ACCOMPAGNEMENT"].forEach((t, i) => {
    const x = [PCX - 300, PCX - 40, PCX + 270][i];
    pop(ctx, seg(lt, tZ - 0.2 + i * 0.12, tZ + 0.1 + i * 0.12), x, 1230, () => pill(ctx, 0, 0, t, { size: 26, bg: i === 0 ? C.terra : i === 1 ? C.canard : C.sable, fg: i === 2 ? C.encre : C.blanc }));
  });
}

// ---------------------------------------------------------------- 2. le guide
const PARTIES = ["Comprendre son projet", "Mesurer sa pièce", "Concevoir l'implantation", "Meubles et dimensions", "Électroménager",
  "Matériaux et finitions", "Plans et chantier", "Tutoriel de montage", "Entretien", "Cas pratiques", "Outils du lecteur"];
function partCard(ctx, x, y, n, title, k, extra) {
  pop(ctx, k, x, y, () => {
    ctx.fillStyle = "rgba(30,37,40,0.12)"; rr(ctx, -186, -232, 380, 480, 18); ctx.fill();
    ctx.fillStyle = C.blanc; rr(ctx, -190, -240, 380, 480, 18); ctx.fill();
    ctx.fillStyle = n % 2 ? C.canard : C.encre; rr(ctx, -190, -240, 380, 150, [18, 18, 0, 0]); ctx.fill();
    txt(ctx, `PARTIE ${String(n).padStart(2, "0")}`, -160, -200, 22, C.sable, F.mono, 600, "left");
    font(ctx, 34, 800, F.titre); ctx.fillStyle = C.blanc; ctx.textAlign = "left";
    const words = title.split(" "); let line = "", ly = -150;
    for (const w of words) { if (ctx.measureText(line + w).width > 320) { ctx.fillText(line, -160, ly); line = ""; ly += 38; } line += w + " "; }
    ctx.fillText(line, -160, ly);
    if (extra) extra();
    else {
      ctx.strokeStyle = C.filet; ctx.lineWidth = 6; ctx.lineCap = "round";
      for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(-160, -50 + i * 34); ctx.lineTo(i % 3 === 2 ? 60 : 150, -50 + i * 34); ctx.stroke(); }
      ctx.strokeStyle = C.terra; ctx.lineWidth = 3; ctx.strokeRect(-160, 150, 140, 60); ctx.strokeRect(-10, 150, 160, 60);
    }
  });
}
function ebook6(ctx, lt, s, video, assets) {
  const t11 = at(s, "11", 1.3), t35 = at(s, "35", 2.1), t21 = at(s, "21", 3.2), tPr = at(s, "prise", 4.6), tSch = at(s, "schemas", 8.2), tCas = at(s, "pratiques*", 8.9);
  kicker(ctx, "01 · LE GUIDE", 300, seg(lt, 0, 0.3));
  rich(ctx, "Chaque décision,\n*expliquée*.", PCX, 350, { size: 80, t: lt, start: 0.1, stagger: 0.07 });
  const kb = easeInOut(seg(lt, tPr - 0.3, tPr + 0.3));
  const bx = lerp(PCX, 300, kb), bs = lerp(0.66, 0.52, kb);
  const spin = easeOut(seg(lt, 0, 0.7));
  ctx.save(); ctx.translate(bx, 830 + Math.sin(lt * 2.4) * 8); ctx.scale(Math.max(0.02, Math.abs(Math.cos((1 - spin) * Math.PI * 1.5))), 1);
  drawBook(ctx, 0, 0, bs, assets, lerp(-0.04, -0.08, kb));
  ctx.restore();
  // vraies pages de l'ebook qui défilent (une par partie), puis plans et projet commenté
  if (lt > tPr - 0.1) {
    const PG = [7, 22, 33, 49, 67, 99, 103, 130, 162, 174, 192];
    const cyc = clamp((lt - tPr) / Math.max(0.5, tSch - tPr - 0.2));
    const n = Math.min(11, 1 + Math.floor(cyc * 11));
    const k0 = seg(lt, tPr - 0.1, tPr + 0.2) * 0.999 + 0.001;
    if (lt < tSch) {
      // la page précédente reste dessous, légèrement tournée
      if (n > 1) pageCard(ctx, assets.pages?.[PG[n - 2]], 712, 838, 1, 0.05, 1);
      const kf = easeOut(seg(lt, tPr + (n - 1) / 11 * (tSch - tPr - 0.2), tPr + (n - 1) / 11 * (tSch - tPr - 0.2) + 0.15));
      ctx.save(); ctx.translate(lerp(160, 0, n > 1 ? kf : 1), 0);
      pageCard(ctx, assets.pages?.[PG[n - 1]], 700, 830, k0, -0.02, 1, `PARTIE ${String(n).padStart(2, "0")}`);
      ctx.restore();
    } else if (lt < tCas) {
      pageCard(ctx, assets.pages?.[103], 700, 830, seg(lt, tSch - 0.05, tSch + 0.2) * 0.999 + 0.001, -0.02, 1, "SCHÉMAS COTÉS");
    } else {
      pageCard(ctx, assets.pages?.[103], 712, 838, 1, 0.05, 1);
      pageCard(ctx, assets.pages?.[174], 700, 830, seg(lt, tCas - 0.05, tCas + 0.2) * 0.999 + 0.001, -0.02, 1, "4 PROJETS COMMENTÉS");
    }
  }
  // compteurs
  [[t11, 11, "PARTIES"], [t35, 35, "CHAPITRES"], [t21, 21, "FICHES"]].forEach(([t0, v, l], i) => {
    const x = PCX + (i - 1) * 290, k = seg(lt, t0 - 0.15, t0 + 0.15);
    pop(ctx, k, x, 1190, () => {
      const n = Math.round(lerp(0, v, easeOut(seg(lt, t0 - 0.15, t0 + 0.35))));
      txt(ctx, String(n), 0, 0, 110, C.terra, F.titre, 800);
      txt(ctx, l, 0, 72, 26, C.encre, F.mono, 600);
    });
  });
}

// ---------------------------------------------------------------- 3. un exemple (formateur)
function tip6(ctx, lt, s) {
  const t3 = at(s, "3", 2.0), tP = at(s, "petite", 4.2);
  kicker(ctx, "ASTUCE DU GUIDE · PARTIE 2", 300, seg(lt, 0, 0.3), C.canard);
  rich(ctx, "Mesure à *3 hauteurs*,\ngarde la *plus petite*.", PCX, 350, { size: 70, t: lt, start: 0.1, stagger: 0.06 });
  const fake = { words: [{ text: "sol", s: t3 + 0.2 }, { text: "mi-hauteur", s: t3 + 0.45 }, { text: "plafond", s: t3 + 0.7 }, { text: "petite", s: tP }, { text: "jamais", s: 99 }] };
  ctx.save(); ctx.translate(PCX, 930); ctx.scale(0.98, 0.98);
  planCard(ctx, "ÉLÉVATION · MUR 1", seg(lt, 0, 0.25));
  wall3(ctx, lt, lt < tP ? "measure" : "pick", fake);
  ctx.restore();
}

// ---------------------------------------------------------------- 4–5. l'Atelier dans un téléphone
function phone(ctx, x, y, k, tab, screen, sz = 1) {
  const w = 470, h = 860, e = back(clamp(k));
  if (k <= 0) return;
  ctx.save(); ctx.translate(x, y + (1 - clamp(k)) * 700); ctx.scale(lerp(0.8, 1, e) * sz, lerp(0.8, 1, e) * sz);
  ctx.fillStyle = "rgba(30,37,40,0.22)"; rr(ctx, -w / 2 + 14, -h / 2 + 22, w, h, 62); ctx.fill();
  ctx.fillStyle = C.encre; rr(ctx, -w / 2, -h / 2, w, h, 62); ctx.fill();
  const sx = -w / 2 + 16, sy = -h / 2 + 16, sw = w - 32, sh = h - 32;
  ctx.fillStyle = C.sable; rr(ctx, sx, sy, sw, sh, 48); ctx.fill();
  ctx.save(); rr(ctx, sx, sy, sw, sh, 48); ctx.clip();
  ctx.fillStyle = C.encre; rr(ctx, -64, sy + 14, 128, 28, 14); ctx.fill();
  logoMark(ctx, sx + 52, sy + 90, 0.32);
  txt(ctx, "L'Atelier", sx + 82, sy + 90, 30, C.encre, F.titre, 800, "left");
  const tabs = ["Plan 2D", "Élévations", "3D", "Devis"];
  let tx = sx + 22;
  font(ctx, 20, 700, F.texte);
  tabs.forEach((t) => {
    const tw = ctx.measureText(t).width + 26;
    ctx.fillStyle = t === tab ? C.encre : "rgba(30,37,40,0.08)"; rr(ctx, tx, sy + 128, tw, 40, 20); ctx.fill();
    ctx.fillStyle = t === tab ? C.sable : C.gris; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(t, tx + tw / 2, sy + 149);
    tx += tw + 8;
  });
  ctx.fillStyle = C.blanc; rr(ctx, sx + 16, sy + 186, sw - 32, sh - 210, 26); ctx.fill();
  ctx.translate(0, sy + 186 + (sh - 210) / 2);
  screen(sw - 32, sh - 210);
  ctx.restore(); ctx.restore();
}
function roomPlan(ctx, lt, s, o) {
  const W2 = 180, H2 = 150, d = 62;
  const kr = o.kRoom;
  ctx.strokeStyle = C.encre; ctx.lineWidth = 10;
  polyline(ctx, [[-W2, -H2], [W2, -H2], [W2, H2], [-W2, H2], [-W2, -H2]], kr);
  const n1 = Math.round(lerp(0, 3500, easeOut(o.kDim))), n2 = Math.round(lerp(0, 2900, easeOut(o.kDim)));
  dim(ctx, -W2, -H2 - 34, W2, -H2 - 34, mm(n1), o.kDim, { color: C.terra, size: 26, tick: 9 });
  dim(ctx, -W2 - 30, -H2, -W2 - 30, H2, mm(n2), o.kDim, { color: C.terra, size: 24, tick: 9 });
  const run = (x, y, w, h, k, vert) => {
    if (k <= 0) return;
    ctx.save(); ctx.globalAlpha *= clamp(k * 2);
    const sc = back(k); ctx.translate(x + w / 2, y + h / 2); ctx.scale(sc, sc); ctx.translate(-w / 2, -h / 2);
    ctx.fillStyle = C.meuble; ctx.strokeStyle = C.encre; ctx.lineWidth = 2.5; ctx.fillRect(0, 0, w, h); ctx.strokeRect(0, 0, w, h);
    const L = vert ? h : w; for (let i = 62; i < L - 10; i += 62) { ctx.beginPath(); if (vert) { ctx.moveTo(0, i); ctx.lineTo(w, i); } else { ctx.moveTo(i, 0); ctx.lineTo(i, h); } ctx.stroke(); }
    ctx.restore();
  };
  const [kI, kL, kU, kIl] = o.k;
  run(-W2 + 5, -H2 + 5, 2 * W2 - 10, d, kI, false);
  run(-W2 + 5, -H2 + 5 + d, d, 2 * H2 - 10 - d - 40, kL, true);
  run(W2 - 5 - d, -H2 + 5 + d, d, 2 * H2 - 10 - d - 40, kU, true);
  run(-62, 30, 124, 62, kIl, false);
  if (o.door) { ctx.fillStyle = C.blanc; ctx.fillRect(40, H2 - 6, 100, 12); swing(ctx, 140, H2, 100, Math.PI, Math.PI * 1.5); }
}
function atelier6(ctx, lt, s) {
  const tO = at(s, "ordinateur*", 4.0), tPi = at(s, "piece", 5.2), tMm = at(s, "millimetre*", 5.6), tIm = at(s, "implantation", 7.0);
  const tI = at(s, "i", 8.0), tL = at(s, "l", 8.7), tU = at(s, "u", 9.4), tIl = at(s, "ilot*", 10.2);
  kicker(ctx, "02 · L'ATELIER", 300, seg(lt, 0, 0.3), C.canard);
  rich(ctx, "Ton *bureau d'études*", PCX, 345, { size: 76, t: lt, start: 0.1, stagger: 0.07 });
  // ordinateur derrière le téléphone
  const ko = seg(lt, tO - 0.3, tO + 0.2) * (1 - seg(lt, tPi - 0.4, tPi));
  pop(ctx, ko, PCX, 760, () => {
    ctx.fillStyle = C.encre; rr(ctx, -400, -230, 800, 470, 24); ctx.fill();
    ctx.fillStyle = C.blanc; rr(ctx, -380, -210, 760, 430, 12); ctx.fill();
    ctx.save(); ctx.translate(0, 10); ctx.scale(0.9, 0.9); roomPlan(ctx, lt, s, { kRoom: 1, kDim: 1, k: [1, 1, 0, 1], door: true }); ctx.restore();
    ctx.fillStyle = "#3A4245"; ctx.beginPath(); ctx.moveTo(-470, 250); ctx.lineTo(470, 250); ctx.lineTo(440, 280); ctx.lineTo(-440, 280); ctx.closePath(); ctx.fill();
  });
  const kp = seg(lt, 0.1, 0.6) * (1 - ko * 0.0);
  ctx.save(); if (ko > 0) { ctx.translate(260 * ko, 120 * ko); ctx.scale(1 - 0.35 * ko, 1 - 0.35 * ko); }
  phone(ctx, PCX, 905, kp, "Plan 2D", (sw, sh) => {
    roomPlan(ctx, lt, s, { kRoom: seg(lt, tPi - 0.2, tPi + 0.4), kDim: seg(lt, tMm - 0.1, tMm + 0.6), door: lt > tPi + 0.4,
      k: [seg(lt, tI - 0.1, tI + 0.3), seg(lt, tL - 0.1, tL + 0.3), seg(lt, tU - 0.1, tU + 0.3), seg(lt, tIl - 0.1, tIl + 0.3)] });
    ["I", "L", "U", "ÎLOT"].forEach((c, i) => {
      const ti = [tI, tL, tU, tIl][i], on = lt > ti - 0.1;
      const x = -150 + i * (i === 3 ? 92 : 92);
      pop(ctx, seg(lt, tIm, tIm + 0.3), x + (i === 3 ? 22 : 0), 250, () => pill(ctx, 0, 0, c, { size: 30, bg: on ? C.terra : "rgba(30,37,40,0.12)", fg: on ? C.blanc : C.gris }));
    });
  }, 0.92);
  ctx.restore();
}
function elev6(ctx, lt, s) {
  const tMe = at(s, "meubles", 0.6), tFi = at(s, "fileurs*", 1.2), tDe = at(s, "dessine", 2.0), tCo = at(s, "cote", 2.7), tAu = at(s, "automatiquement*", 3.4);
  kicker(ctx, "02 · L'ATELIER", 300, 1, C.canard);
  rich(ctx, "Chaque mur *coté*\ntout seul", PCX, 345, { size: 72, t: lt, start: 0.05, stagger: 0.06 });
  phone(ctx, PCX, 930, 1, "Élévations", () => {
    const floor = 150, top = 30, mods = [[-190, -100], [-100, -10], [-10, 110], [110, 168]];
    ctx.strokeStyle = C.encre; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-200, floor); ctx.lineTo(200, floor); ctx.stroke();
    mods.forEach(([x1, x2], i) => {
      const k = seg(lt, tMe - 0.2 + i * 0.12, tMe + 0.15 + i * 0.12);
      if (k <= 0) return;
      ctx.save(); ctx.globalAlpha *= clamp(k * 2); ctx.translate(0, (1 - back(k)) * -160);
      counter(ctx, x1, x2, top, floor, { n: x2 - x1 > 100 ? 2 : 1 }); ctx.restore();
    });
    const kf = easeOut(seg(lt, tFi - 0.1, tFi + 0.3));
    if (kf > 0) { ctx.save(); ctx.translate(0, (1 - kf) * -200); ctx.fillStyle = C.terraClair; ctx.strokeStyle = C.terra; ctx.lineWidth = 3; ctx.fillRect(170, top + 16, 22, floor - top - 38); ctx.strokeRect(170, top + 16, 22, floor - top - 38); ctx.restore();
      pop(ctx, seg(lt, tFi, tFi + 0.3), 150, -40, () => pill(ctx, 0, 0, "FILEUR", { size: 20, bg: C.terra })); }
    // meubles hauts au trait
    ctx.strokeStyle = C.encre; ctx.lineWidth = 3;
    [[-190, -70], [-70, 50], [80, 192]].forEach(([x1, x2], i) => { const p = seg(lt, tDe + i * 0.15, tDe + 0.4 + i * 0.15); polyline(ctx, [[x1, -170], [x2, -170], [x2, -80], [x1, -80], [x1, -170]], p); });
    // cotes en chaîne
    const kc = seg(lt, tCo - 0.1, tCo + 0.5);
    [[-190, -100, "600"], [-100, -10, "600"], [-10, 110, "800"], [110, 168, "400"], [170, 192, "150"]].forEach(([a, b, l], i) => dim(ctx, a, 195, b, 195, l, seg(kc, i * 0.12, i * 0.12 + 0.6), { color: C.terra, size: 19, tick: 7 }));
    dim(ctx, 208, top, 208, floor, "900", kc, { color: C.gris, size: 18, tick: 7 });
    pop(ctx, seg(lt, tAu, tAu + 0.3), 0, -250, () => pill(ctx, 0, 0, "COTÉ AUTOMATIQUEMENT ✓", { size: 22, bg: C.vert }));
  }, 0.88);
}

// ---------------------------------------------------------------- 6. la 3D (isométrique)
function iso3D(ctx, lt, t0, span) {
  const S = 0.128, c30 = Math.cos(Math.PI / 6);
  const P = (x, y, z) => [(x - y - 300) * c30 * S, ((x + y) * 0.5 - z - 900) * S];
  const face = (pts, fill) => { ctx.fillStyle = fill; ctx.beginPath(); pts.forEach((p, i) => { const [a, b] = P(...p); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.closePath(); ctx.fill(); ctx.stroke(); };
  const box = (x0, y0, z0, dx, dy, dz, cols, k = 1, deco) => {
    if (k <= 0) return;
    const x1 = x0 + dx, y1 = y0 + dy, z1 = z0 + dz * back(clamp(k));
    ctx.save(); ctx.globalAlpha *= clamp(k * 3);
    face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], cols[1]);
    face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], cols[2]);
    face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], cols[0]);
    if (deco && k >= 1) deco(P);
    ctx.restore();
  };
  ctx.strokeStyle = "rgba(30,37,40,0.45)"; ctx.lineWidth = 1.5; ctx.lineJoin = "round";
  const MEUBLE = ["#FFFFFF", "#F1ECE4", "#DCD5CA"], BOIS = ["#DDB98E", "#C9A27A", "#B08760"], MUR = ["#D9D3C9", "#EEE9E2", "#E3DDD4"], NOIR = ["#4A5357", "#2E3538", "#262C2F"];
  const k = (i) => seg(lt, t0 + i * span, t0 + i * span + 0.35);
  // sol + murs
  ctx.save(); ctx.globalAlpha *= seg(lt, t0 - 0.4, t0);
  face([[0, 0, 0], [3500, 0, 0], [3500, 2900, 0], [0, 2900, 0]], "#E8D2AE");
  ctx.strokeStyle = "rgba(150,110,60,0.25)"; for (let y = 200; y < 2900; y += 220) { const [a, b] = P(0, y, 0), [c, d] = P(3500, y, 0); ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); }
  ctx.strokeStyle = "rgba(30,37,40,0.45)";
  box(0, -120, 0, 3500, 120, 2400, MUR); box(-120, -120, 0, 120, 3020, 2400, MUR);
  ctx.restore();
  const handle = (x, y, z) => (P) => { const [a, b] = P(x, y, z), [c, d] = P(x + 140, y, z); ctx.save(); ctx.strokeStyle = C.encre; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); ctx.restore(); };
  let i = 0;
  // meubles bas du mur du fond
  for (const [x, w] of [[0, 600], [600, 600], [1200, 600], [1800, 600], [2400, 500]]) box(x, 0, 0, w, 580, 860, MEUBLE, k(i++), handle(x + w / 2 - 70, 580, 780));
  box(0, 600, 0, 580, 600, 860, MEUBLE, k(i++)); box(0, 1200, 0, 580, 600, 860, MEUBLE, k(i++)); box(0, 1800, 0, 580, 500, 860, MEUBLE, k(i++));
  box(2900, 0, 0, 600, 620, 2200, MEUBLE, k(i++), handle(2950, 620, 1300));
  // plans de travail
  box(0, 0, 860, 2900, 620, 40, BOIS, k(i), (P) => { // plaque
    ctx.fillStyle = "#1E2528"; ctx.beginPath(); [[1250, 80], [1850, 80], [1850, 520], [1250, 520]].forEach(([x, y], j) => { const [a, b] = P(x, y, 900); j ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.closePath(); ctx.fill(); });
  box(0, 620, 860, 620, 1700, 40, BOIS, k(i++), (P) => { // évier
    ctx.fillStyle = "#AEB5B8"; ctx.beginPath(); [[90, 1250], [520, 1250], [520, 1800], [90, 1800]].forEach(([x, y], j) => { const [a, b] = P(x, y, 900); j ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.closePath(); ctx.fill(); });
  // meubles hauts + hotte
  box(0, 0, 1450, 1200, 350, 700, MEUBLE, k(i++)); box(1900, 0, 1450, 1000, 350, 700, MEUBLE, k(i++));
  box(1400, 0, 1650, 400, 250, 750, NOIR, k(i)); box(1250, 0, 1550, 700, 500, 110, NOIR, k(i++));
  // îlot
  box(1400, 1750, 0, 1300, 600, 860, MEUBLE, k(i)); box(1360, 1710, 860, 1380, 680, 40, BOIS, k(i++));
  return i;
}
function d3_6(ctx, lt, s) {
  const tE = at(s, "euro*", 3.6);
  kicker(ctx, "02 · L'ATELIER", 300, 1, C.canard);
  rich(ctx, "Ta cuisine en *3D*,\navant de dépenser", PCX, 345, { size: 72, t: lt, start: 0.05, stagger: 0.06 });
  const z = 1 + 0.06 * seg(lt, 0, 5);
  ctx.save(); ctx.translate(PCX, 975); ctx.scale(z * 0.9, z * 0.9);
  iso3D(ctx, lt, 0.3, 0.16);
  ctx.restore();
  pop(ctx, seg(lt, tE - 0.2, tE + 0.15), PCX, 1240, () => { ctx.rotate(-0.04); pill(ctx, 0, 0, "AVANT DE DÉPENSER 1 €", { size: 36, bg: C.terra }); });
}

// ---------------------------------------------------------------- 7. réaliser : dossier, devis, budget, planning
function card6(ctx, x, y, rot, k, tag, title, body) {
  if (k <= 0) return;
  const e = back(clamp(k));
  ctx.save(); ctx.translate(lerp(x + 900, x, e), y); ctx.rotate(lerp(0.3, rot, e));
  ctx.fillStyle = "rgba(30,37,40,0.15)"; rr(ctx, -306, -146, 620, 300, 26); ctx.fill();
  ctx.fillStyle = C.blanc; rr(ctx, -310, -150, 620, 300, 26); ctx.fill();
  txt(ctx, tag, -280, -118, 20, C.terra, F.mono, 700, "left");
  txt(ctx, title, -280, -82, 36, C.encre, F.titre, 800, "left");
  body();
  ctx.restore();
}
function realiser6(ctx, lt, s) {
  const tD = at(s, "dossier", 0.8), tDv = at(s, "devis", 2.6), tB = at(s, "budget", 4.2), tPl = at(s, "planning*", 4.9);
  kicker(ctx, "03 · RÉALISER", 300, seg(lt, 0, 0.3));
  rich(ctx, "Du plan au *chantier*", PCX, 345, { size: 76, t: lt, start: 0.05, stagger: 0.07 });
  card6(ctx, PCX - 20, 600, -0.04, seg(lt, tD - 0.3, tD + 0.2), "PDF · À IMPRIMER", "Dossier pour les cuisinistes", () => {
    ctx.strokeStyle = C.encre; ctx.lineWidth = 3; ctx.strokeRect(-280, -45, 240, 170);
    ctx.fillStyle = C.meuble; ctx.fillRect(-280, -45, 240, 40); ctx.fillRect(-280, -5, 40, 130); ctx.strokeRect(-280, -45, 240, 40); ctx.strokeRect(-280, -5, 40, 130);
    ctx.strokeStyle = C.filet; ctx.lineWidth = 8; ctx.lineCap = "round";
    for (let j = 0; j < 5; j++) { ctx.beginPath(); ctx.moveTo(-10, -40 + j * 38); ctx.lineTo(j % 2 ? 200 : 270, -40 + j * 38); ctx.stroke(); }
  });
  card6(ctx, PCX + 10, 890, 0.03, seg(lt, tDv - 0.3, tDv + 0.2), "EXEMPLE", "Devis comparés ligne à ligne", () => {
    const rows = [["Meubles", "✓", "✓"], ["Plan de travail", "✓", "✓"], ["Pose", "✓", "—"], ["Évacuation", "—", "✓"]];
    txt(ctx, "A", 110, -82, 24, C.gris, F.mono, 700); txt(ctx, "B", 220, -82, 24, C.gris, F.mono, 700);
    rows.forEach(([l, a, b], j) => {
      const y = -18 + j * 36, kk = seg(lt, tDv + 0.2 + j * 0.15, tDv + 0.4 + j * 0.15);
      fade(ctx, kk, () => {
        if (a !== b) { ctx.fillStyle = "rgba(210,96,58,0.14)"; ctx.fillRect(-290, y - 18, 580, 36); }
        txt(ctx, l, -280, y, 24, C.encre, F.texte, 700, "left");
        txt(ctx, a, 110, y, 26, a === "✓" ? C.vert : C.rouge, F.texte, 800); txt(ctx, b, 220, y, 26, b === "✓" ? C.vert : C.rouge, F.texte, 800);
      });
    });
  });
  card6(ctx, PCX - 10, 1180, -0.02, seg(lt, tB - 0.3, tB + 0.2), "PRÉVU / RÉEL", "Budget et planning", () => {
    [[0.7, 0.62], [0.5, 0.58], [0.85, 0.8]].forEach(([p, r], j) => {
      const y = -40 + j * 46, kk = easeOut(seg(lt, tB + j * 0.1, tB + 0.6 + j * 0.1));
      ctx.fillStyle = C.filet; rr(ctx, -280, y - 9, 240, 18, 9); ctx.fill();
      ctx.fillStyle = r > p ? C.terra : C.canard; rr(ctx, -280, y - 9, 240 * r * kk, 18, 9); ctx.fill();
    });
    ["Dépose", "Électricité", "Pose", "Finitions"].forEach((l, j) => {
      const kk = easeOut(seg(lt, tPl - 0.1 + j * 0.1, tPl + 0.4 + j * 0.1));
      ctx.fillStyle = [C.gris, C.terra, C.canard, C.vert][j]; rr(ctx, 10 + j * 60, -50 + j * 40, 110 * kk, 26, 8); ctx.fill();
      txt(ctx, l, 0, -37 + j * 40, 18, C.gris, F.mono, 600, "right");
    });
  });
}

// ---------------------------------------------------------------- 8. l'accompagnement
function accomp6(ctx, lt, s) {
  const tR = at(s, "regard", 0.6), tA = at(s, "accompagnement", 1.9), t48 = at(s, "48", 4.2);
  kicker(ctx, "04 · L'ACCOMPAGNEMENT", 300, seg(lt, 0, 0.3), C.encre);
  rich(ctx, "Un *regard en plus*\nsur ton projet", PCX, 345, { size: 72, t: lt, start: 0.05, stagger: 0.06 });
  // plan du projet, annoté
  ctx.save(); ctx.translate(PCX, 780); ctx.scale(0.95, 0.95);
  pop(ctx, seg(lt, 0, 0.4), 0, 0, () => {
    ctx.fillStyle = C.blanc; rr(ctx, -300, -210, 600, 420, 26); ctx.fill();
    roomPlan(ctx, lt, s, { kRoom: 1, kDim: 1, k: [1, 1, 0, 1], door: true });
  });
  const kc = seg(lt, tR, tR + 0.4);
  if (kc > 0) {
    ctx.save(); ctx.strokeStyle = C.terra; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(-50, 60, 92, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * kc); ctx.stroke(); ctx.restore();
  }
  ctx.restore();
  // bulles (exemple d'échange)
  pop(ctx, seg(lt, tR + 0.2, tR + 0.5), PCX + 130, 1060, () => {
    font(ctx, 32, 700, F.texte); const t = "Mon îlot passe ?", w = ctx.measureText(t).width + 50;
    ctx.fillStyle = C.encre; rr(ctx, -w / 2, -36, w, 72, 36); ctx.fill(); ctx.fillStyle = C.sable; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(t, 0, 2);
  });
  pop(ctx, seg(lt, tA, tA + 0.3), PCX - 90, 1160, () => {
    font(ctx, 30, 700, F.texte); const t = "Garde 900 mm de passage autour.", w = ctx.measureText(t).width + 50;
    ctx.fillStyle = C.terra; rr(ctx, -w / 2, -36, w, 72, 36); ctx.fill(); ctx.fillStyle = C.blanc; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(t, 0, 2);
  });
  txt(ctx, "EXEMPLE", PCX + 330, 1110, 18, C.gris, F.mono, 600);
  // horloge 48 h
  pop(ctx, seg(lt, t48 - 0.2, t48 + 0.2), PCX, 1250, () => {
    ctx.fillStyle = C.blanc; rr(ctx, -210, -40, 420, 80, 40); ctx.fill();
    ctx.strokeStyle = C.encre; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(-160, 0, 24, 0, Math.PI * 2); ctx.stroke();
    const a = lt * 8; ctx.beginPath(); ctx.moveTo(-160, 0); ctx.lineTo(-160 + Math.cos(a) * 16, Math.sin(a) * 16); ctx.moveTo(-160, 0); ctx.lineTo(-160, -12); ctx.stroke();
    txt(ctx, "Réponse sous 48 h ouvrées", 20, 2, 26, C.encre, F.texte, 700);
  });
}

// ---------------------------------------------------------------- 9. récap
function recap6(ctx, lt, s) {
  darkBg(ctx, lt);
  const ts = [at(s, "apprendre*", 0.1), at(s, "concevoir*", 0.8), at(s, "realiser*", 1.6)];
  const words = ["APPRENDRE", "CONCEVOIR", "RÉALISER"], subs = ["LE GUIDE", "L'ATELIER", "L'ATELIER + L'ACCOMPAGNEMENT"];
  ctx.save();
  ts.forEach((t0) => shakeAt(ctx, lt, t0 + 0.08, 16, 0.25));
  ts.forEach((t0, i) => {
    const k = seg(lt, t0 - 0.05, t0 + 0.2);
    if (k <= 0) return;
    const y = 640 + i * 250, z = lerp(2.4, 1, easeOut(k));
    ctx.save(); ctx.globalAlpha *= clamp(k * 3); ctx.translate(PCX, y); ctx.scale(z, z);
    txt(ctx, words[i], 0, 0, 124, i === 1 ? C.terra : C.sable, F.titre, 800);
    ctx.restore();
    fade(ctx, seg(lt, t0 + 0.15, t0 + 0.4), () => { ctx.fillStyle = C.terra; ctx.fillRect(PCX - 330 * seg(lt, t0 + 0.15, t0 + 0.45), y + 74, 660 * seg(lt, t0 + 0.15, t0 + 0.45), 6); txt(ctx, subs[i], PCX, y + 112, 26, "rgba(243,238,230,0.75)", F.mono, 600); });
  });
  ctx.restore();
  ts.forEach((t0) => flash(ctx, lt, t0 + 0.05, "rgba(210,96,58,0.25)", 0.2));
}

// ---------------------------------------------------------------- 10. appel à l'action
function cta6(ctx, lt, s, video, assets) {
  darkBg(ctx, lt);
  photoBg(ctx, lt, assets, 0, 0.8);
  const tG = at(s, "gratuit", 0.6), tL = at(s, "lien", 1.9);
  rich(ctx, "L'Atelier est [gratuit]\npendant la bêta", PCX, 300, { size: 82, color: C.sable, t: lt, start: Math.max(0, tG - 0.5), stagger: 0.07 });
  ctx.save(); ctx.globalAlpha *= seg(lt, 0, 0.4);
  drawBook(ctx, 330, 830 + Math.sin(lt * 2.4) * 8, 0.5, assets, -0.08);
  ctx.restore();
  ctx.save(); ctx.translate(690, 860); ctx.scale(0.6, 0.6); ctx.rotate(0.05);
  phone(ctx, 0, 0, seg(lt, 0.1, 0.6), "3D", () => { ctx.scale(0.45, 0.45); iso3D(ctx, 99, 0, 0); });
  ctx.restore();
  const k = seg(lt, tL - 0.4, tL - 0.1), pz = 1 + 0.06 * beat(s, lt) * (lt > tL ? 1 : 0);
  pop(ctx, k, PCX, 1210, () => {
    ctx.scale(pz, pz); ctx.fillStyle = C.terra; rr(ctx, -310, -72, 620, 144, 72); ctx.fill();
    font(ctx, 72, 800, F.titre); ctx.fillStyle = C.blanc; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(BRAND.ctaButton, 0, 4);
  });
  const b = 10 * Math.sin(lt * 6);
  arrow(ctx, [[PCX + 330, 1170], [PCX + 410 + b, 1100], [PCX + 440 + b, 1030 - b]], seg(lt, tL, tL + 0.4), C.sable, 10);
}

const V6 = {
  id: 6, slug: "06-pub-ma-cuisine-de-a-a-z", title: "Ma cuisine de A à Z : le guide, l'Atelier, l'accompagnement",
  transition: "punch",
  scenes: [
    { kind: "free", dark: true, noSubs: true, dur: 1, lead: 0.15, draw: hook6,
      sfxAt: [["centaines", "hit"], ["cote", "tick"], ["fausse", "buzz"], ["rien", "whoosh", -0.2], ["rien", "stamp", 0.25]] },
    { kind: "free", dark: true, noSubs: true, dur: 1, draw: reveal6, sfxAt: [["ma", "hit"], ["z*", "ding"]] },
    { kind: "free", dur: 1, draw: ebook6, sfxAt: [["11", "pop"], ["35", "pop"], ["21", "pop"], ["prise", "whoosh"], ["schemas", "pop"], ["pratiques*", "pop"]] },
    { kind: "free", dur: 1, draw: tip6, sfxAt: [["3", "tick", 0.2], ["3", "tick", 0.45], ["3", "tick", 0.7], ["petite", "ding", 0.3]] },
    { kind: "free", dur: 1, draw: atelier6, sfxAt: [["ordinateur*", "whoosh", -0.3], ["piece", "pop"], ["i", "pop"], ["l", "pop"], ["u", "pop"], ["ilot*", "ding"]] },
    { kind: "free", dur: 1, draw: elev6, sfxAt: [["meubles", "pop"], ["fileurs*", "pop"], ["cote", "tick"], ["automatiquement*", "ding"]] },
    { kind: "free", dur: 1, draw: d3_6, sfxAt: [["decouvres*", "whoosh"], ["euro*", "stamp"]] },
    { kind: "free", dur: 1, draw: realiser6, sfxAt: [["dossier", "whoosh"], ["devis", "whoosh"], ["budget", "whoosh"]] },
    { kind: "free", dur: 1, draw: accomp6, sfxAt: [["regard", "pop"], ["accompagnement", "pop"], ["48", "ding"]] },
    { kind: "free", dark: true, noSubs: true, dur: 1, tail: 0.1, draw: recap6, sfxAt: [["apprendre*", "hit"], ["concevoir*", "hit"], ["realiser*", "hit"]] },
    { kind: "free", dark: true, dur: 2.6, tail: 1.3, draw: cta6, sfxAt: [["gratuit", "stamp"], ["lien", "ding"]] },
  ],
};

export const VIDEOS = [V1, V2, V3, V4, V5, V6];

// Calcule les instants de début et la durée totale
for (const v of VIDEOS) {
  let t = 0;
  for (const s of v.scenes) { s.start = t; s.end = t + s.dur; t += s.dur; }
  v.duration = t;
}
