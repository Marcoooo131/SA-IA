import { useEffect, useRef } from "react";

/** Incline l'élément vers le pointeur (variables --rx et --ry). Sans effet au doigt ni avec les animations réduites. */
export function useTilt<T extends HTMLElement>(max = 9) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
    const zone = el.closest<HTMLElement>("[data-tilt-zone]") ?? el;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const k = (v: number) => Math.max(-1, Math.min(1, v));
      el.style.setProperty("--ry", `${k((e.clientX - r.left - r.width / 2) / r.width) * max}deg`);
      el.style.setProperty("--rx", `${k((e.clientY - r.top - r.height / 2) / r.height) * -max * 0.6}deg`);
    };
    const leave = () => { el.style.removeProperty("--rx"); el.style.removeProperty("--ry"); };
    zone.addEventListener("pointermove", move);
    zone.addEventListener("pointerleave", leave);
    return () => { zone.removeEventListener("pointermove", move); zone.removeEventListener("pointerleave", leave); };
  }, [max]);
  return ref;
}
