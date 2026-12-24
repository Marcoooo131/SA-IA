"use client";
// Gestes des boutons : maintenir pour confirmer, bouton magnétique, recherche qui s'ouvre, étiquette qui suit la souris,
// cœur liquide. Tous ont un équivalent simple au clavier et quand les animations sont réduites.
import { Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { buttonClass, type ButtonSize } from "@/components/ui/actions";
import { cx } from "@/components/ui/cx";
import { buzz, calm } from "@/lib/motion";
import { DEMO, withBase } from "@/lib/routes";

const HOLD = 900;

/** Le doigt est encore posé quand l'action part : on ignore le clic du relâchement, il tomberait sur ce qui vient d'apparaître. */
function swallow() {
  const eat = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
  const end = () => setTimeout(() => window.removeEventListener("click", eat, true), 60);
  window.addEventListener("click", eat, true);
  window.addEventListener("pointerup", end, { once: true, capture: true });
  window.addEventListener("pointercancel", end, { once: true, capture: true });
}

/** Maintenir pour confirmer. Au clavier, avec un lecteur d'écran ou en animations réduites, un appui simple suffit. */
export function HoldButton({ onConfirm, loading, disabled, size = "md", className, children }:
  { onConfirm: () => void; loading?: boolean; disabled?: boolean; size?: ButtonSize; className?: string; children: ReactNode }) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [state, setState] = useState<"rest" | "hold" | "hint">("rest");
  useEffect(() => () => clearTimeout(timer.current), []);
  const start = (e: React.PointerEvent) => {
    if (e.button || disabled || loading) return;
    clearTimeout(timer.current); buzz(); setState("hold");
    timer.current = setTimeout(() => { setState("rest"); buzz(24); swallow(); onConfirm(); }, HOLD);
  };
  const stop = () => {
    if (state !== "hold") return;
    clearTimeout(timer.current); setState("hint");
    timer.current = setTimeout(() => setState("rest"), 1600);
  };
  const text = state === "rest" ? children : state === "hold" ? "Maintenez…" : "Restez appuyé";
  const layer = "col-start-1 row-start-1 flex items-center justify-center whitespace-nowrap";
  return (
    <button type="button" disabled={disabled || loading} aria-busy={loading || undefined} data-hold={state} onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => { if (!calm()) start(e); }} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onClick={(e) => { if (e.detail === 0 || calm()) { clearTimeout(timer.current); setState("rest"); onConfirm(); } }}
      className={buttonClass("danger", size, cx("hold relative !grid touch-manipulation overflow-hidden", className))}>
      <span aria-hidden className={cx(layer, "invisible")}>{children}</span>
      <span className={layer}>{text}</span>
      <span aria-hidden className="hold-fill absolute inset-0 !col-auto !row-auto flex items-center justify-center whitespace-nowrap bg-danger text-white">{text}</span>
    </button>
  );
}

/** Bouton magnétique : il va vers la souris quand elle approche, et son texte un peu plus que lui ([data-pull]). */
export function useMagnet<T extends HTMLElement>(ref: RefObject<T | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el || calm() || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const label = el.querySelector<HTMLElement>("[data-pull]");
    let x = 0, y = 0, near = false;
    const free = () => { near = false; x = y = 0; delete el.dataset.pulled; el.style.translate = ""; if (label) label.style.translate = ""; };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect(), cx0 = r.left - x + r.width / 2, cy = r.top - y + r.height / 2, dx = e.clientX - cx0, dy = e.clientY - cy;
      if (Math.abs(dx) > r.width / 2 + 34 || Math.abs(dy) > r.height / 2 + 34) { if (near) free(); return; }
      near = true; el.dataset.pulled = "";
      x = Math.max(-16, Math.min(16, dx * 0.16)); y = Math.max(-9, Math.min(9, dy * 0.24));
      el.style.translate = `${x}px ${y}px`;
      if (label) label.style.translate = `${x * 0.7}px ${y * 0.6}px`;
    };
    // N'écoute la souris que lorsque le bouton est à l'écran.
    const io = new IntersectionObserver(([e]) => { window.removeEventListener("pointermove", move); if (e.isIntersecting) window.addEventListener("pointermove", move, { passive: true }); else free(); });
    io.observe(el);
    return () => { io.disconnect(); window.removeEventListener("pointermove", move); free(); };
  }, [ref]);
}

