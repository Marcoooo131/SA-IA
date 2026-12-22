"use client";
// Niveau d'animation : choisi selon l'appareil, modifiable par le client. Le fonctionnement est identique dans tous les cas.
import { useCallback, useEffect, useState } from "react";

export type Quality = "premium" | "standard" | "eco";
export type QualityChoice = Quality | "auto";
const KEY = "veanio.cartes.animations";

function detect(): Quality {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return "eco";
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData) return "eco";
  return (nav.deviceMemory ?? 8) <= 3 || (nav.hardwareConcurrency ?? 8) < 4 ? "standard" : "premium";
}

export function useQuality() {
  const [choice, setChoice] = useState<QualityChoice>("auto");
  const [auto, setAuto] = useState<Quality>("standard");
  useEffect(() => {
    setAuto(detect());
    try { const v = localStorage.getItem(KEY); if (v === "premium" || v === "standard" || v === "eco") setChoice(v); } catch { /* stockage indisponible */ }
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setAuto(detect());
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  const choose = useCallback((v: QualityChoice) => {
    setChoice(v);
    try { if (v === "auto") localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); } catch { /* idem */ }
  }, []);
  return { quality: choice === "auto" ? auto : choice, choice, choose };
}
