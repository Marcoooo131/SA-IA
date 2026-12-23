"use client";
// Fil d'activité : relu toutes les 45 s quand l'écran est visible. La date de dernière lecture reste sur cet appareil.
import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { withBase } from "@/lib/routes";

export type Activity = { id: string; kind: "confirmed" | "rescheduled" | "cancelled" | "call" | "message" | "review" | "waitlist" | "absence" | "support" | "failure"; title: string; text: string; at: string; href: string; todo: boolean; starts_at: string | null };
const EVERY = 45_000;

export function useActivity(tenantId: string | undefined, enabled: boolean) {
  const [items, setItems] = useState<Activity[] | null>(null);
  const [seen, setSeen] = useState(0);
  const known = useRef<Set<string> | null>(null);
  const toast = useToast();
  const key = `veanio-activite-${tenantId}`;
  const read = useCallback(async () => {
    const r = await api<{ items: Activity[] }>("/activity").catch(() => null);
    if (!r) return;
    // Un événement arrivé pendant que l'écran est ouvert s'annonce tout seul.
    if (known.current) { const fresh = r.items.filter((i) => !known.current!.has(i.id) && i.kind !== "absence"); if (fresh[0]) toast(fresh.length > 1 ? `${fresh.length} nouveautés dans votre espace` : `${fresh[0].title} : ${fresh[0].text}`, "info", withBase(fresh[0].href)); }
    known.current = new Set(r.items.map((i) => i.id));
    setItems(r.items);
  }, [toast]);
  useEffect(() => {
    if (!tenantId || !enabled) return;
    try { setSeen(Number(localStorage.getItem(key) ?? Date.now() - 86_400_000)); } catch { /* stockage indisponible */ }
    read();
    const on = () => { if (document.visibilityState === "visible") read(); };
    const t = setInterval(on, EVERY);
    document.addEventListener("visibilitychange", on);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", on); };
  }, [tenantId, enabled, key, read]);
  const markSeen = useCallback(() => { const n = Date.now(); setSeen(n); try { localStorage.setItem(key, String(n)); } catch { /* idem */ } }, [key]);
  return { items, seen, unseen: (items ?? []).filter((i) => Date.parse(i.at) > seen).length, markSeen, reload: read };
}
