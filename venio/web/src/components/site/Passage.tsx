"use client";
// Entrer dans ce qu'on touche : la caméra avance lentement jusqu'à l'objet, y entre, et la page s'ouvre derrière lui.
// Un lien qui porte `data-zoom` en profite. Valeur : vide (le lien lui-même), « .objet » (un objet de la même scène) ou « ^.carte » (la carte qui contient le lien).
// Avec `data-plongee`, l'objet est sur la photo du bureau : la plongée passe par ses gros plans (studio/plongee.ts).
// Avec les animations réduites, un clic molette ou une touche Ctrl, le lien reste un lien ordinaire. Un appui pendant le mouvement le presse.
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { calm } from "@/lib/motion";
import { avance, dissoudre, plonger, preparer, type Cible } from "./studio/plongee";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
/** Un passage en cours : le rideau se lève quand le mouvement est fini et que la page est là. */
type Cours = { fini: boolean; arrive: boolean; lever: () => void };

/** Copie immobile d'une scène, hors de la page, avec les classes et les réglages du bloc qui la porte. */
function copier(scene: HTMLElement, b: DOMRect) {
  const bloc = scene.parentElement!.cloneNode(false) as HTMLElement, s = scene.cloneNode(true) as HTMLElement;
  bloc.append(s); bloc.removeAttribute("id"); bloc.querySelectorAll("[id]").forEach((e) => e.removeAttribute("id")); bloc.querySelectorAll("canvas, .noir").forEach((e) => e.remove());
  bloc.style.cssText += ";position:absolute;inset:0;height:100%;margin:0;content-visibility:visible;contain:none";
  s.classList.add("en-plongee"); s.style.cssText += `;position:absolute;left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px;transform-origin:${scene.style.transformOrigin}`;
  return { bloc, scene: s };
}

