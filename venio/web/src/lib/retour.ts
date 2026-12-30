"use client";
// Le bouton « retour » du téléphone ferme d'abord le panneau ouvert, au lieu de quitter la page et de perdre ce qui est écrit.
// Une seule entrée d'historique sert à tous les panneaux ; refermé autrement, le panneau ne laisse pas d'appui « pour rien ».
import { useEffect, useRef } from "react";

type Leave = () => boolean;   // vrai : le panneau se ferme ; faux : il reste (une question est posée)
const open: Leave[] = [];
let on = false, where = "", ready = false;
const marked = () => !!(window.history.state as { panneau?: boolean } | null)?.panneau;

function guard() {
  if (marked()) { on = true; where = window.location.pathname; return; }
  window.history.pushState({ panneau: true }, "", window.location.href);
  on = true; where = window.location.pathname;
}
function listen() {
  if (ready) return;
  ready = true;
  window.addEventListener("popstate", () => {
    const was = on && window.location.pathname === where;
    on = marked();
    if (!was || on) return;
    const top = open[open.length - 1];
    if (!top) { window.history.back(); return; }
    if (!top() || open.length > 1) guard();
  });
}
/** Nouvelle page : l'entrée gardée par un panneau appartient à l'ancienne. */
export const forgetPanel = () => { on = marked(); };

export function useBack(leave: Leave, active = true) {
  const last = useRef(leave);
  useEffect(() => { last.current = leave; });
  useEffect(() => {
    if (!active) return;
    listen();
    const mine: Leave = () => last.current();
    open.push(mine); guard();
    return () => { open.splice(open.indexOf(mine), 1); };
  }, [active]);
}
/** Recharger ou fermer l'onglet avec une saisie en cours : le navigateur demande d'abord. */
export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);
}

// ------------------------------------------------------------------ réglages modifiés et pas encore enregistrés
const QUESTION = "Vos changements ne sont pas enregistrés. Quitter quand même ?";
let pending = 0, watching = false;
/** Avant de changer d'onglet dans une page : vrai si l'on peut partir. */
export const mayLeave = () => !pending || window.confirm(QUESTION);
function watch() {
  if (watching) return;
  watching = true;
  document.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest?.("a");
    if (!pending || !a?.href || a.target === "_blank" || a.hasAttribute("download") || e.ctrlKey || e.metaKey || !a.href.startsWith(window.location.origin) || new URL(a.href).pathname === window.location.pathname) return;
    if (!window.confirm(QUESTION)) { e.preventDefault(); e.stopPropagation(); }
  }, true);
}
/** Une page de réglages en cours de saisie : le menu, les onglets et la fermeture demandent d'abord. */
export function usePending(dirty: boolean) {
  useUnsaved(dirty);
  useEffect(() => {
    if (!dirty) return;
    watch(); pending++;
    return () => { pending--; };
  }, [dirty]);
}
export const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
