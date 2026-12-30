"use client";
// Ajouter ou modifier un produit : ce qu'on achète, ce qu'on consomme, l'alerte, les prestations et les fournisseurs.
import { Link2, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { PriceInput } from "@/components/SettingsFields";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Button, ConfirmDialog, Field, IconButton, Input, Select, Switch } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { type Item, type StockService, type Supplier, type Unit, PACKS, UNITS, parse, plural, typed, unitName } from "@/lib/stock";

type Draft = { key: number; id?: string; url: string; supplier: string; packs: string; price_cents: number | null; watch: boolean; read?: { state: "busy" | "done" | "failed"; text?: string }; version: number };
let next = 1;
const blank = (): Draft => ({ key: next++, url: "", supplier: "", packs: "1", price_cents: null, watch: true, version: 0 });

export function ItemForm({ item, services, suppliers, onClose, onDone }: { item?: Item; services: StockService[]; suppliers: Supplier[]; onClose: () => void; onDone: (text: string) => void }) {
  const per = item?.per_pack ?? 1, packs = (n: number | null | undefined) => typed(n == null ? null : n / per);
  const [name, setName] = useState(item?.name ?? ""), [label, setLabel] = useState(item?.pack_label ?? "tube"), [unit, setUnit] = useState<Unit>(item?.unit ?? "ml"), [size, setSize] = useState(item ? typed(per) : "");
  const [stock, setStock] = useState(""), [alert, setAlert] = useState(packs(item?.alert_at)), [target, setTarget] = useState(packs(item?.target));
  const [uses, setUses] = useState<Record<string, string>>(() => Object.fromEntries((item?.uses ?? []).map((u) => [u.service_id, typed(u.amount)])));
  const [offers, setOffers] = useState<Draft[]>(() => item?.offers.map((o) => ({ key: next++, id: o.id, url: o.url ?? "", supplier: o.supplier, packs: String(o.packs), price_cents: o.price_cents, watch: o.watch, version: 0 })) ?? []);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [ask, setAsk] = useState(false);
  const pack = label.trim() || "pièce", whole = unit === "piece" && !size.trim();
  const change = (key: number, p: Partial<Draft>) => setOffers((l) => l.map((o) => (o.key === key ? { ...o, ...p } : o)));

  /** Lien collé : le nom du fournisseur et le prix se remplissent, quand la page les publie. */
  const read = async (o: Draft, url: string) => {
    if (!/^https?:\/\/\S+\.\S+/.test(url.trim())) return;
    change(o.key, { read: { state: "busy" } });
    try {
      const r = await api<{ url: string; supplier: string; name: string | null; price_cents: number | null; available: boolean | null; error: string | null }>("/stock/link", { method: "POST", body: { url: url.trim() } });
      setOffers((l) => l.map((x) => (x.key !== o.key || x.url.trim() !== url.trim() ? x : { ...x, supplier: x.supplier || r.supplier, price_cents: r.price_cents ?? x.price_cents, version: x.version + 1,
        read: r.error ? { state: "failed", text: r.error } : { state: "done", text: r.available === false ? "Prix lu. Ce produit est annoncé en rupture." : "Prix lu sur le site." } })));
      if (r.name) setName((n) => n || r.name!);
    } catch (e) { change(o.key, { read: { state: "failed", text: errorMessage(e) } }); }
  };

  const save = async () => {
    const per_pack = whole ? 1 : parse(size), quantity = parse(stock || "0"), low = alert.trim() ? parse(alert) : null, goal = target.trim() ? parse(target) : null;
    const used = services.flatMap((s) => (uses[s.id]?.trim() ? [{ service_id: s.id, amount: parse(uses[s.id]) }] : [])), kept = offers.filter((o) => o.url.trim() || o.supplier.trim());
    const bad = !per_pack ? `Indiquez combien contient un ${pack}.` : quantity == null ? "Vérifiez la quantité en stock." : (alert.trim() && low == null) || (target.trim() && !goal) ? "Vérifiez l'alerte et la quantité voulue."
      : used.some((u) => !u.amount) ? "Vérifiez les quantités par prestation." : kept.some((o) => !o.supplier.trim()) ? "Indiquez le nom de chaque fournisseur." : kept.some((o) => !(Number(o.packs) >= 1)) ? "Vérifiez le nombre par lot." : "";
    if (bad) { setError(bad); return; }
    setBusy(true); setError("");
    const body = { name, pack_label: pack, unit, per_pack, alert_at: low == null ? null : low * per_pack!, target: goal == null ? null : goal * per_pack!, uses: used,
      offers: kept.map((o) => ({ id: o.id, supplier: o.supplier, url: o.url.trim() || null, packs: Math.round(Number(o.packs)), price_cents: o.price_cents, watch: o.watch })) };
    try { await api(item ? `/stock/items/${item.id}` : "/stock/items", { method: item ? "PUT" : "POST", body: item ? body : { ...body, quantity: quantity! * per_pack! } }); onDone(item ? "Produit enregistré" : "Produit ajouté"); }
    catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  const remove = async () => { setBusy(true); try { await api(`/stock/items/${item!.id}`, { method: "DELETE" }); onDone("Produit retiré"); } catch (e) { setError(errorMessage(e)); setBusy(false); setAsk(false); } };

  return (
    <Sheet guard title={item ? "Modifier le produit" : "Nouveau produit"} onClose={onClose} footer={<div className="space-y-2">{error && <Alert>{error}</Alert>}<Button form="stock-item" type="submit" size="lg" className="w-full" loading={busy}>Enregistrer</Button></div>}>
      <form id="stock-item" className="space-y-8" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="space-y-4">
          <Field label="Nom du produit"><Input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="Coloration châtain clair" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Vous l'achetez par"><Input required maxLength={30} list="stock-packs" value={label} onChange={(e) => setLabel(e.target.value)} /></Field>
            <Field label="Vous l'utilisez en"><Select value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>{UNITS.map(([u, t]) => <option key={u} value={u}>{t}</option>)}</Select></Field>
          </div>
          <datalist id="stock-packs">{PACKS.map((p) => <option key={p} value={p} />)}</datalist>
          <Field label={`Contenu : 1 ${pack} =`} hint={unit === "piece" ? "Laissez vide si vous comptez à l'unité. Exemple : une boîte de gants = 100 pièces." : `Combien ${unit === "utilisation" ? "d'utilisations" : `de ${unit}`} pour 1 ${pack}`}><Input inputMode="decimal" value={size} onChange={(e) => setSize(e.target.value)} placeholder={unit === "piece" ? "1" : unit === "utilisation" ? "20" : "60"} /></Field>
        </div>

        <fieldset className="space-y-4"><legend className="mb-3 font-medium">Quantités, en {plural(pack, 2)}</legend>
          {!item && <Field label="En stock aujourd'hui"><Input inputMode="decimal" value={stock} onChange={(e) => setStock(e.target.value)} placeholder="0" /></Field>}
          <div className="grid grid-cols-2 items-start gap-3">
            <Field label="M'alerter à" optional hint="Vide : pas d'alerte"><Input inputMode="decimal" value={alert} onChange={(e) => setAlert(e.target.value)} placeholder="2" /></Field>
            <Field label="Stock voulu" optional hint="Sert à calculer la commande"><Input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="6" /></Field>
          </div></fieldset>

        <fieldset><legend className="font-medium">Quantité utilisée par prestation</legend>
          <p className="mt-1 text-sm text-ink-muted">En {unitName(whole ? "piece" : unit, 2)}. Elle sort du stock à la fin de chaque rendez-vous. Laissez vide si la prestation n&apos;en utilise pas.</p>
          <ul className="mt-3 divide-y divide-line rounded-control border border-line">{services.map((s) => (
            <li key={s.id}><label className="flex items-center justify-between gap-3 px-3 py-2"><span className="min-w-0 text-sm">{s.name}</span><span className="flex shrink-0 items-center gap-2 text-sm text-ink-muted"><Input inputMode="decimal" className="!w-20 text-right" value={uses[s.id] ?? ""} onChange={(e) => setUses({ ...uses, [s.id]: e.target.value })} placeholder="0" />{unit === "piece" ? "p." : unit === "utilisation" ? "util." : unit}</span></label></li>))}</ul></fieldset>

        <fieldset className="space-y-4"><legend className="font-medium">Où l&apos;acheter</legend>
          <p className="!mt-1 text-sm text-ink-muted">Collez le lien du produit chez votre fournisseur. Veanio relit le prix chaque jour et vous prévient s&apos;il baisse, quand le site le permet.</p>
          {offers.map((o, n) => (
            <div key={o.key} className="space-y-3 rounded-card border border-line p-4">
              <div className="flex items-end gap-2">
                <Field className="min-w-0 flex-1" label="Lien du produit" optional><Input type="url" inputMode="url" value={o.url} placeholder="https://" onChange={(e) => change(o.key, { url: e.target.value, read: undefined })}
                  onPaste={(e) => { const v = e.clipboardData.getData("text"); if (!o.url) setTimeout(() => read(o, v), 0); }} onBlur={(e) => { if (!o.read && e.target.value !== (item?.offers.find((x) => x.id === o.id)?.url ?? "")) read(o, e.target.value); }} /></Field>
                <IconButton label={`Retirer le fournisseur ${n + 1}`} onClick={() => setOffers((l) => l.filter((x) => x.key !== o.key))}><Trash2 className="h-5 w-5" /></IconButton>
              </div>
              {o.read && <p aria-live="polite" className={o.read.state === "failed" ? "text-sm text-warning" : "text-sm text-ink-muted"}>{o.read.state === "busy" ? "Lecture de la page…" : o.read.text}</p>}
              <Field label="Fournisseur"><Input maxLength={80} list="stock-suppliers" value={o.supplier} onChange={(e) => change(o.key, { supplier: e.target.value })} placeholder="Nom du fournisseur" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Prix (€)" optional><PriceInput key={o.version} cents={o.price_cents} placeholder="0,00" onChange={(c) => change(o.key, { price_cents: c })} /></Field>
                <Field label="Vendu par lot de"><Input inputMode="numeric" value={o.packs} onChange={(e) => change(o.key, { packs: e.target.value.replace(/\D/g, "") })} /></Field>
              </div>
              {o.url.trim() && <Switch checked={o.watch} onChange={(w) => change(o.key, { watch: w })} label="Surveiller le prix" />}
            </div>))}
          <datalist id="stock-suppliers">{suppliers.map((s) => <option key={s.id} value={s.name} />)}</datalist>
          {offers.length < 6 && <Button type="button" variant="secondary" className="w-full" icon={offers.length ? <Plus className="h-4 w-4" /> : <Link2 className="h-4 w-4" />} onClick={() => setOffers((l) => [...l, blank()])}>{offers.length ? "Ajouter un autre fournisseur" : "Ajouter un fournisseur"}</Button>}
          {offers.length > 1 && <p className="text-xs text-ink-muted">Comparez des prix de même nature : tous hors taxes, ou tous TTC.</p>}
        </fieldset>
        {item && <Button type="button" variant="ghost" className="w-full !text-danger" onClick={() => setAsk(true)}>Retirer ce produit</Button>}
      </form>
      <ConfirmDialog open={ask} busy={busy} title="Retirer ce produit ?" confirmLabel="Retirer" onCancel={() => setAsk(false)} onConfirm={remove}>Il disparaît du stock, des prestations et des alertes. Les commandes passées restent dans l&apos;historique.</ConfirmDialog>
    </Sheet>
  );
}
