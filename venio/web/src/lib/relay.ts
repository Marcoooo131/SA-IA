import { useEffect, useLayoutEffect, useRef } from "react";
import { calm } from "./motion";

/** Chargement qui passe le relais : quand l'aperçu gris disparaît, une copie s'efface de gauche à droite et découvre
 *  le vrai contenu, déjà en place dessous. Rien n'est retardé. Sans effet si l'on a changé de page entre-temps. */
export function useRelay<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;
  useIso(() => {
    const el = ref.current, page = window.location.pathname;
    return () => {
      if (!el || calm() || page !== window.location.pathname) return;
      const r = el.getBoundingClientRect();
      if (r.height < 60 || r.bottom < 0 || r.top > window.innerHeight) return;
      const copy = el.cloneNode(true) as HTMLElement;
      copy.removeAttribute("role"); copy.removeAttribute("aria-label"); copy.setAttribute("aria-hidden", "true");
      copy.classList.add("relay");
      Object.assign(copy.style, { left: `${r.left + window.scrollX}px`, top: `${r.top + window.scrollY}px`, width: `${r.width}px`, height: `${r.height}px` });
      document.body.append(copy);
      setTimeout(() => copy.remove(), 640);
    };
  }, []);
  return ref;
}
