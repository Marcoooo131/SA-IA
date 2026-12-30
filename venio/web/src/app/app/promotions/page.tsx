"use client";
// Promotions : le pro choisit une remise, des prestations et des dates ; la page et le formulaire suivent tout seuls.
import { Pencil, Plus, Tag } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { useMe } from "@/components/AppShell";
import { PriceInput } from "@/components/SettingsFields";
import { Alert, Badge, Button, Card, Checkbox, ConfirmDialog, EmptyState, Field, Input, Switch, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useVeanio } from "@/lib/veanio";
import { type Priced, euros, priceLabel } from "@/lib/format";
import { type PromoKind, type Promotion, type PromotionRow, dayLabel, discounted, promoLabel } from "@/lib/promotions";
import { PageSkeleton } from "@/components/motion";

type Service = Priced & { id: string; name: string; is_active: boolean };
type Draft = Omit<Promotion, "id" | "value"> & { id?: string; value: number | null };
const EMPTY: Draft = { name: "", kind: "percent", value: 20, all_services: false, service_ids: [], starts_on: null, ends_on: null, banner: true, is_active: true };
const STATUS = { running: ["En cours", "good"], planned: ["Programmée", "info"], ended: ["Terminée", "neutral"], off: ["En pause", "warning"] } as const;
const KINDS: [PromoKind, string][] = [["percent", "Pourcentage"], ["amount", "Montant en moins"], ["price", "Prix spécial"]];

const period = (p: { starts_on: string | null; ends_on: string | null }) => p.starts_on && p.ends_on ? `Du ${dayLabel(p.starts_on)} au ${dayLabel(p.ends_on)}` : p.ends_on ? `Jusqu'au ${dayLabel(p.ends_on)}` : p.starts_on ? `À partir du ${dayLabel(p.starts_on)}` : "Sans date de fin";

export default function PromotionsPage() {
  const me = useMe(), toast = useToast();
  const [rows, setRows] = useState<PromotionRow[] | null>(null);
  const [ready, setReady] = useState(true);
  const [services, setServices] = useState<Service[]>([]);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const canEdit = me.role === "owner" || me.role === "admin";

  const load = useCallback(async () => {
    try {
      const [p, s] = await Promise.all([api<{ ready: boolean; promotions: PromotionRow[] }>("/promotions"), api<Service[]>("/settings/services")]);
      setReady(p.ready); setRows(p.promotions); setServices(s);
    } catch (e) { setError(errorMessage(e)); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useVeanio(load);

  const toggle = async (p: PromotionRow) => {
    const { status: _s, label: _l, bookings: _b, id, ...body } = p;
    try { await api(`/promotions/${id}`, { method: "PUT", body: { ...body, is_active: !p.is_active } }); toast(p.is_active ? "Promotion en pause" : "Promotion activée"); await load(); }
    catch (e) { toast(errorMessage(e), "error"); }
  };
  const targets = (p: PromotionRow) => {
    if (p.all_services) return "Toutes les prestations";
    const names = p.service_ids.map((id) => services.find((s) => s.id === id)?.name).filter(Boolean);
    return names.length > 3 ? `${names.slice(0, 3).join(", ")} et ${names.length - 3} autres` : names.join(", ");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Promotions</h1>
        {canEdit && ready && !!rows?.length && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setDraft(EMPTY)}>Nouvelle promotion</Button>}
      </div>
      <p className="text-sm text-ink-muted">Le nouveau prix s&apos;affiche tout seul sur votre page, dans le formulaire, dans les e-mails envoyés au client et dans votre agenda. L&apos;ancien prix est barré.</p>
      {me.tenant.complement?.enabled && <Alert kind="info">Vos clients réservent sur {me.tenant.complement.provider} : pensez à y appliquer la même offre.</Alert>}
      {error && <Alert>{error}</Alert>}
      {!ready && <Alert kind="info">Les promotions seront disponibles dans quelques minutes : une mise à jour est en cours.</Alert>}
      {!rows ? !error && <PageSkeleton rows={3} /> : rows.length === 0 ? ready && (
        <EmptyState icon={<Tag className="h-6 w-6" />} title="Aucune promotion pour le moment" action={canEdit && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setDraft(EMPTY)}>Créer ma première promotion</Button>}>
          Remise de saison, offre de lancement, prestation à faire découvrir : choisissez la remise, les prestations et les dates.
        </EmptyState>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">{rows.map((p) => (
          <li key={p.id}><Card className={cx("flex h-full flex-col gap-3", (p.status === "ended" || p.status === "off") && "bg-paper")}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="text-2xl font-semibold tracking-tight">{p.kind === "price" ? euros(p.value) : p.label}</p><p className="truncate font-medium">{p.name}</p></div>
              <Badge tone={STATUS[p.status][1]}>{STATUS[p.status][0]}</Badge>
            </div>
            <div className="text-sm text-ink-muted"><p>{targets(p)}</p><p>{period(p)}</p>{p.bookings > 0 && <p>{p.bookings} rendez-vous pris avec cette offre</p>}</div>
            {canEdit && <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-3">
              {p.status === "ended" ? <span className="text-sm text-ink-muted">Changez les dates pour la relancer</span> : <Switch checked={p.is_active} onChange={() => toggle(p)} label={p.is_active ? "Active" : "En pause"} />}
              <Button size="sm" variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => setDraft(p)}>Modifier</Button>
            </div>}
          </Card></li>))}</ul>
      )}
      {draft && <PromotionSheet draft={draft} services={services.filter((s) => s.is_active || draft.service_ids.includes(s.id))} onClose={() => setDraft(null)}
        onDone={async (msg) => { setDraft(null); toast(msg); await load(); }} />}
    </div>
  );
}

