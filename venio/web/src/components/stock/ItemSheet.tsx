"use client";
// Fiche d'un produit : utilisé, reçu, compté ; ses prestations, ses fournisseurs et son historique.
import { ClipboardCheck, ExternalLink, Minus, Pencil, Plus, RefreshCw } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Badge, Button, Field, Input, Select, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { euros, fmtDate, fmtDateTime } from "@/lib/format";
import { type Item, type Move, type Offer, type StockService, drop, inPacks, inUnits, packPrice, parse, plain, plural, unitName } from "@/lib/stock";
import { Level, LevelBadge } from "./StockView";

type Kind = "utilisation" | "reception" | "inventaire";
const ACTIONS: [Kind, string, typeof Plus][] = [["utilisation", "Utilisé", Minus], ["reception", "Reçu", Plus], ["inventaire", "Compté", ClipboardCheck]];
const ASK: Record<Kind, string> = { utilisation: "Quantité utilisée, hors rendez-vous", reception: "Quantité reçue", inventaire: "Quantité comptée maintenant" };
const why = (m: Move) => m.kind === "rendez-vous" ? `Rendez-vous${m.service ? `, ${m.service}` : ""}` : m.kind === "reception" ? (m.supplier ? `Commande ${m.supplier}` : "Reçu") : m.kind === "inventaire" ? "Stock compté" : "Utilisé";

