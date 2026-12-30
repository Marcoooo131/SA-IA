"use client";
// Parler librement à Veanio : proposé une fois, avec ce que ça implique pour les données. Le propriétaire seul peut l'activer.
import { MessageCircleMore } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Card, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

const KEY = "veanio-conversation-libre";

export function FreeTalk({ limit, onDone }: { limit: number; onDone: () => void }) {
  const toast = useToast(), [busy, setBusy] = useState(false), [hidden, setHidden] = useState(true);
  useEffect(() => { try { setHidden(localStorage.getItem(KEY) === "non"); } catch { setHidden(false); } }, []);
  if (hidden) return null;
  const on = async () => { setBusy(true); try { await api("/assistant/settings", { method: "PUT", body: { enabled: true } }); toast("Conversation libre activée"); onDone(); } catch (e) { toast(errorMessage(e), "error"); } setBusy(false); };
  const later = () => { try { localStorage.setItem(KEY, "non"); } catch { /* navigation privée */ } setHidden(true); };
  return (
    <Card className="border border-line">
      <p className="flex items-center gap-2 font-semibold"><MessageCircleMore aria-hidden className="h-5 w-5 text-signal-strong" />Parlez-moi librement</p>
      <p className="mt-1.5 text-sm text-ink-muted">Avec l&apos;IA, je comprends vos phrases telles quelles et je lis vos photos. Vos messages et vos photos sont alors traités par Claude (Anthropic, États-Unis), sans le téléphone ni l&apos;e-mail enregistrés de vos clients. {limit} demandes par mois sont comprises.</p>
      <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" loading={busy} onClick={on}>Activer</Button><Button size="sm" variant="ghost" onClick={later}>Plus tard</Button></div>
    </Card>
  );
}

// Métiers qui font des devis ou des plans : ces deux départs leur sont proposés d'abord.
const TRADES = ["renovation", "demenagement", "generique", "garage", "immobilier"];
export function WorkChips({ vertical, busy, onAsk }: { vertical: string; busy: boolean; onAsk: (q: string) => void }) {
  if (!TRADES.includes(vertical)) return null;
  return <div className="mb-2 flex gap-2">{["Fais-moi un devis", "Dessine-moi un plan"].map((q) => <button key={q} type="button" disabled={busy} onClick={() => onAsk(q)} className="press min-h-11 rounded-full border border-signal/60 bg-surface px-3.5 text-sm font-medium disabled:opacity-50">{q}</button>)}</div>;
}
