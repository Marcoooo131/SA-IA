"use client";
// Stock : les produits, ce qu'il faut commander, ce que chaque prestation consomme et les commandes en cours.
import { ChevronRight, Package, Plus, TrendingDown } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { PageSkeleton } from "@/components/motion";
import { Alert, Badge, Button, Card, EmptyState, Input, Tabs, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useVeanio } from "@/lib/veanio";
import { euros, plain as simple } from "@/lib/format";
import { type Item, type Stock, best, drop, inPacks, inUnits, packPrice, plain, serviceCost } from "@/lib/stock";
import { ItemForm } from "./ItemForm";
import { ItemSheet } from "./ItemSheet";
import { Orders } from "./Orders";
import { ServiceSheet } from "./ServiceSheet";
import { ToOrder } from "./ToOrder";

type Tab = "produits" | "commander" | "prestations" | "commandes";
type Panel = { kind: "item"; id: string } | { kind: "form"; item?: Item } | { kind: "service"; id: string } | null;

/** Niveau du stock : la barre est pleine à la quantité voulue, le trait marque l'alerte. */
export function Level({ item: i }: { item: Item }) {
  const full = Math.max(i.target ?? 0, (i.alert_at ?? 0) * 3, i.quantity, i.per_pack), at = (n: number) => `${Math.min(100, (n / full) * 100)}%`;
  return (
    <span aria-hidden className="relative block h-2 overflow-hidden rounded-full bg-sunken">
      <span className={cx("absolute inset-y-0 left-0 rounded-full transition-[width] duration-500", i.level === "ok" ? "bg-ink" : "bg-signal")} style={{ width: at(i.quantity) }} />
      {!!i.alert_at && <span className="absolute inset-y-0 w-0.5 bg-ink/35" style={{ left: at(i.alert_at) }} />}
    </span>
  );
}

export const LevelBadge = ({ item: i }: { item: Item }) => i.level === "vide" ? <Badge tone="bad">Épuisé</Badge> : i.level === "bas" ? <Badge tone="warning">Stock bas</Badge> : null;

function Row({ item: i, onOpen }: { item: Item; onOpen: () => void }) {
  const b = best(i), p = b && packPrice(b), less = i.offers.find((o) => drop(o) > 0), short = i.need - i.quantity;
  return (
    <li><button type="button" onClick={onOpen} className="press flex h-full w-full items-center gap-4 rounded-card border border-line bg-surface p-4 text-left hover:border-ink/40">
      <span className="min-w-0 flex-1 space-y-2 self-start">
        <span className="flex items-center justify-between gap-3"><span className="truncate font-medium">{i.name}</span><LevelBadge item={i} /></span>
        <Level item={i} />
        <span className="flex flex-wrap justify-between gap-x-3 text-sm"><span className="tabular font-medium">{inPacks(i, i.quantity)}{!plain(i) && i.quantity > 0 && <span className="font-normal text-ink-muted"> ({inUnits(i, i.quantity)})</span>}</span>
          {p != null && <span className="tabular text-ink-muted">{euros(Math.round(p))} l&apos;unité</span>}</span>
        {i.on_order > 0 && <span className="block text-sm text-ink-muted">{inPacks(i, i.on_order)} en commande</span>}
        {short > 0 && i.on_order < short && <span className="block text-sm text-warning">Il manquera {inUnits(i, short)} pour les rendez-vous des 14 prochains jours</span>}
        {less && <span className="flex items-center gap-1.5 text-sm font-medium text-success"><TrendingDown aria-hidden className="h-4 w-4 shrink-0" />{euros(less.price_cents!)} au lieu de {euros(less.was_cents!)} chez {less.supplier}</span>}
      </span>
      <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-ink-subtle" />
    </button></li>
  );
}

