// L'introduction prévient l'accueil au moment où il apparaît : le fil de la journée se dessine sous les yeux, pas derrière le rideau.
import { useSyncExternalStore } from "react";

let shown = false;
const heard = new Set<() => void>();
export const reveal = () => { if (!shown) { shown = true; heard.forEach((f) => f()); } };
export const useRevealed = () => useSyncExternalStore((f) => { heard.add(f); return () => { heard.delete(f); }; }, () => shown, () => true);
