"use client";
// La conversation de la démonstration : même forme que celle de l'espace pro (écran, voix, cartes), mais les réponses viennent de moteur.ts.
import { useEffect, useRef, useState } from "react";
import type { Action, Past, Talk, Turn } from "@/components/ai/conversation";
import { calm } from "@/lib/motion";
import { repondre, type Did, type Monde } from "./moteur";

const pause = (ms: number) => new Promise((r) => setTimeout(r, calm() ? 0 : ms));

export function useConversationDemo(monde: Monde, act: (d: Partial<Did>) => void): Talk {
  const [turns, setTurns] = useState<Turn[]>([]), [busy, setBusy] = useState(false);
  const live = useRef(monde), effets = useRef(new Map<string, (d: Did) => Partial<Did>>());
  useEffect(() => { live.current = monde; });
  const mark = (id: string, p: Partial<Action>) => setTurns((ts) => ts.map((t) => ({ ...t, actions: t.actions?.map((a) => (a.id === id ? { ...a, ...p } : a)) })));
  const ask = async (q: string) => {
    if (busy) return null;
    setTurns((t) => [...t.map((x) => ({ ...x, suggestions: undefined })), { role: "user", text: q }]); setBusy(true);
    await pause(850);
    const { effets: suite, ...r } = repondre(q, live.current), turn: Turn = { role: "assistant", ...r };
    Object.entries(suite ?? {}).forEach(([k, f]) => effets.current.set(k, f));
    setTurns((t) => [...t, turn]); setBusy(false);
    return turn;
  };
  return {
    status: { available: false, enabled: false, can_enable: false, used: 0, limit: 0, numbers: false }, error: "", turns, busy, mark, ask,
    both: async () => false, load: async () => {}, quick: (_key: string, label: string) => ask(label), clear: () => setTurns([]),
    reopen: (p: Past) => setTurns((t) => [...t, { role: "user", text: p.question }, { role: "assistant", text: p.text, rows: p.rows, actions: p.actions }]),
    decide: async (a: Action, ok: boolean) => {
      mark(a.id, { state: "busy" }); await pause(650);
      if (ok) { const f = effets.current.get(a.id); if (f) act(f(live.current.did)); }
      mark(a.id, { state: ok ? "done" : "cancelled", href: null });
      return null;
    },
  };
}