export function Passage() {
  const path = usePathname(), router = useRouter(), cours = useRef<Cours | null>(null);

  const suite = useRef(() => {
    const c = cours.current;
    if (!c?.fini || !c.arrive) return;
    cours.current = null; c.lever(); document.documentElement.style.overflowX = "";
    document.getElementById("contenu")?.animate([{ transform: "scale(.94)", transformOrigin: "50% 45vh" }, { transform: "none", transformOrigin: "50% 45vh" }], { duration: 1000, easing: "cubic-bezier(.16, .7, .3, 1)" });
  });
  useEffect(() => { if (cours.current) { cours.current.arrive = true; suite.current(); } }, [path]);
  useEffect(() => { const s = suite.current; return () => { if (cours.current) { cours.current.arrive = true; s(); } }; }, []);   // vers une page hors du site public (inscription)

  useEffect(() => {
    const lien = (e: Event) => (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[data-zoom]") ?? null;
    // Les gros plans sont demandés dès que la souris ou le doigt arrive sur l'objet, s'ils ne sont pas déjà là.
    const venir = (e: Event) => { const a = lien(e); if (a?.dataset.plongee) preparer(a.dataset.plongee as Cible, a.dataset.aube !== undefined, true); };
    const bloquer = (e: Event) => e.preventDefault();
    const clic = (e: MouseEvent) => {
      const a = lien(e);
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || calm()) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      if (cours.current) return;
      const brut = a.getAttribute("href")!, href = BASE && brut.startsWith(BASE) ? brut.slice(BASE.length) : brut, W = window.innerWidth, H = window.innerHeight;
      const scene = a.closest<HTMLElement>(".scene") ?? a.closest<HTMLElement>("section, .night") ?? a, cadre = a.dataset.plongee && a.closest(".points-cadre");
      let lever: () => void, duree: number, part: number, presser: () => void, rideau: HTMLElement, avant = () => {};

      if (cadre) {
        const p = plonger(cadre.getBoundingClientRect(), a.dataset.plongee as Cible, a.dataset.aube !== undefined);
        ({ duree, presser, boite: rideau } = p); part = 0.62; lever = () => p.sortir();
        // Le temps que la photo prenne le relais, les textes passent de chaque côté de la caméra.
        const v0 = p.vue(0), v1 = p.vue(1), fx = v0.x - (v1.x - v0.x) / (v1.z - 1), fy = v0.y - (v1.y - v0.y) / (v1.z - 1), T = 0.34;
        const fuir = (el: Element, f: (z: number) => number) => { const r = el.getBoundingClientRect(); el.animate(Array.from({ length: 9 }, (_, i) => ({ scale: String(f(p.vue((i / 8) * T).z)), transformOrigin: `${fx - r.left}px ${fy - r.top}px` })), { duration: duree * T, fill: "forwards" }); };
        scene.querySelectorAll(".plan").forEach((el) => fuir(el, (z) => z));
        scene.querySelectorAll(".ouverture-texte, .plaques, .cadre > h2").forEach((el) => fuir(el, (z) => 1 + (z - 1) * 2.6));
        scene.classList.add("en-plongee", "en-photo");
      } else {
        const vise = a.dataset.zoom ?? "", objet = (vise.startsWith("^") ? a.closest<HTMLElement>(vise.slice(1)) : vise ? scene.querySelector<HTMLElement>(vise) : a) ?? a;
        const r = objet.getBoundingClientRect(), b = scene.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, k = Math.min(4.5, Math.max(W < H ? 1.9 : 2.3, Math.min(W / r.width, H / r.height) * 1.04));
        for (const el of [objet.closest("li"), objet.closest(".plaques")]) el?.setAttribute("data-vise", "");
        scene.classList.add("en-plongee"); scene.style.transformOrigin = `${x - b.left}px ${y - b.top}px`;
        duree = Math.round(1700 + 520 * Math.log(k)); part = 1;
        // Une scène du récit reste à l'image pendant que la page suivante se prépare : on en garde une copie. Ailleurs, un voile prend sa couleur.
        const copie = scene.matches(".scene") ? copier(scene, b) : null;
        const v = document.createElement("div"); v.setAttribute("aria-hidden", "true"); v.inert = true; v.className = copie ? "plongee studio" : "passage"; v.style.setProperty("--lueur", a.dataset.zoomLueur ?? "#2a2724");
        if (copie) { v.append(copie.bloc); v.style.opacity = "0"; }
        rideau = v;
        const voile = v.animate(copie ? [{ opacity: 0 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 0, offset: 0.74 }, { opacity: 1 }], { duration: duree, fill: "forwards" }), t0 = performance.now(); let vite = 1, dit = 0, t = 0;
        document.body.append(v);
        // Un pas à la fois plutôt qu'une transition toute faite : le navigateur redessine les textes à leur nouvelle taille, ils restent nets.
        const placer = (el: HTMLElement, t: number) => { const z = Math.exp(Math.log(k) * avance(t)), m = (z - 1) / (k - 1); el.style.transform = `translate(${(W / 2 - x) * m}px, ${(H / 2 - y) * m}px) scale(${z})`; };
        const pas = (n: number) => { t = Math.min(1, t + ((n - (dit || t0)) * vite) / duree); dit = n; placer(scene, t); if (t < 1 && v.isConnected) requestAnimationFrame(pas); };
        requestAnimationFrame(pas);
        if (copie) placer(copie.scene, 1);
        presser = () => { vite = 3.2; voile.updatePlaybackRate(3.2); };
        avant = () => { if (copie) { t = 1; placer(scene, 1); v.style.opacity = "1"; voile.cancel(); v.animate([{ transform: "scale(1)" }, { transform: "scale(1.1)" }], { duration: 1600, easing: "cubic-bezier(.12, .55, .4, 1)", fill: "forwards" }); } };
        lever = () => (copie ? dissoudre(v) : (v.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 620, easing: "ease-out", fill: "forwards" }), setTimeout(() => v.remove(), 640), undefined));
      }

      document.documentElement.style.overflowX = "clip";
      const c: Cours = { fini: false, arrive: false, lever }; cours.current = c;
      window.addEventListener("wheel", bloquer, { passive: false }); window.addEventListener("touchmove", bloquer, { passive: false });
      router.prefetch(href);
      // Tout est minuté, sans attendre les images : sur un appareil lent, la page s'ouvre quand même à l'heure.
      const debut = performance.now(); let partie = false, minuteurs: number[] = [];
      const partir = () => {
        if (partie) return; partie = true; avant();
        // Une page qui affiche le site dans un cadre (l'aperçu privé) peut ouvrir la page à sa façon, une fois le mouvement fini.
        if (!window.dispatchEvent(new CustomEvent("veanio:passage", { detail: { href, fini: () => c.fini }, cancelable: true }))) return;
        router.push(href);
        window.setTimeout(() => { if (cours.current === c) window.location.assign(url); }, 9000);   // réseau coupé en route : on retente en page entière
      };
      const finir = () => { window.removeEventListener("wheel", bloquer); window.removeEventListener("touchmove", bloquer); partir(); c.fini = true; suite.current(); };
      const minuter = (reste: number, avant: number) => { minuteurs.forEach(clearTimeout); minuteurs = [window.setTimeout(partir, avant), window.setTimeout(finir, reste)]; };
      minuter(duree + 20, duree * part);
      const appui = () => { const reste = duree + 20 - (performance.now() - debut); if (c.fini || reste < 60) return; presser(); minuter(reste / 3.2, 0); };
      setTimeout(() => rideau.addEventListener("pointerdown", appui, { once: true }), 350);   // pas le double-clic du départ
    };
    window.addEventListener("click", clic, true);
    document.addEventListener("pointerover", venir, { passive: true }); document.addEventListener("touchstart", venir, { passive: true });
    return () => { window.removeEventListener("click", clic, true); document.removeEventListener("pointerover", venir); document.removeEventListener("touchstart", venir); };
  }, [router]);
  return null;
}
