"use client";
// Un devis : relire, corriger un prix ou une quantité, l'envoyer, noter la réponse du client. Le serveur recalcule tout à chaque enregistrement.
import { Check, Copy, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Badge, Button, ConfirmDialog, Field, Input, Select, Skeleton, Textarea, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { STATUS, UNITS, euros, qty, toCents, type Item, type Line, type Quote, type Status } from "@/lib/devis";
import { PdfActions } from "./Cards";

type Draft = { label: string; unit: Line["unit"]; qty: string; price: string; vat: Line["vat"]; calc: string; item_id: string | null };
const draft = (l: Line): Draft => ({ label: l.label, unit: l.unit, qty: qty(l.qty).replace(/\s/g, ""), price: (l.price_cents / 100).toFixed(2).replace(".", ","), vat: l.vat, calc: l.calc, item_id: l.item_id });

export function QuoteSheet({ id, items, onClose, onChanged, onOpen }: { id: string; items: Item[]; onClose: () => void; onChanged: () => void; onOpen: (id: string) => void }) {
  const toast = useToast(), [q, setQ] = useState<Quote | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [edit, setEdit] = useState<{ lines: Draft[]; name: string; address: string; site: string; title: string; discount: string; notes: string } | null>(null), [gone, setGone] = useState(false);
  const load = useCallback(() => { setQ(null); setEdit(null); setError(""); api<Quote>(`/devis/${id}`).then(setQ).catch((e) => setError(errorMessage(e))); }, [id]);
  useEffect(() => { load(); }, [load]);
  const run = async (what: () => Promise<unknown>, said?: string) => { setBusy(true); setError(""); try { await what(); if (said) toast(said); onChanged(); return true; } catch (e) { setError(errorMessage(e)); return false; } finally { setBusy(false); } };
  const open = () => q && setEdit({ lines: q.lines.map(draft), name: q.client_name, address: q.client_address, site: q.site_address, title: q.title, discount: String(q.discount_pct).replace(".", ","), notes: q.notes });
  const save = () => {
    if (!q || !edit) return;
    const lines = edit.lines.map((l) => ({ item_id: l.item_id, label: l.label.trim(), unit: l.unit, qty: Number(l.qty.replace(",", ".")), price_cents: toCents(l.price), vat: l.vat, calc: l.calc }));
    if (lines.some((l) => !l.label || !Number.isFinite(l.qty) || l.price_cents === null)) { setError("Chaque ligne demande un nom, une quantité et un prix."); return; }
    run(async () => setQ(await api<Quote>(`/devis/${id}`, { method: "PUT", body: { client_id: q.client_id, client_name: edit.name, client_address: edit.address, site_address: edit.site, title: edit.title || "Travaux", rooms: q.rooms, lines, discount_pct: Number(edit.discount.replace(",", ".")) || 0, notes: edit.notes } })), "Devis enregistré").then((ok) => ok && setEdit(null));
  };
  const answer = (status: Status) => run(() => api(`/devis/${id}/reponse`, { method: "PUT", body: { status } }), "C'est noté").then((ok) => ok && load());
  const copy = () => run(async () => { const n = await api<Quote>(`/devis/${id}/copie`, { method: "POST" }); onOpen(n.id); }, "Devis dupliqué");
  const set = (p: Partial<NonNullable<typeof edit>>) => setEdit((e) => e && { ...e, ...p });
  const line = (i: number, p: Partial<Draft>) => setEdit((e) => e && { ...e, lines: e.lines.map((l, k) => (k === i ? { ...l, ...p } : l)) });
  const add = (itemId: string) => { const it = items.find((x) => x.id === itemId); setEdit((e) => e && { ...e, lines: [...e.lines, it ? { label: it.name, unit: it.unit, qty: "1", price: (it.price_cents / 100).toFixed(2).replace(".", ","), vat: it.vat ?? q?.lines[0]?.vat ?? "10", calc: "", item_id: it.id } : { label: "", unit: "forfait", qty: "1", price: "", vat: q?.lines[0]?.vat ?? "10", calc: "", item_id: null }] }); };
  const t = q?.totals;
  return (
    <Sheet title={q ? `Devis ${q.number}` : "Devis"} subtitle={q ? [q.client_name || "Sans client", q.title].join(", ") : undefined} onClose={onClose}
      footer={q && (edit ? <div className="flex flex-wrap gap-2"><Button loading={busy} onClick={save}>Enregistrer</Button><Button variant="ghost" disabled={busy} onClick={() => setEdit(null)}>Annuler</Button></div>
        : <div className="flex flex-wrap gap-2">{q.status === "brouillon" ? <Button onClick={open}>Modifier</Button> : <Button variant="secondary" loading={busy} icon={<Copy className="h-4 w-4" />} onClick={copy}>Dupliquer</Button>}<PdfActions pdf={q.pdf} name={`Devis ${q.number}`} size="md" />{["brouillon", "refuse"].includes(q.status) && <Button variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => setGone(true)}>Supprimer</Button>}</div>)}>
      {error && <Alert className="mb-4">{error}</Alert>}
      {!q || !t ? !error && <Skeleton className="h-64" /> : edit ? (
        <div className="space-y-5">
          <Field label="Titre"><Input value={edit.title} maxLength={160} onChange={(e) => set({ title: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">{!q.client_id && <Field label="Client"><Input value={edit.name} maxLength={160} onChange={(e) => set({ name: e.target.value })} /></Field>}<Field label="Adresse du client"><Input value={edit.address} maxLength={300} onChange={(e) => set({ address: e.target.value })} /></Field><Field label="Lieu des travaux" optional><Input value={edit.site} maxLength={300} placeholder="Même adresse" onChange={(e) => set({ site: e.target.value })} /></Field></div>
          <ul className="space-y-3">{edit.lines.map((l, i) => (
            <li key={i} className="space-y-2 rounded-card bg-sunken p-3">
              <div className="flex gap-2"><Input aria-label="Prestation" value={l.label} maxLength={200} onChange={(e) => line(i, { label: e.target.value })} /><button type="button" aria-label={`Retirer ${l.label || "la ligne"}`} onClick={() => set({ lines: edit.lines.filter((_, k) => k !== i) })} className="press grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-muted"><X aria-hidden className="h-5 w-5" /></button></div>
              <div className="grid grid-cols-3 gap-2"><Field label={`Quantité (${UNITS[l.unit]})`}><Input value={l.qty} inputMode="decimal" onChange={(e) => line(i, { qty: e.target.value, calc: "" })} /></Field><Field label="Prix HT"><Input value={l.price} inputMode="decimal" onChange={(e) => line(i, { price: e.target.value })} /></Field>
                <Field label="TVA"><Select value={l.vat} onChange={(e) => line(i, { vat: e.target.value as Line["vat"] })}><option value="0">0 %</option><option value="5.5">5,5 %</option><option value="10">10 %</option><option value="20">20 %</option></Select></Field></div></li>))}</ul>
          <Select aria-label="Ajouter une ligne" value="" onChange={(e) => add(e.target.value)}><option value="" disabled>Ajouter une ligne…</option>{items.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}<option value="libre">Autre prestation</option></Select>
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Remise, en %"><Input value={edit.discount} inputMode="decimal" onChange={(e) => set({ discount: e.target.value })} /></Field></div>
          <Field label="Note sur le devis" optional><Textarea rows={3} maxLength={2000} value={edit.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Début prévu le…, durée estimée de…" /></Field>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-4"><Badge tone={STATUS[q.status].tone}>{STATUS[q.status].label}</Badge><p className="text-2xl font-semibold tabular-nums tracking-tight">{euros(t.ttc)}</p></div>
          {q.missing.length > 0 && <Alert kind="info">Avant de le donner au client, complétez : {q.missing.join(", ")}. <Link href="/app/devis?vue=entreprise" className="font-medium underline underline-offset-2">Compléter</Link></Alert>}
          <ul className="divide-y divide-line">{q.lines.map((l, i) => <li key={i} className="flex items-baseline justify-between gap-4 py-2.5"><span className="min-w-0"><span className="block font-medium">{l.label}</span><span className="text-sm text-ink-muted">{qty(l.qty)} {UNITS[l.unit]} à {euros(l.price_cents)}{l.calc && ` (${l.calc})`}</span></span><span className="shrink-0 tabular-nums">{euros(l.total_cents)}</span></li>)}</ul>
          <dl className="space-y-1.5 border-t border-line pt-3">{([...(t.discount ? [[`Remise de ${qty(q.discount_pct)} %`, -t.discount]] : []), ...(t.vat ? [["Total HT", t.ht], ...t.rates.map((r) => [`TVA ${qty(r.rate)} %`, r.vat])] : []), [t.vat ? "Total TTC" : "Total", t.ttc]] as [string, number][]).map(([k, v], i, all) => <div key={k} className={cx("flex justify-between gap-4", i === all.length - 1 ? "font-semibold" : "text-ink-muted")}><dt>{k}</dt><dd className="tabular-nums">{euros(v)}</dd></div>)}</dl>
          {q.notes && <p className="whitespace-pre-line text-sm text-ink-muted">{q.notes}</p>}
          <div><p className="mb-2 text-sm font-medium">{q.status === "brouillon" ? "Vous l'avez donné au client ?" : "Réponse du client"}</p><div className="flex flex-wrap gap-2">
            {q.status === "brouillon" ? <Button size="sm" variant="secondary" disabled={busy} onClick={() => answer("envoye")}>Oui, le marquer envoyé</Button> : <><Button size="sm" variant={q.status === "accepte" ? "primary" : "secondary"} disabled={busy} icon={<Check className="h-4 w-4" />} onClick={() => answer("accepte")}>Accepté</Button><Button size="sm" variant={q.status === "refuse" ? "primary" : "secondary"} disabled={busy} icon={<X className="h-4 w-4" />} onClick={() => answer("refuse")}>Refusé</Button></>}</div></div>
        </div>)}
      <ConfirmDialog open={gone} title="Supprimer ce devis ?" confirmLabel="Supprimer" busy={busy} onCancel={() => setGone(false)} onConfirm={() => run(() => api(`/devis/${id}`, { method: "DELETE" }), "Devis supprimé").then((ok) => { setGone(false); if (ok) onClose(); })}>Il disparaît de votre liste. Vous ne pourrez pas le récupérer.</ConfirmDialog>
    </Sheet>
  );
}
