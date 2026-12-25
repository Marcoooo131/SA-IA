"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { passage } from "@/lib/passage";

let started = false;
/** Compte la visite, chaque page vue du site public (pages listées côté serveur) et les clics vers l'inscription, page par page. */
export function PassageCounter() {
  const path = usePathname();
  useEffect(() => { if (!started) { started = true; passage("visite", path); } passage("page", path); }, [path]);
  useEffect(() => {
    if (path === "/inscription") return;
    const on = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (a && a.origin === window.location.origin && a.pathname.replace(/\/$/, "") === "/inscription") passage("clic", path);
    };
    document.addEventListener("click", on, true);
    return () => document.removeEventListener("click", on, true);
  }, [path]);
  return null;
}
