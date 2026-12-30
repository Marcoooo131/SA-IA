"use client";
// Ce qu'une prestation consomme : tous les produits du stock, avec la quantité utilisée à chaque rendez-vous.
import { useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Button, Input } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { type Item, type StockService, parse, plain, plural, typed, unitName } from "@/lib/stock";

export function ServiceSheet({ service, items, onClose, onDone }: { service: StockService; items: Item[]; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(items.map((i) => [i.id, typed(i.uses.find((u) => u.service_id === service.id)?.amount ?? null)])));
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const save = async () => {
    const body = items.flatMap((i) => (v[i.id]?.trim() ? [{ item_id: i.id, amount: parse(v[i.id]) }] : []));
    if (body.some((b) => !b.amount)) { setError("Vérifiez les quantités."); return; }
    setBusy(true);
    try { await api(`/stock/services/${service.id}`, { method: "PUT", body }); onDone(); } catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  return (
    <Sheet guard title={service.name} subtitle="Quantité utilisée à chaque rendez-vous" onClose={onClose} footer={<div className="space-y-2">{error && <Alert>{error}</Alert>}<Button form="stock-service" type="submit" size="lg" className="w-full" loading={busy}>Enregistrer</Button></div>}>
      <form id="stock-service" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <ul className="divide-y divide-line">{items.map((i) => <li key={i.id}><label className="flex items-center justify-between gap-3 py-2.5"><span className="min-w-0">{i.name}</span>
          <span className="flex shrink-0 items-center gap-2 text-sm text-ink-muted"><Input inputMode="decimal" className="!w-20 text-right" value={v[i.id]} onChange={(e) => { setV({ ...v, [i.id]: e.target.value }); setError(""); }} placeholder="0" /><span className="w-16">{plain(i) ? plural(i.pack_label, 2) : i.unit === "utilisation" ? "util." : unitName(i.unit, 2)}</span></span></label></li>)}</ul>
        <p className="mt-4 text-sm text-ink-muted">Les rendez-vous déjà terminés ne changent pas.</p>
      </form>
    </Sheet>
  );
}
