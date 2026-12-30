"use client";
// Entrer dans ce qu'on touche : la caméra avance vers l'objet, l'image se fond dans sa lumière, puis la page s'ouvre.
// Un lien qui porte `data-zoom` en profite. Valeur : vide (le lien lui-même), « .objet » (un objet de la même scène) ou « ^.carte » (la carte qui contient le lien).
// Avec les animations réduites, un clic molette ou une touche Ctrl, le lien reste un lien ordinaire.
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { calm } from "@/lib/motion";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "", DUREE = 950, DOUX = "cubic-bezier(.62,.02,.22,1)";

// Tout est minuté, sans attendre les images : sur un appareil lent, la page s'ouvre et le voile part quand même à l'heure.
function lever(voile: HTMLElement) {
  voile.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 520, easing: "ease-out", fill: "forwards" });
  setTimeout(() => voile.remove(), 540);
  document.documentElement.style.overflowX = "";
}

export function Passage() {
  const path = usePathname(), router = useRouter(), voile = useRef<HTMLElement | null>(null);

  // Arrivée : la nouvelle page est là, sous le voile. Elle avance un peu pendant qu'il se lève.
  useEffect(() => {
    const v = voile.current;
    if (!v) return;
    voile.current = null; lever(v);
    document.getElementById("contenu")?.animate([{ transform: "scale(.955)", transformOrigin: "50% 42vh" }, { transform: "none", transformOrigin: "50% 42vh" }], { duration: 760, easing: "cubic-bezier(.16,.8,.3,1)" });
  }, [path]);
  useEffect(() => () => { if (voile.current) lever(voile.current); voile.current = null; }, []);   // vers une page hors du site public (inscription)

  useEffect(() => {
    const lien = (e: Event) => (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[data-zoom]") ?? null;
    // L'image nette de l'écran est demandée dès que la souris ou le doigt arrive sur l'objet.
    const venir = (e: Event) => { const src = lien(e)?.dataset.zoomImage; if (src && !calm()) new Image().src = src; };
    const bloquer = (e: Event) => e.preventDefault();
    const clic = (e: MouseEvent) => {
      const a = lien(e);
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || calm()) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      if (voile.current) return;
      const brut = a.getAttribute("href")!, href = BASE && brut.startsWith(BASE) ? brut.slice(BASE.length) : brut, vise = a.dataset.zoom ?? "";
      const scene = a.closest<HTMLElement>(".scene") ?? a.closest<HTMLElement>("section, .night") ?? a;
      const objet = (vise.startsWith("^") ? a.closest<HTMLElement>(vise.slice(1)) : vise ? scene.querySelector<HTMLElement>(vise) : a) ?? a;
      const r = objet.getBoundingClientRect(), b = scene.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight, x = r.left + r.width / 2, y = r.top + r.height / 2;
      const plein = !!a.dataset.zoomImage, k = plein ? Math.max(W / r.width, H / r.height) * 1.03 : Math.min(W / r.width, H / r.height) * 1.2, zoom = Math.min(11, Math.max(1.75, k));

      const v = document.createElement("div");
      v.className = "passage"; v.setAttribute("aria-hidden", "true"); v.style.setProperty("--lueur", a.dataset.zoomLueur ?? "#2a2724");
      document.body.append(v); voile.current = v;
      document.documentElement.style.overflowX = "clip";
      scene.classList.add("en-plongee"); scene.style.transformOrigin = `${x - b.left}px ${y - b.top}px`;
      if (plein) { const i = new Image(); i.alt = ""; i.className = "passage-ecran"; i.src = a.dataset.zoomImage!; i.decode().then(() => { objet.append(i); i.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, fill: "forwards" }); }).catch(() => {}); }
      window.addEventListener("wheel", bloquer, { passive: false }); window.addEventListener("touchmove", bloquer, { passive: false });
      router.prefetch(href);
      v.animate([{ opacity: 0 }, { opacity: 0, offset: plein ? 0.72 : 0.42 }, { opacity: 1 }], { duration: DUREE, easing: "linear", fill: "forwards" });
      scene.animate([{ transform: "none" }, { transform: `translate3d(${W / 2 - x}px, ${H / 2 - y}px, 0) scale(${zoom})` }], { duration: DUREE, easing: DOUX, fill: "forwards" });
      setTimeout(() => {
        window.removeEventListener("wheel", bloquer); window.removeEventListener("touchmove", bloquer);
        // Une page qui affiche le site dans un cadre (l'aperçu privé) peut ouvrir la page à sa façon.
        if (!window.dispatchEvent(new CustomEvent("veanio:passage", { detail: href, cancelable: true }))) return;
        router.push(href);
        setTimeout(() => { if (voile.current === v) window.location.assign(url); }, 8000);   // réseau coupé en route : on retente en page entière
      }, DUREE + 20);
    };
    window.addEventListener("click", clic, true);
    document.addEventListener("pointerover", venir, { passive: true }); document.addEventListener("touchstart", venir, { passive: true });
    return () => { window.removeEventListener("click", clic, true); document.removeEventListener("pointerover", venir); document.removeEventListener("touchstart", venir); };
  }, [router]);
  return null;
}
