"use client";
// La carte de fidélité comme un objet : recto, verso, tranche, lumière. Toucher la retourne, glisser l'incline.
import "./loyalty.css";
import { Check, Gift } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import { cx } from "@/components/ui";
import { cardNumber, eur, palette, progress, type Business, type CardFace, type ProgramFace } from "./model";
import type { Quality } from "./quality";

const SLICES = [-3, -2, -1, 0, 1, 2, 3];
type Props = { business: Business; program: ProgramFace; card: CardFace };

function Pattern({ kind }: { kind: ProgramFace["card_pattern"] }) {
  if (kind === "aucun") return null;
  if (kind === "lignes") return (
    <svg className="lc-pattern" viewBox="0 0 400 252" preserveAspectRatio="xMidYMid slice" aria-hidden fill="none" stroke="currentColor">
      {Array.from({ length: 15 }, (_, i) => <path key={i} d={`M${170 + i * 17} 252C${250 + i * 15} 180 ${230 + i * 19} 90 ${330 + i * 15} 0`} strokeWidth="1.6" />)}
    </svg>
  );
  // « Le fil » Veanio, agrandi et coupé par le bord.
  return (
    <svg className="lc-pattern" viewBox="0 0 400 252" preserveAspectRatio="xMidYMid slice" aria-hidden fill="none" stroke="currentColor" strokeWidth="24" strokeLinecap="round">
      <path d="M178 236C262 236 244 78 334 78" /><circle cx="388" cy="78" r="54" /><circle cx="178" cy="236" r="30" fill="currentColor" stroke="none" />
    </svg>
  );
}

function Material({ pattern }: { pattern: ProgramFace["card_pattern"] }) {
  return <><span className="lc-mat" /><span className="lc-tex" /><Pattern kind={pattern} /><span className="lc-light" /><span className="lc-shade" /><span className="lc-rim" /></>;
}

export function Stamps({ program, card, landing, logo }: { program: ProgramFace; card: Pick<CardFace, "stamps">; landing?: number | null; logo?: string | null }) {
  const goal = program.stamps_goal;
  if (goal > 20) return <div className="lc-bar"><i style={{ width: `${Math.min(card.stamps / goal, 1) * 100}%` }} /></div>;
  const cols = goal <= 6 ? goal : Math.ceil(goal / 2);
  const size = Math.min(goal <= 4 ? 15.5 : goal <= 6 ? 12.8 : 10.6, (88 - (cols - 1) * 1.9) / cols);
  return (
    <div className="lc-stamps" style={{ gridTemplateColumns: `repeat(${cols}, ${size}cqw)`, "--st": `${size}cqw` } as CSSProperties}>
      {Array.from({ length: goal }, (_, i) => {
        const on = i < card.stamps;
        return (
          <span key={i} className={cx("lc-stamp", on && landing === i && "lc-landing")}>
            {i === goal - 1 ? <Gift aria-hidden strokeWidth={2} /> : i + 1}
            {on && <span className="lc-ink-stamp">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {logo ? <img src={logo} alt="" draggable={false} /> : i === goal - 1 ? <Gift aria-hidden /> : <Check aria-hidden />}
            </span>}
          </span>
        );
      })}
    </div>
  );
}