export function StockView() {
  const me = useMe(), toast = useToast(), boss = me.role === "owner" || me.role === "admin";
  const [d, setD] = useState<Stock | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("produits");
  const [panel, setPanel] = useState<Panel>(null);
  const [q, setQ] = useState("");
  const load = useCallback(() => api<Stock>("/stock").then((x) => { setD(x); setError(""); }).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);
  useVeanio(load);
  useEffect(() => { const t = new URLSearchParams(window.location.search).get("onglet"); if (t === "commander" || t === "prestations" || t === "commandes") setTab(t); }, []);
  const go = (t: Tab) => { setTab(t); window.history.replaceState(null, "", `${window.location.pathname}${t === "produits" ? "" : `?onglet=${t}`}`); };
  const done = async (text: string) => { toast(text); await load(); };

  const items = d?.items ?? [], wanted = items.filter((i) => i.to_order > 0), pending = d?.orders.filter((o) => o.status === "commandee") ?? [];
  const find = simple(q).trim(), shown = items.filter((i) => !find || simple(i.name).includes(find));
  const opened = panel?.kind === "item" ? items.find((i) => i.id === panel.id) : undefined, service = panel?.kind === "service" ? d?.services.find((s) => s.id === panel.id) : undefined;
  const add = <Button icon={<Plus className="h-4 w-4" />} onClick={() => setPanel({ kind: "form" })}>Ajouter un produit</Button>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-semibold tracking-tight">Stock</h1>{boss && items.length > 0 && add}</div>
      {error && <Alert>{error}</Alert>}
      {!d ? !error && <PageSkeleton rows={4} /> : !d.ready ? <Alert kind="info">Le stock sera disponible dans quelques minutes : une mise à jour est en cours.</Alert> : items.length === 0 && d.orders.length === 0 ? (
        <EmptyState icon={<Package className="h-6 w-6" />} title="Aucun produit pour le moment" action={boss && add}>
          Notez vos produits et la quantité utilisée par prestation. Le stock baisse ensuite tout seul après chaque rendez-vous, et vous êtes prévenu avant d&apos;en manquer.
        </EmptyState>
      ) : <>
        <Tabs<Tab> label="Stock" value={tab} onChange={go} items={[{ value: "produits", label: "Produits" }, { value: "commander", label: "À commander", count: wanted.length || undefined },
          { value: "prestations", label: "Prestations" }, { value: "commandes", label: "Commandes", count: pending.length || undefined }]} />
        {tab === "produits" && <>
          {items.length > 8 && <Input type="search" aria-label="Chercher un produit" placeholder="Chercher un produit" value={q} onChange={(e) => setQ(e.target.value)} />}
          <ul className="grid gap-3 lg:grid-cols-2">{[...shown].sort((a, b) => Number(a.level === "ok") - Number(b.level === "ok")).map((i) => <Row key={i.id} item={i} onOpen={() => setPanel({ kind: "item", id: i.id })} />)}</ul>
          {shown.length === 0 && <p className="text-sm text-ink-muted">Aucun produit ne correspond.</p>}
        </>}
        {tab === "commander" && <ToOrder d={d} boss={boss} onDone={async () => { await done("Commande notée"); go("commandes"); }} reload={load} />}
        {tab === "prestations" && <div className="space-y-3">
          <p className="text-sm text-ink-muted">Ce qui sort du stock à la fin de chaque rendez-vous. Un client absent ou un rendez-vous annulé ne compte pas.</p>
          <Card padded={false}><ul className="divide-y divide-line">{d.services.map((s) => {
            const uses = items.flatMap((i) => i.uses.filter((u) => u.service_id === s.id).map((u) => `${i.name} (${inUnits(i, u.amount)})`)), cost = serviceCost(items, s.id);
            return <li key={s.id}><button type="button" disabled={!boss} onClick={() => setPanel({ kind: "service", id: s.id })} className="press flex w-full items-center gap-4 p-4 text-left">
              <span className="min-w-0 flex-1"><span className="block font-medium">{s.name}</span><span className="block text-sm text-ink-muted">{uses.length ? uses.join(", ") : "Aucun produit"}</span></span>
              {cost && <span className="shrink-0 text-right text-sm"><span className="tabular block font-medium">{euros(cost.cents)}</span><span className="block text-xs text-ink-muted">{cost.partial ? "au moins" : "de produits"}</span></span>}
              {boss && <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-ink-subtle" />}</button></li>;
          })}</ul></Card>
          <p className="text-xs text-ink-muted">Coûts calculés avec le meilleur prix connu de chaque produit.</p></div>}
        {tab === "commandes" && <Orders orders={d.orders} boss={boss} tz={me.tenant.timezone} onDone={done} />}
      </>}
      {opened && <ItemSheet item={opened} services={d!.services} boss={boss} tz={me.tenant.timezone} onClose={() => setPanel(null)} reload={load} onEdit={() => setPanel({ kind: "form", item: opened })} />}
      {panel?.kind === "form" && <ItemForm item={panel.item} services={d?.services ?? []} suppliers={d?.suppliers ?? []} onClose={() => setPanel(null)} onDone={async (text) => { setPanel(null); await done(text); }} />}
      {service && <ServiceSheet service={service} items={items} onClose={() => setPanel(null)} onDone={async () => { setPanel(null); await done("Prestation enregistrée"); }} />}
    </div>
  );
}