/** Recherche qui s'ouvre : le bouton devient un champ et envoie vers l'annuaire. Sans JavaScript, c'est un simple lien. */
export function OpenSearch({ label, size = "md", side = "right", className }: { label: string; size?: "md" | "lg"; side?: "left" | "right"; className?: string }) {
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null), link = useRef<HTMLAnchorElement>(null);
  const close = (back?: boolean) => { setOpen(false); if (back) link.current?.focus(); };
  useEffect(() => { if (open) field.current?.focus({ preventScroll: true }); }, [open]);
  const h = size === "lg" ? "h-[52px]" : "h-11";
  return (
    <div className={cx("relative", className)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget) && !field.current?.value) close(); }}>
      <Link ref={link} href="/trouver" tabIndex={open ? -1 : undefined} aria-hidden={open || undefined} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); setOpen(true); }}
        className={cx(buttonClass(size === "lg" ? "secondary" : "ghost", size), "w-full gap-1.5 whitespace-nowrap", open && "invisible")}><Search aria-hidden className="h-4 w-4" />{label}</Link>
      {open && (
        <form role="search" method="get" action={DEMO ? withBase("/trouver/") : "/trouver"} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); close(true); } }}
          className={cx("search-open absolute top-0 z-20 flex w-[min(300px,calc(100vw-5rem))] items-center rounded-full bg-ink pl-4 pr-1.5 text-white", h, side === "right" ? "right-0 [--from:right]" : "left-0 [--from:left]")}>
          <Search aria-hidden className="h-5 w-5 shrink-0" />
          <input ref={field} name="ville" maxLength={80} autoComplete="postal-code" aria-label="Ville ou code postal" placeholder="Ville ou code postal" className="search-field h-full min-w-0 flex-1 bg-transparent px-3 text-base text-white outline-none placeholder:text-white/65" />
          <button type="submit" className="h-9 shrink-0 rounded-full bg-signal px-3.5 text-sm font-semibold text-ink">Trouver</button>
        </form>)}
    </div>
  );
}

/** Étiquette qui suit la souris au-dessus d'une image et penche selon la vitesse. */
export function useFollow<T extends HTMLElement, L extends HTMLElement>() {
  const zone = useRef<T>(null), tag = useRef<L>(null);
  useEffect(() => {
    const z = zone.current, l = tag.current;
    if (!z || !l || calm() || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let raf = 0, tx = 0, ty = 0, x = 0, y = 0, a = 0, on = false;
    const tick = () => {
      const vx = (tx - x) * 0.17, vy = (ty - y) * 0.17;
      x += vx; y += vy; a += (Math.max(-30, Math.min(30, vx * 2.6)) - a) * 0.2;
      l.style.transform = `translate(${x}px, ${y}px) translate(-50%, 14px) rotate(${a}deg)`;
      raf = on || Math.abs(vx) + Math.abs(vy) + Math.abs(a) > 0.1 ? requestAnimationFrame(tick) : 0;
    };
    const move = (e: PointerEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("button")) { leave(); return; }
      tx = e.offsetX; ty = e.offsetY;
      if (!on) { on = true; x = tx; y = ty; l.dataset.on = ""; if (!raf) raf = requestAnimationFrame(tick); }
    };
    const leave = () => { on = false; delete l.dataset.on; };
    z.addEventListener("pointermove", move); z.addEventListener("pointerleave", leave);
    return () => { cancelAnimationFrame(raf); z.removeEventListener("pointermove", move); z.removeEventListener("pointerleave", leave); };
  }, []);
  return { zone, tag };
}

const HEART = "M24 42C10 31 4 24 4 15.5C4 9.5 8.5 5 14 5C18 5 21.7 7.2 24 11C26.3 7.2 30 5 34 5C39.500 5 44 9.500 44 15.500C44 24 38 31 24 42Z";
const WAVE = "M-48 4Q-36 -1 -24 4T0 4T24 4T48 4T72 4T96 4V60H-48Z";

/** Cœur liquide : il se remplit par vagues quand `on` passe à vrai, et se vide sinon. */
export function LiquidHeart({ on, className }: { on: boolean; className?: string }) {
  const id = useId();
  return (
    <svg aria-hidden viewBox="0 0 48 47" data-on={on || undefined} className={cx("liquid h-6 w-6 overflow-visible", className)}>
      <clipPath id={id}><path d={HEART} /></clipPath>
      <g clipPath={`url(#${id})`}><g className="liquid-level"><path d={WAVE} className="liquid-back" /><path d={WAVE} className="liquid-front" /></g></g>
      <path d={HEART} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinejoin="round" />
    </svg>
  );
}
