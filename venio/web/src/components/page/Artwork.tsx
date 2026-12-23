// Illustration de secours quand le professionnel n'a pas (encore) de photo : un dessin propre à son métier,
// composé à partir du numéro de sa page. Deux salons voisins n'ont jamais le même.
import { random } from "@/lib/page-design";

type P = { seed: number; vertical: string; tone?: "brand" | "paper"; className?: string };
const n = (v: number) => v.toFixed(1);

export function Artwork({ seed, vertical, tone = "brand", className }: P) {
  const r = random(seed + 101);
  const base = tone === "brand" ? "var(--brand)" : "var(--color-sunken)", ink = tone === "brand" ? "var(--brand-fg)" : "var(--brand)";
  const kit: Kit = { r, ink, accent: "var(--brand-accent)", base };
  const draw = DRAW[vertical] ?? arcs;
  return (
    <svg aria-hidden viewBox="0 0 800 800" preserveAspectRatio="xMidYMid slice" className={`pp-art ${className ?? ""}`}>
      <rect width="800" height="800" style={{ fill: base }} />
      {draw(kit)}
    </svg>
  );
}

type Kit = { r: () => number; ink: string; accent: string; base: string };
const paint = (fill: string, o = 1) => ({ fill, fillOpacity: o });

/** Coiffure : de longues mèches qui se croisent. */
function strands({ r, ink, accent }: Kit) {
  const y0 = -40 + r() * 460, bend = 60 + r() * 420, gap = 11 + r() * 12, dir = r() > 0.5 ? 1 : -1, hot = Math.floor(r() * 20) + 6;
  return <g fill="none" strokeLinecap="round" transform={dir < 0 ? "translate(800 0) scale(-1 1)" : undefined}>{Array.from({ length: 34 }, (_, i) => {
    const o = i * gap, w = 3 + r() * 12;
    return <path key={i} d={`M-60 ${n(y0 + o)}C${n(160 + o * 0.2)} ${n(y0 + o - bend)} ${n(330 + o * 0.35)} ${n(y0 + o + bend)} ${n(520 + r() * 40)} ${n(y0 + o * 0.7)}S${n(760)} ${n(y0 + o * 0.5 - bend * 0.6)} 880 ${n(y0 + o * 0.9 - 120)}`}
      style={{ stroke: i === hot || i === hot + 1 ? accent : ink, strokeOpacity: i === hot || i === hot + 1 ? 1 : 0.12 + r() * 0.34 }} strokeWidth={n(w)} />; })}</g>;
}
/** Ongles : un nuancier de vernis en éventail. */
function nails({ r, ink, accent }: Kit) {
  const count = 6 + Math.floor(r() * 5), spread = 80 + r() * 90, hot = Math.floor(r() * count), cx = 250 + r() * 300, lean = r() * 40 - 20, big = 0.85 + r() * 0.5;
  return <g>{Array.from({ length: count }, (_, i) => {
    const a = lean - spread / 2 + (spread / (count - 1)) * i;
    return <g key={i} transform={`translate(${n(cx)} 900) rotate(${n(a)}) translate(0 ${n(-470 * big)}) scale(${n(big)})`}>
      <path d="M-46 210C-52 60-50-70-34-140Q0-205 34-140C50-70 52 60 46 210Q0 240-46 210Z" style={paint(i === hot ? accent : ink, i === hot ? 1 : 0.2 + ((i * 37) % 60) / 100)} />
      <path d="M-20 120C-26 20-24-60-14-108" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="9" strokeLinecap="round" /></g>; })}</g>;
}
/** Artisans : carreaux posés, quarts de cercle et diagonales. */
function tiles({ r, ink, accent }: Kit) {
  const s = r() > 0.5 ? 160 : 200, k = 800 / s, hot = Math.floor(r() * k * k);
  return <g>{Array.from({ length: k * k }, (_, i) => {
    const x = (i % k) * s, y = Math.floor(i / k) * s, t = Math.floor(r() * 4), rot = Math.floor(r() * 4) * 90, f = paint(i === hot ? accent : ink, i === hot ? 1 : 0.12 + r() * 0.5);
    return <g key={i} transform={`translate(${x + s / 2} ${y + s / 2}) rotate(${rot}) translate(${-s / 2} ${-s / 2})`} style={f}>
      {t === 0 ? <path d={`M0 0H${s}A${s} ${s} 0 0 1 0 ${s}Z`} /> : t === 1 ? <path d={`M0 0H${s}L0 ${s}Z`} /> : t === 2 ? <path d={`M0 0H${s / 2}V${s}H0Z`} /> : <circle cx={s / 2} cy={s / 2} r={s * 0.32} />}</g>; })}</g>;
}
/** Ménage : bulles de savon. */
function bubbles({ r, ink, accent }: Kit) {
  return <g>{Array.from({ length: 22 }, (_, i) => { const R = 22 + r() * r() * 170, x = r() * 800, y = r() * 800, hot = i === 9;
    return <g key={i}><circle cx={n(x)} cy={n(y)} r={n(R)} style={{ ...paint(hot ? accent : ink, hot ? 0.9 : 0.1), stroke: ink, strokeOpacity: 0.55, strokeWidth: 3 }} />
      <path d={`M${n(x - R * 0.62)} ${n(y - R * 0.1)}A${n(R * 0.64)} ${n(R * 0.64)} 0 0 1 ${n(x - R * 0.1)} ${n(y - R * 0.62)}`} fill="none" style={{ stroke: ink, strokeOpacity: 0.8 }} strokeWidth={n(R * 0.09)} strokeLinecap="round" /></g>; })}</g>;
}
/** Enfants : cubes et formes empilés. */
function blocks({ r, ink, accent }: Kit) {
  const out = []; const s = 133.4;
  for (let c = 0; c < 6; c++) { const h = 2 + Math.floor(r() * 4);
    for (let l = 0; l < h; l++) { const x = c * s, y = 800 - (l + 1) * s, top = l === h - 1, t = top ? Math.floor(r() * 3) : 3, hot = r() > 0.8;
      out.push(<g key={`${c}-${l}`} style={paint(hot ? accent : ink, hot ? 1 : 0.22 + ((c + l * 2) % 4) * 0.17)}>
        {t === 0 ? <path d={`M${n(x)} ${n(y + s)}A${n(s / 2)} ${n(s / 2)} 0 0 1 ${n(x + s)} ${n(y + s)}Z`} /> : t === 1 ? <path d={`M${n(x)} ${n(y + s)}L${n(x + s / 2)} ${n(y + 8)}L${n(x + s)} ${n(y + s)}Z`} /> : <rect x={n(x + 3)} y={n(y + 3)} width={n(s - 6)} height={n(s - 6)} rx={t === 2 ? 60 : 12} />}</g>); } }
  return <g>{out}</g>;
}
/** Animaux : taches et empreintes. */
function paws({ r, ink, accent }: Kit) {
  return <g>{Array.from({ length: 13 }, (_, i) => { const x = r() * 760 + 20, y = r() * 760 + 20, s = 0.5 + r() * 1.5, a = r() * 90 - 45, hot = i === 5;
    return <g key={i} transform={`translate(${n(x)} ${n(y)}) rotate(${n(a)}) scale(${n(s)})`} style={paint(hot ? accent : ink, hot ? 1 : 0.14 + r() * 0.4)}>
      <path d="M0-8C24-8 46 22 40 42S14 54 0 50-34 58-40 42-24-8 0-8Z" /><ellipse cx="-42" cy="-20" rx="13" ry="19" transform="rotate(-24 -42 -20)" /><ellipse cx="-15" cy="-42" rx="13" ry="20" /><ellipse cx="15" cy="-42" rx="13" ry="20" /><ellipse cx="42" cy="-20" rx="13" ry="19" transform="rotate(24 42 -20)" /></g>; })}</g>;
}
/** Garage : pneus et cadrans. */
function wheels({ r, ink, accent }: Kit) {
  const cx = 240 + r() * 380, cy = 260 + r() * 320, spokes = 5 + Math.floor(r() * 5);
  return <g fill="none">{[430, 380, 300, 262].map((R, i) => <circle key={R} cx={n(cx)} cy={n(cy)} r={R} style={{ stroke: i === 2 ? accent : ink, strokeOpacity: i === 2 ? 1 : 0.4 }} strokeWidth={i === 0 ? 46 : 9} strokeDasharray={i === 0 ? "42 12" : undefined} />)}
    {Array.from({ length: spokes }, (_, i) => <path key={i} transform={`rotate(${n((360 / spokes) * i)} ${n(cx)} ${n(cy)})`} d={`M${n(cx - 16)} ${n(cy - 60)}L${n(cx - 34)} ${n(cy - 250)}H${n(cx + 34)}L${n(cx + 16)} ${n(cy - 60)}Z`} style={paint(ink, 0.55)} />)}
    <circle cx={n(cx)} cy={n(cy)} r="46" style={paint(accent)} /></g>;
}
/** Immobilier, déménagement : façades et fenêtres. */
function houses({ r, ink, accent }: Kit) {
  let x = -20; const out = []; let i = 0; const lit = 7 + Math.floor(r() * 20); let w0 = 0;
  while (x < 800) { const w = 110 + r() * 90, h = 260 + r() * 420, y = 800 - h, roof = r() > 0.45, wins = [];
    for (let a = 0; a < Math.floor((w - 24) / 44); a++) for (let b = 0; b < Math.floor((h - 60) / 66); b++) { w0++; wins.push(<rect key={`${a}-${b}`} x={n(x + 18 + a * 44)} y={n(y + 34 + b * 66)} width="24" height="36" style={w0 === lit ? paint(accent) : { fill: "var(--brand)", fillOpacity: 0.55 }} />); }
    out.push(<g key={i++}><path d={roof ? `M${n(x)} ${n(y)}L${n(x + w / 2)} ${n(y - 62)}L${n(x + w)} ${n(y)}V800H${n(x)}Z` : `M${n(x)} ${n(y)}H${n(x + w)}V800H${n(x)}Z`} style={paint(ink, 0.24 + r() * 0.4)} />{wins}</g>); x += w + 8; }
  return <g>{out}</g>;
}
/** Autres métiers : grands arcs superposés. */
function arcs({ r, ink, accent }: Kit) {
  const hot = Math.floor(r() * 5);
  return <g fill="none">{Array.from({ length: 5 }, (_, i) => { const cx = r() * 800, cy = 300 + r() * 500, R = 140 + r() * 260;
    return <g key={i}>{[0, 1, 2].map((k) => <circle key={k} cx={n(cx)} cy={n(cy)} r={n(R - k * 46)} style={{ stroke: i === hot && k === 1 ? accent : ink, strokeOpacity: i === hot && k === 1 ? 1 : 0.16 + i * 0.07 }} strokeWidth="26" />)}</g>; })}</g>;
}
const DRAW: Record<string, (k: Kit) => React.ReactNode> = { coiffure: strands, ongles: nails, renovation: tiles, menage: bubbles, garde_enfants: blocks, creche: blocks, pet_sitting: paws, garage: wheels, immobilier: houses, demenagement: houses };
