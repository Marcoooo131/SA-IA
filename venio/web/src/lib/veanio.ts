"use client";
// Veanio agit pendant que la personne travaille : l'écran ouvert se met à jour tout seul, sans perdre ce qu'elle était en train d'écrire.
import { useEffect, useRef } from "react";
import { api } from "@/lib/api";

const DONE = "veanio:fait";
export const announce = () => window.dispatchEvent(new Event(DONE));
/** Une demande faite d'un bouton de la page : la petite icône s'ouvre et prépare la carte, comme si on l'avait écrite. */
export const tell = (text: string) => window.dispatchEvent(new CustomEvent("veanio:dire", { detail: text }));

/** Un autre onglet a enregistré, le réseau est revenu, ou la personne rouvre la page : l'écran se remet à jour. */
export function useFresh() {
  useEffect(() => {
    let ch: BroadcastChannel | null = null, left = 0;
    try { ch = new BroadcastChannel("veanio"); ch.onmessage = announce; } catch { /* navigateur ancien */ }
    const seen = () => { if (document.hidden) left = Date.now(); else if (left && Date.now() - left > 20_000) announce(); };
    window.addEventListener("online", announce); document.addEventListener("visibilitychange", seen);
    return () => { ch?.close(); window.removeEventListener("online", announce); document.removeEventListener("visibilitychange", seen); };
  }, []);
}

/** Recharge l'écran quand Veanio vient de faire quelque chose. */
export function useVeanio(reload: () => unknown) {
  const last = useRef(reload);
  useEffect(() => { last.current = reload; });
  useEffect(() => { const on = () => { last.current(); }; window.addEventListener(DONE, on); return () => window.removeEventListener(DONE, on); }, []);
}

/** Les nouvelles valeurs du serveur, sauf les champs modifiés à l'écran et pas encore enregistrés. */
export function merge<T extends { id: string }>(typed: T[] | null, saved: T[] | null, next: T[]): T[] {
  return next.map((n) => {
    const t = typed?.find((x) => x.id === n.id), s = saved?.find((x) => x.id === n.id);
    if (!t || !s) return n;
    const mine = (Object.keys(t) as (keyof T)[]).filter((k) => JSON.stringify(t[k]) !== JSON.stringify(s[k]));
    return { ...n, ...Object.fromEntries(mine.map((k) => [k, t[k]])) };
  });
}

/** Les textes de la page publique : ceux que Veanio vient de changer arrivent dans le formulaire ouvert, sauf s'ils sont en cours de saisie. */
export function useTexts(typed: object | undefined, set: (changed: Record<string, string>) => void) {
  const known = useRef<Record<string, unknown> | null>(null);
  useEffect(() => { if (typed && !known.current) known.current = { ...typed }; }, [typed]);
  useVeanio(async () => {
    const was = known.current, now = (typed ?? {}) as Record<string, unknown>;
    if (!was) return;
    const next = await api<{ public_profile: Record<string, unknown> }>("/settings/profile").then((r) => r.public_profile).catch(() => null);
    if (!next) return;
    const changed = Object.entries(next).filter(([k, v]) => typeof v === "string" && v !== was[k] && now[k] === was[k]) as [string, string][];
    known.current = { ...was, ...next };
    if (changed.length) set(Object.fromEntries(changed));
  });
}
