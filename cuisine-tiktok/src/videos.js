// Les 5 vidéos : textes et illustrations animées. Contenus tirés de l'ebook « Ma cuisine de A à Z »
// (chapitres 4, 7, 25, 31 et les erreurs de la conclusion). Coordonnées des illustrations centrées sur (0, 0),
// zone utile d'environ ±420 × ±300 px.
import { C, F, at, swing, arrow, check, clamp, cross, dim, easeIn, easeInOut, easeOut, font, hatch, lerp, level, mm, pill, pointOn, polyline, pop, rr, screw, seg } from "./engine.js";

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

export const VIDEOS = [V1, V2, V3, V4, V5];

// Calcule les instants de début et la durée totale
for (const v of VIDEOS) {
  let t = 0;
  for (const s of v.scenes) { s.start = t; s.end = t + s.dur; t += s.dur; }
  v.duration = t;
}