function PromotionSheet({ draft, services, onClose, onDone }: { draft: Draft; services: Service[]; onClose: () => void; onDone: (msg: string) => void }) {
  const [d, setD] = useState<Draft>(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ask, setAsk] = useState(false);
  const set = (p: Partial<Draft>) => { setD((x) => ({ ...x, ...p })); setError(""); };
  const kind = (k: PromoKind) => set({ kind: k, value: k === draft.kind ? draft.value : k === "percent" ? 20 : null, all_services: k === "price" ? false : d.all_services });
  const chosen = services.filter((s) => d.all_services || d.service_ids.includes(s.id));
  const noPrice = chosen.filter((s) => s.price_cents == null).length;
  const after = (s: Service) => d.value === null ? null : discounted(s.price_cents ?? null, d.kind, d.value);
  const useless = d.kind === "price" && d.value !== null && chosen.some((s) => s.price_cents != null && d.value! >= s.price_cents);

  const save = async () => {
    if (d.value === null) { setError("Indiquez le montant de la promotion."); return; }
    if (!d.all_services && !d.service_ids.length) { setError("Choisissez au moins une prestation."); return; }
    setBusy(true);
    const body = { name: d.name, kind: d.kind, value: d.value, all_services: d.all_services, service_ids: d.all_services ? [] : d.service_ids, starts_on: d.starts_on || null, ends_on: d.ends_on || null, banner: d.banner, is_active: d.is_active };
    try { await api(d.id ? `/promotions/${d.id}` : "/promotions", { method: d.id ? "PUT" : "POST", body }); onDone("Promotion enregistrée"); }
    catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await api(`/promotions/${d.id}`, { method: "DELETE" }); onDone("Promotion supprimée"); } catch (e) { setError(errorMessage(e)); setBusy(false); setAsk(false); }
  };

  return (
    <Sheet guard title={d.id ? "Modifier la promotion" : "Nouvelle promotion"} onClose={onClose} footer={
      <div className="space-y-2">{error && <Alert>{error}</Alert>}<Button form="promo" type="submit" size="lg" className="w-full" loading={busy}>Enregistrer</Button></div>}>
      <form id="promo" className="space-y-6" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="Nom de l'offre" hint="Vu par vos clients"><Input required maxLength={60} value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="Offre de Noël" /></Field>

        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-medium">Remise</legend>
          <div role="radiogroup" aria-label="Type de remise" className="grid grid-cols-3 gap-1 rounded-control bg-sunken p-1">{KINDS.map(([k, t]) => (
            <button key={k} type="button" role="radio" aria-checked={d.kind === k} onClick={() => kind(k)} className={cx("min-h-11 rounded-[calc(var(--radius-control)-2px)] px-1.5 text-sm font-medium leading-tight", d.kind === k ? "bg-surface text-ink shadow-sm" : "text-ink-muted")}>{t}</button>))}</div>
          {d.kind === "percent" ? (
            <div className="flex flex-wrap items-center gap-2">{[10, 15, 20, 30, 50].map((v) => <button key={v} type="button" aria-pressed={d.value === v} onClick={() => set({ value: v })} className={cx("min-h-11 rounded-control border px-3 text-sm font-medium", d.value === v ? "border-ink bg-ink text-white" : "border-line-strong")}>−{v} %</button>)}
              <span className="flex items-center gap-2 text-sm"><Input aria-label="Autre pourcentage" type="number" inputMode="numeric" min={1} max={100} className="w-20" value={d.value ?? ""} onChange={(e) => set({ value: e.target.value ? Math.min(100, Math.max(1, Math.round(Number(e.target.value)))) : null })} />%</span></div>
          ) : <Field label={d.kind === "amount" ? "Remise (€)" : "Nouveau prix (€)"}><PriceInput key={d.kind} cents={d.value} onChange={(c) => set({ value: c })} /></Field>}
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">Prestations</legend>
          {d.kind !== "price" && <Checkbox checked={d.all_services} onChange={(e) => set({ all_services: e.target.checked })} label="Toutes les prestations" description="Celles que vous ajouterez plus tard aussi" />}
          <ul className={cx("divide-y divide-line rounded-control border border-line", d.all_services && "bg-paper")}>{services.map((s) => {
            const on = d.all_services || d.service_ids.includes(s.id), now = on ? after(s) : null;
            return <li key={s.id} className="flex items-center justify-between gap-3 px-3 py-2.5"><Checkbox checked={on} disabled={d.all_services} onChange={(e) => set({ service_ids: e.target.checked ? [...d.service_ids, s.id] : d.service_ids.filter((x) => x !== s.id) })} label={s.name} />
              <span className="tabular shrink-0 text-right text-sm">{now !== null && (s.price_cents == null || now < s.price_cents) ? <>{s.price_cents != null && <s className="mr-1.5 text-ink-muted">{euros(s.price_cents)}</s>}<strong>{euros(now)}</strong></> : <span className="text-ink-muted">{priceLabel(s) ?? "Sans prix"}</span>}</span></li>;
          })}</ul>
          {noPrice > 0 && d.kind !== "price" && <p className="text-sm text-ink-muted">{noPrice > 1 ? `${noPrice} prestations n'ont` : "Une prestation n'a"} pas de prix : seule l&apos;étiquette « {promoLabel(d.kind, d.value ?? 0)} » s&apos;affichera. Ajoutez le prix dans Ma page.</p>}
          {useless && <Alert kind="warning">Ce prix n&apos;est pas inférieur au tarif habituel de toutes les prestations choisies : il ne s&apos;appliquera pas à celles-là.</Alert>}
        </fieldset>

        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Début" optional><Input type="date" value={d.starts_on ?? ""} onChange={(e) => set({ starts_on: e.target.value || null })} /></Field>
            <Field label="Fin (incluse)" optional><Input type="date" min={d.starts_on ?? undefined} value={d.ends_on ?? ""} onChange={(e) => set({ ends_on: e.target.value || null })} /></Field>
          </div>
          <p className="text-sm text-ink-muted">Pour les réservations faites pendant ces dates, même si le rendez-vous a lieu après. Le prix promis au client ne change plus ensuite.</p>
        </div>

        <Checkbox checked={d.banner} onChange={(e) => set({ banner: e.target.checked })} label="Annoncer en haut de ma page" description="Une ligne avec le nom, la remise et la date de fin" />
        <p className="text-sm text-ink-muted">Le prix barré est votre tarif enregistré dans Ma page : il doit être celui que vous pratiquez vraiment.</p>
        {d.id && <Button variant="ghost" className="w-full !text-danger" onClick={() => setAsk(true)}>Supprimer cette promotion</Button>}
      </form>
      <ConfirmDialog open={ask} busy={busy} title="Supprimer la promotion ?" confirmLabel="Supprimer" onCancel={() => setAsk(false)} onConfirm={remove}>Les prix habituels reviennent tout de suite sur votre page. Les rendez-vous déjà pris gardent leur prix.</ConfirmDialog>
    </Sheet>
  );
}