function FrontContent({ business, program, card, landing }: Props & { landing?: number | null }) {
  const p = progress(program, card);
  return (
    <div className="lc-content">
      <div className="flex items-center" style={{ gap: "3cqw" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {business.logo_url && <img src={business.logo_url} alt="" className="lc-logo" draggable={false} />}
        <div className="min-w-0"><p className="lc-name">{business.name}</p><p className="lc-title truncate">{program.card_title || "Carte de fidélité"}</p></div>
      </div>
      {program.mode === "tampons" ? <Stamps program={program} card={card} landing={landing} logo={business.logo_url} />
        : <div><p className="lc-title">Ma cagnotte</p><p className="lc-big" style={{ marginTop: "1cqw" }}>{eur(card.balance_cents)}</p></div>}
      <div className="lc-foot flex items-end justify-between" style={{ gap: "3cqw" }}>
        <span className="min-w-0 truncate font-semibold">{card.first_name}</span>
        <span className="tabular shrink-0 font-semibold">{program.mode === "cagnotte" ? `${program.percent} % crédités` : p.ready ? "Récompense prête" : `${card.stamps} / ${program.stamps_goal}`}</span>
      </div>
    </div>
  );
}

const styleOf = (business: Business, program: ProgramFace) => {
  const c = palette(business, program);
  return { vars: { "--bg": c.bg, "--deep": c.deep, "--fg": c.fg, "--edge": c.edge, "--rim": c.rim } as CSSProperties, cls: cx(`lc-${program.card_finish ?? "mat"}`, c.light && "lc-ink") };
};

/** Carte posée à plat (liste « Mes cartes », inscription) : même recto, sans mouvement. */
export function CardFlat(props: Props & { landing?: number | null }) {
  const { vars, cls } = styleOf(props.business, props.program);
  return (
    <div className="lc-scene"><div className={cx("lc-body lc-flat", cls)} style={{ ...vars, cursor: "inherit", touchAction: "auto", "--lx": "24%", "--ly": "0%" } as CSSProperties}>
      <div className="lc-face lc-front"><Material pattern={props.program.card_pattern ?? "fil"} /><FrontContent {...props} /></div>
    </div></div>
  );
}

export function LoyaltyCard3D({ business, program, card, qr, quality, flipped, onFlip, landing }:
  Props & { qr: ReactNode; quality: Quality; flipped: boolean; onFlip: (v: boolean) => void; landing?: number | null }) {
  const body = useRef<HTMLDivElement>(null);
  const shadow = useRef<HTMLDivElement>(null);
  const flat = quality === "eco";
  // Position, vitesse et cible de chaque axe : ressort amorti, arrêté dès que la carte est immobile.
  const m = useRef({ rx: 34, ry: -52, ty: 46, sc: 0.86, vrx: 0, vry: 0, vty: 0, vsc: 0, tx: 0, tyaw: 0, raf: 0, last: 0, drag: false });
  const turn = useRef(0);   // angle de repos courant (multiple de 180°)

  const paint = useCallback(() => {
    const s = m.current, el = body.current;
    if (!el) return;
    const yaw = (s.ry * Math.PI) / 180, facing = Math.cos(yaw);
    const set = (k: string, v: string) => el.style.setProperty(k, v);
    set("--rx", `${s.rx.toFixed(2)}deg`); set("--ry", `${s.ry.toFixed(2)}deg`); set("--ty", `${s.ty.toFixed(1)}px`); set("--sc", s.sc.toFixed(4));
    set("--lx", `${(24 + Math.sin(yaw) * Math.sign(facing || 1) * 95).toFixed(1)}%`); set("--ly", `${(s.rx * 2.2).toFixed(1)}%`);
    set("--shade", (Math.min(0.42, (1 - Math.abs(facing)) * 0.55)).toFixed(3)); set("--sheen", (0.6 + Math.min(0.4, Math.abs(Math.sin(yaw)))).toFixed(2));
    shadow.current?.style.setProperty("--shx", (0.35 + 0.65 * Math.abs(facing)).toFixed(3));
    shadow.current?.style.setProperty("--sho", Math.max(0.25, 1 - s.ty / 60).toFixed(2));
  }, []);

  const run = useCallback(() => {
    const s = m.current;
    if (s.raf) return;
    s.last = performance.now();
    const step = (now: number) => {
      const dt = Math.min((now - s.last) / 1000, 1 / 30); s.last = now;
      const spring = (x: number, v: number, to: number, k: number, d: number) => { const a = -k * (x - to) - d * v; const nv = v + a * dt; return [x + nv * dt, nv] as const; };
      if (!s.drag) { [s.rx, s.vrx] = spring(s.rx, s.vrx, s.tx, 95, 15); [s.ry, s.vry] = spring(s.ry, s.vry, s.tyaw, 82, 14.5); }
      [s.ty, s.vty] = spring(s.ty, s.vty, 0, 95, 16); [s.sc, s.vsc] = spring(s.sc, s.vsc, 1, 95, 16);
      const still = !s.drag && Math.abs(s.rx - s.tx) + Math.abs(s.ry - s.tyaw) < 0.06 && Math.abs(s.vrx) + Math.abs(s.vry) < 0.4 && Math.abs(s.ty) < 0.1;
      if (still) { s.rx = s.tx; s.ry = s.tyaw; s.ty = 0; s.sc = 1; s.raf = 0; paint(); return; }   // angle exact : textes et QR parfaitement droits
      paint(); s.raf = requestAnimationFrame(step);
    };
    s.raf = requestAnimationFrame(step);
  }, [paint]);

  useEffect(() => {
    const s = m.current;
    if (flat) { cancelAnimationFrame(s.raf); s.raf = 0; Object.assign(s, { rx: 0, ry: 0, ty: 0, sc: 1 }); paint(); return; }
    paint(); run();
    return () => { cancelAnimationFrame(s.raf); s.raf = 0; };
  }, [flat, paint, run]);

  useEffect(() => {
    const isBack = Math.abs(Math.round(turn.current / 180)) % 2 === 1;
    if (isBack !== flipped) { turn.current += flipped ? 180 : -180; m.current.tyaw = turn.current; if (!flat) run(); }
  }, [flipped, flat, run]);

  const start = useRef<{ x: number; y: number; ry: number; moved: boolean; id: number } | null>(null);
  const down = (e: React.PointerEvent) => { if (e.button) return; start.current = { x: e.clientX, y: e.clientY, ry: m.current.ry, moved: false, id: e.pointerId }; };
  const move = (e: React.PointerEvent) => {
    const st = start.current;
    if (!st || flat) return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    if (!st.moved) { if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return; st.moved = true; m.current.drag = true; try { body.current?.setPointerCapture(st.id); } catch { /* pointeur déjà relâché */ } run(); }
    m.current.ry = st.ry + dx * 0.55; m.current.rx = Math.max(-22, Math.min(22, -dy * 0.22)); m.current.vry = 0; m.current.vrx = 0;
  };
  const up = (e: React.PointerEvent, cancelled = false) => {
    const st = start.current; start.current = null; m.current.drag = false;
    if (!st) return;
    if (!st.moved) { if (!cancelled) onFlip(!flipped); return; }
    // Relâchée au-delà d'un petit quart de tour : la carte finit de se retourner, sinon elle revient.
    const dx = e.clientX - st.x, back = !cancelled && Math.abs(dx * 0.55) > 48;
    if (back) { turn.current += Math.sign(dx) * 180; m.current.tyaw = turn.current; onFlip(!flipped); }
    run();
  };

  const { vars, cls } = useMemo(() => styleOf(business, program), [business, program]);
  const pattern = program.card_pattern ?? "fil";
  const slices = quality === "premium" ? SLICES : [-2, 0, 2];
  return (
    <div className={flat ? "lc-eco" : undefined}>
      <div className="lc-scene">
        <div ref={body} role="button" tabIndex={0} aria-pressed={flipped}
          aria-label={flipped ? "Verso de la carte, avec le QR code. Toucher pour revenir au recto." : `Carte de fidélité ${business.name}. Toucher pour afficher le QR code.`}
          className={cx("lc-body", cls, flat && "lc-flat", flipped && "lc-flipped")} style={vars}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={(e) => up(e, true)}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onFlip(!flipped); } }}>
          {!flat && slices.map((z) => <span key={z} aria-hidden className="lc-slice" style={{ transform: `translateZ(${z}px)` }} />)}
          <div className="lc-face lc-front" aria-hidden={flipped}><Material pattern={pattern} /><FrontContent business={business} program={program} card={card} landing={landing} /></div>
          <div className="lc-face lc-back" aria-hidden={!flipped}>
            <Material pattern="aucun" />
            <div className="lc-content">
              <div className="lc-qr">{qr}</div>
              <div className="flex min-w-0 flex-1 flex-col justify-between">
                <div><p className="lc-title">À présenter en caisse</p><p className="lc-name" style={{ marginTop: ".8cqw" }}>{business.name}</p></div>
                <p className="lc-title" style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 3, overflow: "hidden" }}>
                  {program.mode === "tampons" ? `${program.stamps_goal} tampons = ${program.reward_label}` : `${program.percent} % de chaque achat crédité`}</p>
                <div><p className="lc-title">Carte n°</p><p className="tabular font-semibold" style={{ fontSize: "4.6cqw", lineHeight: 1.15 }}>{cardNumber(card.number)}</p></div>
              </div>
            </div>
          </div>
        </div>
      </div>
      {!flat && <div ref={shadow} aria-hidden className="lc-shadow" />}
    </div>
  );
}
