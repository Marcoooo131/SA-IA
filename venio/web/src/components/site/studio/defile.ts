"use client";
// Le défilement pilote les scènes. On ne détourne jamais la molette : la page défile normalement, et les scènes suivent en douceur.
import { useEffect, useRef, type RefObject } from "react";
import { calm } from "@/lib/motion";

export const borne = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** Avancement de `x` entre `a` et `b`, adouci aux deux bouts. */
export const passe = (x: number, a: number, b: number) => { const k = borne((x - a) / (b - a)); return k * k * (3 - 2 * k); };

/**
 * Appelle `suivre` avec l'avancement (0 à 1) d'une section dont le contenu reste collé à l'écran, seulement quand elle est visible.
 * Avec les animations réduites, la scène est posée une fois pour toutes dans son état final.
 */
export function useDefile<T extends HTMLElement>(ref: RefObject<T | null>, suivre: (p: number, vu: boolean) => void) {
  const cb = useRef(suivre);
  cb.current = suivre;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (calm()) { cb.current(1, true); return; }
    let raf = 0, vu = false, doux = -1, avant = 0;
    const lire = () => { const r = el.getBoundingClientRect(), h = window.innerHeight; return borne(-r.top / Math.max(1, r.height - h)); };
    // L'adoucissement suit l'horloge, pas le nombre d'images : même durée sur un vieux téléphone que sur un écran rapide.
    const pas = (t: number) => {
      if (ref.current !== el) return;   // la page vient de changer
      const dt = avant ? Math.min(200, t - avant) : 17;
      raf = 0; avant = t;
      const but = lire();
      doux = doux < 0 || Math.abs(but - doux) < 0.0004 ? but : doux + (but - doux) * (1 - Math.exp(-dt / 95));
      cb.current(doux, vu);
      if (vu && doux !== but) raf = requestAnimationFrame(pas); else avant = 0;
    };
    const demande = () => { if (vu && !raf) raf = requestAnimationFrame(pas); };
    const io = new IntersectionObserver(([e]) => { if (ref.current !== el) return; vu = e.isIntersecting; if (vu) demande(); else { cancelAnimationFrame(raf); raf = 0; avant = 0; doux = lire(); cb.current(doux, false); } }, { rootMargin: "10% 0px" });
    io.observe(el);
    window.addEventListener("scroll", demande, { passive: true });
    window.addEventListener("resize", demande);
    return () => { io.disconnect(); cancelAnimationFrame(raf); window.removeEventListener("scroll", demande); window.removeEventListener("resize", demande); };
  }, [ref]);
}
