"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { passage } from "@/lib/passage";

let started = false;
/** Compte la visite puis chaque page vue du site public (pages listées côté serveur). */
export function PassageCounter() {
  const path = usePathname();
  useEffect(() => { if (!started) { started = true; passage("visite", path); } passage("page", path); }, [path]);
  return null;
}