export function OfferLine({ o, item: i, tz, onCheck, busy }: { o: Offer; item: Item; tz: string; onCheck?: () => void; busy?: boolean }) {
  const p = packPrice(o), less = drop(o);
  return (
    <li className="space-y-1.5 py-3">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0"><span className="block font-medium">{o.supplier}{o.id === i.best_offer_id && i.offers.length > 1 && p != null && <span className="ml-2 align-middle"><Badge tone="good">Le moins cher</Badge></span>}</span>
          <span className="block text-sm text-ink-muted">{o.packs > 1 ? `Lot de ${o.packs}${p != null ? `, soit ${euros(Math.round(p))} l'unité` : ""}` : `Vendu par ${i.pack_label}`}</span></span>
        <span className="tabular shrink-0 text-right font-medium">{o.price_cents == null ? <span className="font-normal text-ink-muted">Sans prix</span> : <>{less > 0 && <s className="mr-1.5 text-sm font-normal text-ink-muted">{euros(o.was_cents!)}</s>}{euros(o.price_cents)}</>}</span>
      </div>
      {o.available === false && <p className="text-sm text-warning">Annoncé en rupture chez ce fournisseur</p>}
      {o.error ? <p className="text-sm text-warning">{o.error}</p> : o.checked_at && <p className="text-xs text-ink-muted">Prix lu sur le site le {fmtDate(o.checked_at, tz)}{o.watch ? ", relu chaque jour" : ""}</p>}
      {o.url && <div className="flex flex-wrap gap-2 pt-1">
        <a href={o.url} target="_blank" rel="noopener noreferrer" className="press inline-flex min-h-11 items-center gap-2 rounded-control border border-line-strong px-3 text-sm font-medium"><ExternalLink aria-hidden className="h-4 w-4" />Ouvrir le lien</a>
        {onCheck && <Button size="sm" variant="ghost" className="min-h-11" loading={busy} icon={<RefreshCw className="h-4 w-4" />} onClick={onCheck}>Relire le prix</Button>}</div>}
    </li>
  );
}

export function ItemSheet({ item: i, services, boss, tz, onClose, onEdit, reload }: { item: Item; services: StockService[]; boss: boolean; tz: string; onClose: () => void; onEdit: () => void; reload: () => Promise<void> }) {
  const toast = useToast();
  const [kind, setKind] = useState<Kind | null>(null), [text, setText] = useState(""), [by, setBy] = useState<"pack" | "unit">("pack");
  const [error, setError] = useState(""), [busy, setBusy] = useState(""), [moves, setMoves] = useState<Move[] | null>(null);
  useEffect(() => { let on = true; api<Move[]>(`/stock/items/${i.id}/moves`).then((m) => { if (on) setMoves(m); }).catch(() => { if (on) setMoves([]); }); return () => { on = false; }; }, [i.id, i.quantity]);
  const choose = (k: Kind) => { setKind(k === kind ? null : k); setText(""); setError(""); setBy(k === "utilisation" && !plain(i) ? "unit" : "pack"); };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const n = parse(text);
    if (n == null || (n === 0 && kind !== "inventaire")) { setError("Indiquez une quantité."); return; }
    setBusy("move");
    try { await api(`/stock/items/${i.id}/move`, { method: "POST", body: { kind, quantity: by === "pack" ? n * i.per_pack : n } }); setKind(null); toast("Stock mis à jour"); await reload(); }
    catch (x) { setError(errorMessage(x)); }
    setBusy("");
  };
  const check = async (id: string) => { setBusy(id); try { const x = await api<Item>(`/stock/offers/${id}/check`, { method: "POST" }); const o = x.offers.find((v) => v.id === id); if (!o?.error) toast("Prix à jour"); await reload(); } catch (x) { toast(errorMessage(x), "error"); } setBusy(""); };

  return (
    <Sheet title={i.name} onClose={onClose} footer={boss && <Button size="lg" variant="secondary" className="w-full" icon={<Pencil className="h-4 w-4" />} onClick={onEdit}>Modifier le produit</Button>}>
      <div className="space-y-6">
        <div className="space-y-3">
          <div className="flex items-end justify-between gap-3"><p><span className="block text-3xl font-semibold tracking-tight">{inPacks(i, i.quantity)}</span>{!plain(i) && <span className="text-ink-muted">{inUnits(i, i.quantity)}</span>}</p><LevelBadge item={i} /></div>
          <Level item={i} />
          <p className="text-sm text-ink-muted">{i.alert_at != null ? `Alerte à partir de ${inPacks(i, i.alert_at)}.` : "Aucune alerte réglée."}{i.on_order > 0 && ` ${inPacks(i, i.on_order)} en commande.`}{i.need > 0 && ` Les rendez-vous des 14 prochains jours en utiliseront ${inUnits(i, i.need)}.`}</p>
        </div>

        <div>
          <div className="grid grid-cols-3 gap-2">{ACTIONS.map(([k, label, Icon]) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => choose(k)} className={cx("press flex min-h-16 flex-col items-center justify-center gap-1 rounded-control border text-sm font-medium", kind === k ? "border-ink bg-ink text-white" : "border-line-strong")}><Icon aria-hidden className="h-5 w-5" />{label}</button>))}</div>
          {kind && <form onSubmit={save} className="mt-3 space-y-3 rounded-card bg-paper p-4">
            <div className="grid grid-cols-[1fr_auto] items-end gap-3">
              <Field label={ASK[kind]}><Input autoFocus inputMode="decimal" value={text} onChange={(e) => { setText(e.target.value); setError(""); }} /></Field>
              {plain(i) ? <span className="pb-3 text-sm text-ink-muted">{plural(i.pack_label, 2)}</span> : <Select aria-label="Unité" value={by} onChange={(e) => setBy(e.target.value as "pack" | "unit")}><option value="pack">{plural(i.pack_label, 2)}</option><option value="unit">{unitName(i.unit, 2)}</option></Select>}
            </div>
            {error && <Alert>{error}</Alert>}
            <Button type="submit" className="w-full" loading={busy === "move"}>Enregistrer</Button></form>}
        </div>

        <section><h3 className="font-medium">Utilisé par prestation</h3>
          {i.uses.length ? <ul className="mt-1 divide-y divide-line text-sm">{i.uses.map((u) => <li key={u.service_id} className="flex justify-between gap-3 py-2.5"><span>{services.find((s) => s.id === u.service_id)?.name ?? "Prestation"}</span><span className="tabular font-medium">{inUnits(i, u.amount)}</span></li>)}</ul>
            : <p className="mt-1 text-sm text-ink-muted">Aucune prestation : le stock ne baisse pas tout seul.</p>}</section>

        <section><h3 className="font-medium">Fournisseurs</h3>
          {i.offers.length ? <ul className="divide-y divide-line">{i.offers.map((o) => <OfferLine key={o.id} o={o} item={i} tz={tz} busy={busy === o.id} onCheck={boss ? () => check(o.id) : undefined} />)}</ul>
            : <p className="mt-1 text-sm text-ink-muted">Aucun lien. Ajoutez-en un pour commander en un geste et suivre le prix.</p>}</section>

        <section><h3 className="font-medium">Historique</h3>
          {moves?.length === 0 && <p className="mt-1 text-sm text-ink-muted">Aucun mouvement.</p>}
          <ul className="mt-1 divide-y divide-line text-sm">{moves?.map((m) => <li key={m.id} className="flex items-start justify-between gap-3 py-2.5"><span><span className="block">{why(m)}</span><span className="block text-xs text-ink-muted">{fmtDateTime(m.starts_at ?? m.created_at, tz)}{m.by ? `, ${m.by}` : ""}</span></span>
            <span className="tabular shrink-0 text-right"><span className="block font-medium">{m.kind === "inventaire" ? inUnits(i, m.after) : `${m.delta > 0 ? "+" : "−"}${inUnits(i, Math.abs(m.delta))}`}</span><span className="block text-xs text-ink-muted">reste {inUnits(i, m.after)}</span></span></li>)}</ul></section>
      </div>
    </Sheet>
  );
}
