"use client";
// Budget : dépenses, budgets par poste, résultat du mois et prévision.
import { ChevronLeft, ChevronRight, Download, Plus, Repeat, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { BarChart, Meter } from "@/components/crm/BarChart";
import { PageTitle, useStaff } from "@/components/crm/CrmShell";
import { Figure, NotReady, Segmented, useLoad } from "@/components/pilot/common";
import { PriceInput } from "@/components/SettingsFields";
import { Alert, Button, Card, CardHeader, EmptyState, Field, IconButton, Input, Select, Textarea, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { eur, eurExact, monthLabel } from "@/lib/crm";
import { type Budget, CATEGORIES, CHANNELS, type Expense, dayShort } from "@/lib/pilot";
import { PageSkeleton } from "@/components/motion";

const shift = (m: string, n: number) => { const d = new Date(`${m.slice(0, 7)}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return `${d.toISOString().slice(0, 7)}-01`; };
type Draft = Omit<Expense, "id" | "amount_cents"> & { id?: string; amount_cents: number | null };
const QUICK: [string, string, string | null, "once" | "monthly" | "yearly"][] = [["Publicité Instagram", "marketing", "instagram", "once"], ["Publicité TikTok", "marketing", "tiktok", "once"], ["Render", "outils", null, "monthly"], ["Supabase", "outils", null, "monthly"], ["Crédits IA", "outils", null, "once"], ["Twilio", "envois", null, "monthly"], ["Nom de domaine", "outils", null, "yearly"], ["Flyers et cartes", "marketing", "terrain", "once"], ["Carburant", "deplacements", null, "once"]];
const FREQ = { once: "", monthly: "tous les mois", yearly: "tous les ans" };

export default function BudgetPage() {
  const staff = useStaff(), toast = useToast();
  const [month, setMonth] = useState("");
  const { data: b, error, load } = useLoad<Budget>(`/crm/pilotage/budget${month ? `?mois=${month}` : ""}`);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [settings, setSettings] = useState(false);
  if (error) return <Alert>{error}</Alert>;
  if (!b) return <PageSkeleton />;
  if (!b.ready) return <><PageTitle title="Budget" /><NotReady /></>;
  const admin = staff.can.manage_access, now = b.month.slice(0, 7) === b.today.slice(0, 7);
  const add = () => setDraft({ label: "", category: "marketing", channel: null, amount_cents: null, recurrence: "once", spent_on: now ? b.today : b.month, ends_on: null, note: null });
  const done = (msg: string) => { setDraft(null); setSettings(false); toast(msg); load(); };
  const planned = b.categories.some((c) => c.budget_cents);
  return (
    <div className="space-y-6">
      <PageTitle title="Budget" sub="Ce qui rentre, ce qui sort et ce qu'il reste." action={admin && <div className="flex flex-wrap gap-2"><Button variant="secondary" icon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => setSettings(true)}>Régler</Button><Button icon={<Plus className="h-4 w-4" />} onClick={add}>Ajouter une dépense</Button></div>} />
      <div className="flex items-center gap-2"><IconButton label="Mois précédent" onClick={() => setMonth(shift(b.month, -1))}><ChevronLeft className="h-5 w-5" /></IconButton><h2 className="min-w-40 text-center font-semibold first-letter:uppercase">{monthLabel(b.month, true)}</h2>
        <IconButton label="Mois suivant" disabled={now} onClick={() => setMonth(shift(b.month, 1))}><ChevronRight className="h-5 w-5" /></IconButton></div>
      <section aria-label="Résultat du mois" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure label="Encaissé" value={eurExact(b.revenue_cents)}>Paiements reçus par Stripe</Figure>
        <Figure label="Dépensé" value={eurExact(b.spent_cents)}>dont {eurExact(b.marketing_cents)} de marketing</Figure>
        <Figure label="Reste" value={<span className={b.result_cents < 0 ? "text-danger" : undefined}>{b.result_cents < 0 ? "−" : ""}{eurExact(Math.abs(b.result_cents))}</span>}>{b.charges_rate ? `après ${eurExact(b.charges_cents)} de cotisations estimées (${String(b.charges_rate).replace(".", ",")} %)` : "avant cotisations et impôts"}</Figure>
        <Figure label="Coût d'un nouvel abonné" value={eurExact(b.cac_cents)}>{b.new_paying ? `${b.new_paying} nouvel${b.new_paying > 1 ? "s" : ""} abonné${b.new_paying > 1 ? "s" : ""}`.replace("nouvels", "nouveaux") : "Aucun nouvel abonné ce mois-ci"}</Figure>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><BarChart title="Encaissé et dépensé par mois" rows={b.series} label={(r) => `${monthLabel(r.month)}${r.forecast ? "*" : ""}`} value={(r, k) => (k === "in" ? r.revenue_cents : r.spent_cents)} format={eur} series={[{ key: "in", label: "Encaissé" }, { key: "out", label: "Dépensé" }]} />
          <p className="mt-2 text-xs text-ink-muted">* Prévision : abonnements actuels ({eur(b.mrr_cents)} par mois) et dépenses régulières ({eurExact(b.recurring_cents)} par mois en moyenne).</p></Card>
        <Card><CardHeader title="Par poste" description={planned ? "Dépensé sur le budget du mois" : "Fixez un budget par poste pour voir les dépassements"} />
          <ul className="space-y-3.5">{b.categories.filter((c) => c.spent_cents || c.budget_cents).map((c) => { const over = !!c.budget_cents && c.spent_cents > c.budget_cents; return (
            <li key={c.key}><div className="mb-1.5 flex justify-between gap-3 text-sm"><span>{c.label}</span><span className="tabular"><strong>{eurExact(c.spent_cents)}</strong>{c.budget_cents && <span className="text-ink-muted"> sur {eurExact(c.budget_cents)}</span>}</span></div>
              <Meter value={c.spent_cents} max={c.budget_cents ?? b.spent_cents} tone={over ? "danger" : "signal"} />{over && <p className="mt-1 text-xs font-medium text-danger">Dépassé de {eurExact(c.spent_cents - c.budget_cents!)}</p>}</li>); })}</ul>
          {!b.categories.some((c) => c.spent_cents || c.budget_cents) && <p className="text-sm text-ink-muted">Aucune dépense ce mois-ci.</p>}
        </Card>
      </div>
      <Card><CardHeader title="Dépenses du mois" action={<a className="inline-flex min-h-8 items-center gap-1.5 text-sm font-medium underline underline-offset-2" href={`/api/crm/pilotage/budget.csv?annee=${b.month.slice(0, 4)}`}><Download aria-hidden className="h-4 w-4" />Année {b.month.slice(0, 4)}</a>} />
        {b.expenses.length === 0 ? <EmptyState title="Aucune dépense ce mois-ci" action={admin && <Button icon={<Plus className="h-4 w-4" />} onClick={add}>Ajouter une dépense</Button>}>Commencez par vos abonnements : hébergement, base de données, SMS. Ils se répètent tout seuls chaque mois.</EmptyState>
          : <ul className="divide-y divide-line">{b.expenses.map((e) => (
            <li key={`${e.id}-${e.day}`}><button type="button" disabled={!admin} onClick={() => setDraft(e)} className="flex w-full items-center gap-3 py-3 text-left enabled:hover:bg-sunken/50">
              <span className="w-14 shrink-0 text-sm text-ink-muted">{dayShort(e.day)}</span><span className="min-w-0 flex-1"><span className="block truncate font-medium">{e.label}</span><span className="flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">{CATEGORIES[e.category]}{e.channel && `, ${CHANNELS[e.channel]}`}{e.recurrence !== "once" && <span className="inline-flex items-center gap-1"><Repeat aria-hidden className="h-3.5 w-3.5" />{FREQ[e.recurrence]}</span>}</span></span>
              <span className="tabular shrink-0 font-semibold">{eurExact(e.amount_cents)}</span></button></li>))}</ul>}
      </Card>
      {draft && <ExpenseSheet draft={draft} onClose={() => setDraft(null)} onDone={done} />}
      {settings && <SettingsSheet b={b} onClose={() => setSettings(false)} onDone={done} />}
    </div>
  );
}

function ExpenseSheet({ draft, onClose, onDone }: { draft: Draft; onClose: () => void; onDone: (m: string) => void }) {
  const [e, setE] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (p: Partial<Draft>) => { setE((x) => ({ ...x, ...p })); setError(""); };
  const run = async (method: "POST" | "PUT" | "DELETE") => {
    if (method !== "DELETE" && !e.amount_cents) { setError("Indiquez le montant."); return; }
    setBusy(true);
    const body = { label: e.label, category: e.category, channel: e.channel, amount_cents: e.amount_cents, recurrence: e.recurrence, spent_on: e.spent_on, ends_on: e.ends_on || null, note: e.note || null };
    try { await api(`/crm/pilotage/depenses${e.id ? `/${e.id}` : ""}`, { method, body: method === "DELETE" ? undefined : body }); onDone(method === "DELETE" ? "Dépense supprimée" : "Dépense enregistrée"); }
    catch (x) { setError(errorMessage(x)); setBusy(false); }
  };
  const again = e.recurrence !== "once";
  return (
    <Sheet title={e.id ? "Modifier la dépense" : "Nouvelle dépense"} onClose={onClose} footer={<div className="space-y-2">{error && <Alert>{error}</Alert>}<Button form="expense" type="submit" size="lg" className="w-full" loading={busy}>Enregistrer</Button></div>}>
      <form id="expense" className="space-y-5" onSubmit={(x) => { x.preventDefault(); run(e.id ? "PUT" : "POST"); }}>
        {!e.id && !e.label && <div className="flex flex-wrap gap-2">{QUICK.map(([label, category, channel, recurrence]) => <button key={label} type="button" onClick={() => set({ label, category, channel, recurrence })} className="min-h-10 rounded-full border border-line-strong px-3 text-sm hover:border-ink">{label}</button>)}</div>}
        <Field label="Dépense"><Input required maxLength={120} value={e.label} onChange={(x) => set({ label: x.target.value })} placeholder="Publicité Instagram" /></Field>
        <Field label="Montant payé (€)"><PriceInput placeholder="0,00" cents={e.amount_cents} onChange={(amount_cents) => set({ amount_cents })} /></Field>
        <Segmented label="Fréquence" value={e.recurrence} onChange={(recurrence) => set({ recurrence })} options={[["once", "Une fois"], ["monthly", "Chaque mois"], ["yearly", "Chaque année"]]} />
        <Field label="Poste"><Select value={e.category} onChange={(x) => set({ category: x.target.value })}>{Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        {e.category === "marketing" && <Field label="Pour quel canal" hint="Sert à calculer le coût d'une inscription"><Select value={e.channel ?? ""} onChange={(x) => set({ channel: x.target.value || null })}><option value="">Général</option>{Object.entries(CHANNELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>}
        <div className="grid grid-cols-2 gap-3"><Field label={again ? "Première échéance" : "Date"}><Input type="date" required value={e.spent_on} onChange={(x) => set({ spent_on: x.target.value })} /></Field>
          {again && <Field label="Dernière" optional><Input type="date" min={e.spent_on} value={e.ends_on ?? ""} onChange={(x) => set({ ends_on: x.target.value || null })} /></Field>}</div>
        <Field label="Note" optional><Textarea rows={2} maxLength={500} value={e.note ?? ""} onChange={(x) => set({ note: x.target.value })} /></Field>
        {e.id && <><Button variant="ghost" className="w-full !text-danger" disabled={busy} onClick={() => run("DELETE")}>Supprimer</Button>{again && <p className="text-center text-sm text-ink-muted">Pour arrêter un abonnement sans effacer le passé, remplissez « Dernière » plutôt que de supprimer.</p>}</>}
      </form>
    </Sheet>
  );
}

function SettingsSheet({ b, onClose, onDone }: { b: Budget; onClose: () => void; onDone: (m: string) => void }) {
  const [v, setV] = useState<Record<string, number | null>>(() => Object.fromEntries(b.categories.map((c) => [c.key, c.budget_cents])));
  const [rate, setRate] = useState(b.charges_rate == null ? "" : String(b.charges_rate).replace(".", ","));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    const r = rate.trim() ? Number(rate.replace(",", ".")) : null;
    if (r !== null && !(r >= 0 && r <= 100)) { setError("Le taux doit être compris entre 0 et 100."); return; }
    setBusy(true);
    try { await api("/crm/pilotage/reglages", { method: "PUT", body: { budgets: Object.fromEntries(Object.entries(v).filter(([, x]) => x)), charges_rate: r } }); onDone("Budget enregistré"); } catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  return (
    <Sheet title="Régler le budget" onClose={onClose} footer={<div className="space-y-2">{error && <Alert>{error}</Alert>}<Button form="bset" type="submit" size="lg" className="w-full" loading={busy}>Enregistrer</Button></div>}>
      <form id="bset" className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <p className="text-sm text-ink-muted">Budget de chaque mois, en euros. Laissez vide pour ne pas fixer de limite.</p>
        {b.categories.map((c) => <Field key={c.key} label={c.label}><PriceInput placeholder="Pas de budget" cents={v[c.key]} onChange={(x) => setV({ ...v, [c.key]: x })} /></Field>)}
        <Field label="Cotisations et impôts (% du CA)" hint="Votre taux de micro-entrepreneur, à lire sur votre dernière déclaration. Sert à estimer ce qu'il reste."><Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="Non calculé" /></Field>
      </form>
    </Sheet>
  );
}
