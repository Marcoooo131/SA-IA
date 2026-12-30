"use client";
// À commander : les produits sous leur seuil, rangés par fournisseur. Le pro commande chez lui, puis note la commande ici.
import { Check, Copy, ExternalLink, Mail, Minus, PackageCheck, Plus } from "lucide-react";
import { useState } from "react";
import { useMe } from "@/components/AppShell";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Button, Card, EmptyState, Field, IconButton, Input, Select, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { euros } from "@/lib/format";
import { type Item, type Offer, type Stock, best, inPacks, orderText, orderTotal } from "@/lib/stock";

type Line = { item: Item; offer: Offer | null; lots: number };

export function ToOrder({ d, boss, onDone, reload }: { d: Stock; boss: boolean; onDone: () => void; reload: () => Promise<void> }) {
  const me = useMe(), toast = useToast();
  const [extra, setExtra] = useState<string[]>([]), [lots, setLots] = useState<Record<string, number>>({}), [pick, setPick] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(""), [mail, setMail] = useState<{ id: string; name: string } | null>(null);
  const lines: Line[] = d.items.filter((i) => i.to_order > 0 || extra.includes(i.id)).map((i) => {
    const offer = i.offers.find((o) => o.id === pick[i.id]) ?? best(i);
    return { item: i, offer, lots: lots[i.id] ?? Math.max(1, Math.ceil(i.to_order / (offer?.packs ?? 1))) };
  });
  const groups = [...new Map(lines.map((l) => [l.offer?.supplier_id ?? "", l.offer?.supplier ?? "Sans fournisseur"]))].map(([id, name]) => ({ id, name, email: d.suppliers.find((s) => s.id === id)?.email ?? null, lines: lines.filter((l) => (l.offer?.supplier_id ?? "") === id && l.lots > 0), all: lines.filter((l) => (l.offer?.supplier_id ?? "") === id) }))
    .sort((a, b) => Number(!a.id) - Number(!b.id) || a.name.localeCompare(b.name));
  const others = d.items.filter((i) => !lines.some((l) => l.item.id === i.id));
  const list = (ls: Line[], links = true) => orderText(ls.map((l) => ({ label: `${l.item.name}${(l.offer?.packs ?? 1) > 1 ? ` (lot de ${l.offer!.packs})` : ""}`, lots: l.lots, url: links ? l.offer?.url : null })));
  const write = (to: string, ls: Line[]) => { window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(`Commande ${me.tenant.name}`)}&body=${encodeURIComponent(`Bonjour,\n\nJe souhaite commander :\n${list(ls)}\n\nPouvez-vous me confirmer le prix et la date de livraison ?\n\nMerci,\n${me.tenant.name}`)}`; };
  const copy = async (ls: Line[]) => { try { await navigator.clipboard.writeText(list(ls)); toast("Liste copiée"); } catch { toast("La copie n'a pas marché sur cet appareil.", "error"); } };
  const note = async (g: (typeof groups)[number]) => {
    setBusy(g.id || "none");
    try { await api("/stock/orders", { method: "POST", body: { supplier_id: g.id || null, lines: g.lines.map((l) => ({ item_id: l.item.id, offer_id: l.offer?.id ?? null, lots: l.lots })) } }); onDone(); }
    catch (e) { toast(errorMessage(e), "error"); setBusy(""); }
  };

  return (
    <div className="space-y-4">
      {lines.length === 0 ? <EmptyState icon={<Check className="h-6 w-6" />} title="Rien à commander">Un produit apparaît ici quand il passe sous son alerte, ou quand il va manquer pour les prochains rendez-vous.</EmptyState>
        : <p className="text-sm text-ink-muted">Commandez chez votre fournisseur, puis touchez « J&apos;ai commandé » pour suivre la livraison. Veanio ne passe pas la commande et ne paie rien à votre place.</p>}
      {groups.map((g) => { const total = orderTotal(g.lines.map((l) => ({ lots: l.lots, price_cents: l.offer?.price_cents ?? null }))); return (
        <Card key={g.id || "none"} className="space-y-4">
          <div className="flex items-baseline justify-between gap-3"><h2 className="text-lg font-semibold tracking-tight">{g.name}</h2>{total && <span className="tabular text-sm text-ink-muted">{total}</span>}</div>
          <ul className="divide-y divide-line border-y border-line">{g.all.map(({ item: i, offer: o, lots: n }) => (
            <li key={i.id} className="space-y-3 py-4">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0"><span className="block font-medium">{i.name}</span><span className="block text-sm text-ink-muted">Reste {inPacks(i, i.quantity)}{o?.price_cents != null && `. ${euros(o.price_cents)} ${o.packs > 1 ? `le lot de ${o.packs}` : "l'unité"}`}</span></span>
                <span className="flex shrink-0 items-center gap-1"><IconButton label={`Moins de ${i.name}`} disabled={n <= 0} onClick={() => setLots({ ...lots, [i.id]: Math.max(0, n - 1) })}><Minus className="h-4 w-4" /></IconButton>
                  <span aria-live="polite" aria-label={`Quantité de ${i.name}`} className="tabular min-w-8 text-center font-semibold">{n}</span><IconButton label={`Plus de ${i.name}`} onClick={() => setLots({ ...lots, [i.id]: Math.min(1000, n + 1) })}><Plus className="h-4 w-4" /></IconButton></span>
              </div>
              {(o?.url || i.offers.length > 1) && <div className="flex flex-wrap gap-2">
                {i.offers.length > 1 && <Select aria-label={`Fournisseur de ${i.name}`} className="!w-auto max-w-full" value={o?.id} onChange={(e) => { setPick({ ...pick, [i.id]: e.target.value }); setLots(({ [i.id]: _x, ...rest }) => rest); }}>{i.offers.map((x) => <option key={x.id} value={x.id}>{x.supplier}{x.price_cents != null ? `, ${euros(x.price_cents)}` : ""}</option>)}</Select>}
                {o?.url && <a href={o.url} target="_blank" rel="noopener noreferrer" className="press inline-flex min-h-11 items-center gap-2 rounded-control border border-line-strong px-3 text-sm font-medium"><ExternalLink aria-hidden className="h-4 w-4" />Ouvrir chez {o.supplier}</a>}</div>}
            </li>))}</ul>
          <div className="flex flex-wrap gap-2">
            {boss && <Button className="grow" disabled={!g.lines.length} loading={busy === (g.id || "none")} icon={<PackageCheck className="h-4 w-4" />} onClick={() => note(g)}>J&apos;ai commandé</Button>}
            {g.id && boss && <Button variant="secondary" disabled={!g.lines.length} icon={<Mail className="h-4 w-4" />} onClick={() => (g.email ? write(g.email, g.lines) : setMail(g))}>Par e-mail</Button>}
            <Button variant="secondary" disabled={!g.lines.length} icon={<Copy className="h-4 w-4" />} onClick={() => copy(g.lines)}>Copier</Button></div>
        </Card>); })}
      {others.length > 0 && <Field label="Commander aussi un autre produit"><Select value="" onChange={(e) => setExtra([...extra, e.target.value])}><option value="" disabled>Choisir un produit</option>{others.map((i) => <option key={i.id} value={i.id}>{i.name}, {inPacks(i, i.quantity)}</option>)}</Select></Field>}
      {mail && <MailSheet supplier={mail} onClose={() => setMail(null)} onSaved={async (to) => { const g = groups.find((x) => x.id === mail.id); setMail(null); await reload(); if (g) write(to, g.lines); }} />}
    </div>
  );
}

function MailSheet({ supplier, onClose, onSaved }: { supplier: { id: string; name: string }; onClose: () => void; onSaved: (email: string) => void }) {
  const [email, setEmail] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); try { await api(`/stock/suppliers/${supplier.id}`, { method: "PUT", body: { name: supplier.name, email } }); onSaved(email); } catch (e) { setError(errorMessage(e)); setBusy(false); } };
  return (
    <Sheet guard title={`E-mail de ${supplier.name}`} onClose={onClose} footer={<div className="space-y-2">{error && <Alert>{error}</Alert>}<Button form="stock-mail" type="submit" size="lg" className="w-full" loading={busy}>Préparer l&apos;e-mail</Button></div>}>
      <form id="stock-mail" className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="Adresse e-mail pour les commandes"><Input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="commandes@fournisseur.fr" /></Field>
        <p className="text-sm text-ink-muted">Votre messagerie s&apos;ouvre avec la liste déjà écrite. Vous relisez, puis vous envoyez.</p>
      </form>
    </Sheet>
  );
}
