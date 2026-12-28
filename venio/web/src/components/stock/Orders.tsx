"use client";
// Commandes d'achat : en attente de livraison, puis terminées.
import { PackageCheck, Truck } from "lucide-react";
import { useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Badge, Button, Card, ConfirmDialog, EmptyState, Input, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { type Order, orderTotal } from "@/lib/stock";

const STATUS = { commandee: ["En attente", "info"], recue: ["Reçue", "good"], annulee: ["Annulée", "neutral"] } as const;

export function Orders({ orders, boss, tz, onDone }: { orders: Order[]; boss: boolean; tz: string; onDone: (text: string) => Promise<void> }) {
  const toast = useToast();
  const [got, setGot] = useState<Order | null>(null), [drop, setDrop] = useState<Order | null>(null), [busy, setBusy] = useState(false);
  const cancel = async () => { setBusy(true); try { await api(`/stock/orders/${drop!.id}/cancel`, { method: "POST" }); setDrop(null); await onDone("Commande annulée"); } catch (e) { toast(errorMessage(e), "error"); } setBusy(false); };
  if (!orders.length) return <EmptyState icon={<Truck className="h-6 w-6" />} title="Aucune commande">Passez par « À commander » : la commande se suit ici jusqu&apos;à la livraison.</EmptyState>;
  return (
    <>
      <ul className="grid gap-3 lg:grid-cols-2">{orders.map((o) => { const total = orderTotal(o.lines), open = o.status === "commandee"; return (
        <li key={o.id}><Card className="flex h-full flex-col gap-3">
          <div className="flex items-start justify-between gap-3"><div><p className="font-medium">{o.supplier_name}</p><p className="text-sm text-ink-muted">Le {fmtDate(o.created_at, tz)}{total && `, ${total}`}</p></div><Badge tone={STATUS[o.status][1]}>{STATUS[o.status][0]}</Badge></div>
          <ul className="text-sm">{o.lines.map((l) => <li key={l.id} className="flex justify-between gap-3 py-1"><span className="min-w-0">{l.label}</span><span className="tabular shrink-0">{o.status === "recue" && l.received !== l.lots ? `${l.received} reçus sur ${l.lots}` : `× ${l.lots}`}</span></li>)}</ul>
          {open && <div className="mt-auto flex gap-2 border-t border-line pt-3"><Button className="grow" icon={<PackageCheck className="h-4 w-4" />} onClick={() => setGot(o)}>J&apos;ai reçu</Button>{boss && <Button variant="ghost" onClick={() => setDrop(o)}>Annuler</Button>}</div>}
        </Card></li>); })}</ul>
      {got && <ReceiveSheet order={got} onClose={() => setGot(null)} onDone={async () => { setGot(null); await onDone("Stock mis à jour"); }} />}
      <ConfirmDialog open={!!drop} busy={busy} title="Annuler cette commande ?" confirmLabel="Annuler la commande" onCancel={() => setDrop(null)} onConfirm={cancel}>Elle sort de votre suivi. Pensez à prévenir le fournisseur si vous l&apos;avez déjà passée chez lui.</ConfirmDialog>
    </>
  );
}

function ReceiveSheet({ order, onClose, onDone }: { order: Order; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(order.lines.map((l) => [l.id, String(l.lots)]))), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); try { await api(`/stock/orders/${order.id}/receive`, { method: "POST", body: { lines: order.lines.map((l) => ({ id: l.id, lots: Number(v[l.id] || 0) })) } }); onDone(); } catch (e) { setError(errorMessage(e)); setBusy(false); } };
  return (
    <Sheet title="Livraison reçue" subtitle={order.supplier_name} onClose={onClose} footer={<div className="space-y-2">{error && <Alert>{error}</Alert>}<Button form="stock-got" type="submit" size="lg" className="w-full" loading={busy}>Ajouter au stock</Button></div>}>
      <form id="stock-got" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <p className="text-sm text-ink-muted">Corrigez si un produit manque dans le colis.</p>
        <ul className="mt-3 divide-y divide-line">{order.lines.map((l) => <li key={l.id}><label className="flex items-center justify-between gap-3 py-2.5"><span className="min-w-0">{l.label}</span><span className="flex shrink-0 items-center gap-2 text-sm text-ink-muted"><Input inputMode="numeric" className="!w-20 text-right" value={v[l.id]} onChange={(e) => setV({ ...v, [l.id]: e.target.value.replace(/\D/g, "").slice(0, 4) })} />sur {l.lots}</span></label></li>)}</ul>
      </form>
    </Sheet>
  );
}
