"use client";
import { useEffect } from "react";

/** Enregistre le service worker (installation de l'application sur l'écran d'accueil). */
export function ServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }, []);
  return null;
}
