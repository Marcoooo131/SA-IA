"use client";
// Briques de mouvement communes au site, à l'espace pro et au back-office (classes dans app/motion.css).
import { usePathname } from "next/navigation";
import { useRelay } from "@/lib/relay";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cx } from "@/components/ui/cx";
import { calm } from "@/lib/motion";

/** Nombre qui monte jusqu'à sa valeur, puis glisse vers la suivante quand elle change. */
export function Count({ value, format = (n) => n.toLocaleString("fr-FR"), ms = 900 }: { value: number; format?: (n: number) => string; ms?: number }) {
  const [shown, setShown] = useState(() => (typeof window === "undefined" || calm() ? value : 0));
  const from = useRef(0);
  useEffect(() => {
    const a = from.current;
    from.current = value;
    if (a === value || calm()) { setShown(value); return; }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms), e = 1 - (1 - k) ** 4;
      setShown(k === 1 ? value : Math.round(a + (value - a) * e));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <><span className="sr-only">{format(value)}</span><span aria-hidden>{format(shown)}</span></>;
}

/** Coche qui se dessine. `burst` : onde de réussite autour. */
export function DrawnCheck({ className, burst }: { className?: string; burst?: boolean }) {
  return (
    <span aria-hidden className={cx("relative inline-block shrink-0", className)}>
      {burst && <span className="burst absolute inset-0 rounded-full border-2 border-current opacity-0" />}
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="relative h-full w-full">
        <circle cx="12" cy="12" r="9.5" pathLength={1} className="check-ring" transform="rotate(-90 12 12)" />
        <path d="m7.8 12.4 2.9 2.9 5.6-6" pathLength={1} className="check-mark" />
      </svg>
    </span>
  );
}

/** Chargement d'écran : le fil du logo se dessine et se rembobine. */
export function ThreadLoader({ label = "Chargement…", className }: { label?: string; className?: string }) {
  return (
    <div role="status" className={cx("flex flex-col items-center justify-center gap-4 text-sm text-ink-muted", className)}>
      <svg viewBox="0 0 32 32" aria-hidden fill="none" className="h-14 w-14">
        <path d="M6.5 23.5C13.5 23.5 12 10 19.6 10" stroke="var(--color-line)" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M6.5 23.5C13.5 23.5 12 10 19.6 10" stroke="var(--color-ink)" strokeWidth="2.4" strokeLinecap="round" pathLength={1} className="thread-loop" />
        <circle cx="24.1" cy="10" r="4.5" stroke="var(--color-ink)" strokeWidth="2.4" className="thread-ring" />
        <circle cx="6.5" cy="23.5" r="3" fill="var(--color-signal)" />
      </svg>
      {label}
    </div>
  );
}

/** Repère partagé : renvoie la position de l'élément marqué [data-on] dans le conteneur, pour y faire glisser un fond. */
export function useGlide<T extends HTMLElement>(key: unknown) {
  const box = useRef<T>(null);
  const [r, setR] = useState<{ x: number; y: number; w: number; h: number; W: number; H: number } | null>(null);
  const last = useRef(r);
  const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;
  useIso(() => {
    const el = box.current;
    if (!el) return;
    const read = () => {
      const on = el.querySelector<HTMLElement>("[data-on]");
      setR(on && on.offsetWidth ? { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight, W: el.clientWidth, H: el.clientHeight } : null);
    };
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, [key]);
  // Le bord qui avance va vite, celui qui suit prend son temps : le repère s'étire puis se resserre.
  const dir = useRef({ "--gl": "220ms", "--gr": "220ms", "--gt": "220ms", "--gb": "220ms" });
  if (r !== last.current) {
    const p = last.current, slow = "460ms", fast = "200ms";
    if (p && r && p.x !== r.x) { dir.current["--gl"] = r.x > p.x ? slow : fast; dir.current["--gr"] = r.x > p.x ? fast : slow; }
    if (p && r && p.y !== r.y) { dir.current["--gt"] = r.y > p.y ? slow : fast; dir.current["--gb"] = r.y > p.y ? fast : slow; }
    last.current = r;
  }
  const at = (inset = 0) => (r ? { left: r.x + inset, right: r.W - r.x - r.w + inset, ...dir.current } : { opacity: 0 }) as CSSProperties;
  const style = (r ? { ...at(), top: r.y, bottom: r.H - r.y - r.h } : { opacity: 0 }) as CSSProperties;
  return { box, rect: r, at, style };
}

/** Choix en pastilles : le fond sombre glisse vers le choix. Défile sur téléphone au lieu de passer à la ligne. */
export function Pills<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: readonly (readonly [T, string, number?])[]; label: string }) {
  const { box, style } = useGlide<HTMLDivElement>(value);
  useEffect(() => { const on = box.current?.querySelector<HTMLElement>("[data-on]"), p = box.current?.parentElement; if (on && p) p.scrollTo({ left: on.offsetLeft - p.clientWidth / 2 + on.offsetWidth / 2, behavior: calm() ? "auto" : "smooth" }); }, [value, box]);
  return (
    <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
      <div ref={box} role="tablist" aria-label={label} className="relative inline-flex min-w-max gap-1 rounded-full bg-sunken p-1">
        <span aria-hidden className="glide absolute rounded-full bg-ink shadow-card" style={style} />
        {items.map(([k, l, n]) => (
          <button key={k} type="button" role="tab" aria-selected={value === k} data-on={value === k || undefined} onClick={() => onChange(k)}
            className={cx("press relative min-h-10 whitespace-nowrap rounded-full px-4 text-sm font-medium", value === k ? "text-white" : "text-ink-muted hover:text-ink")}>
            {l}{n ? <span className={cx("tabular ml-1.5 text-xs", value === k ? "text-white/75" : "text-ink-muted")}>{n}</span> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Arrivée d'une page : même niveau, plus loin (une fiche) ou retour. */
export function PageTransition({ children, order, quiet }: { children: ReactNode; order?: string[]; quiet?: boolean }) {
  const path = usePathname().replace(/\/$/, "");
  const last = useRef({ path, way: "first" });
  if (last.current.path !== path) {
    const a = last.current.path, rank = (p: string) => (order ?? []).findIndex((h) => p === h);
    last.current = { path, way: path.startsWith(`${a}/`) && rank(path) < 0 ? "deeper" : a.startsWith(`${path}/`) && rank(a) < 0 ? "back" : "beside" };
  }
  return <div key={path} data-way={last.current.way} className={quiet && last.current.way === "first" ? undefined : "page-in"}>{children}</div>;
}

/** Aperçu gris de l'écran qui arrive : évite le vide et les sauts. */
export function PageSkeleton({ rows = 4, cards = 0 }: { rows?: number; cards?: number }) {
  const ref = useRelay<HTMLDivElement>();
  return (
    <div ref={ref} role="status" aria-label="Chargement" className="space-y-4">
      {cards > 0 && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: cards }, (_, i) => <span key={i} className="shimmer block h-28 rounded-card bg-sunken" />)}</div>}
      <div className="overflow-hidden rounded-card bg-surface shadow-card">{Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-line px-5 py-4 last:border-b-0">
          <span className="shimmer h-10 w-10 shrink-0 rounded-full bg-sunken" />
          <span className="flex-1 space-y-2"><span className="shimmer block h-3.5 rounded-full bg-sunken" style={{ width: `${58 - (i % 3) * 12}%` }} /><span className="shimmer block h-3 rounded-full bg-sunken" style={{ width: `${34 + (i % 2) * 10}%` }} /></span>
        </div>))}</div>
    </div>
  );
}
