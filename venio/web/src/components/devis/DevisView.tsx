"use client";
// Devis et plans : la liste, les tarifs du professionnel, et ce qui figure en haut de chaque devis. Le plus simple reste de les demander à Veanio.
import { FileText, Plus, Ruler, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Badge, Button, Card, Checkbox, EmptyState, Field, Input, Select, Skeleton, Tabs, Textarea, buttonClass, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { BASES, STATUS, UNITS, UNIT_NAMES, euros, toCents, type Basis, type Company, type Everything, type Item, type PlanRow, type Unit, type Vat } from "@/lib/devis";
import { PlanSheet } from "./PlanSheet";
import { QuoteSheet } from "./QuoteSheet";

const VIEWS = ["devis", "plans", "tarifs", "entreprise"] as const;
type View = (typeof VIEWS)[number];
const day = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

export function DevisView() {
  const params = useSearchParams(), router = useRouter(), view: View = VIEWS.find((v) => v === params.get("vue")) ?? (params.get("plan") ? "plans" : "devis");
  const [d, setD] = useState<Everything | null>(null), [plans, setPlans] = useState<PlanRow[]>([]), [error, setError] = useState(""), [item, setItem] = useState<Item | "new" | null>(null);
  const load = useCallback(() => Promise.all([api<Everything>("/devis"), api<PlanRow[]>("/plans-cotes")]).then(([a, b]) => { setD(a); setPlans(b); }).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);
  const go = (q: string) => router.replace(`/app/devis${q}`, { scroll: false });
  const quote = params.get("devis"), plan = params.get("plan");
  const talk = <Link href="/app/assistant" className={buttonClass("primary")}><Sparkles aria-hidden className="h-4 w-4" />Demander à Veanio</Link>;
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-title font-semibold tracking-tight">Devis et plans</h1><p className="mt-1 text-ink-muted">Dites ce qu&apos;il vous faut, Veanio calcule et dessine.</p></div>{talk}</header>
      {error && <Alert>{error}</Alert>}
      {!d ? !error && <Skeleton className="h-64" /> : !d.ready ? <Alert kind="info">Cette rubrique arrive dans quelques minutes, la mise à jour est en cours.</Alert> : <>
        <Tabs label="Devis et plans" value={view} onChange={(v) => go(v === "devis" ? "" : `?vue=${v}`)} items={[{ value: "devis", label: "Devis" }, { value: "plans", label: "Plans" }, { value: "tarifs", label: "Mes tarifs" }, { value: "entreprise", label: "Mon entreprise" }]} />
        {view === "devis" && (d.quotes.length ? (
          <ul className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card">{d.quotes.map((q) => (
            <li key={q.id}><button type="button" onClick={() => go(`?devis=${q.id}`)} className="press-soft flex w-full items-center gap-4 px-4 py-3.5 text-left hover:bg-sunken/60">
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{q.client_name || "Sans client"}</span><span className="block truncate text-sm text-ink-muted">{q.number}, {q.title}, {day(q.created_at)}</span></span>
              <span className="flex shrink-0 flex-col items-end gap-1"><span className="font-medium tabular-nums">{euros(q.total_ttc)}</span><Badge tone={STATUS[q.status].tone}>{STATUS[q.status].label}</Badge></span></button></li>))}</ul>
        ) : <EmptyState icon={<FileText className="h-6 w-6" />} title="Votre premier devis" action={d.items.length ? talk : <Button onClick={() => go("?vue=tarifs")}>Ajouter mes tarifs</Button>}>
          {d.items.length ? "Dites par exemple « Devis pour Morel, salle de bain 3 m sur 2,40, hauteur 2,50, carrelage au sol et peinture ». Les surfaces et le total se calculent seuls." : "Commencez par vos prestations et vos prix. Ensuite, donnez les dimensions d'une pièce : le devis se calcule tout seul."}</EmptyState>)}
        {view === "plans" && (plans.length ? (
          <ul className="grid gap-4 sm:grid-cols-2">{plans.map((p) => (
            <li key={p.id}><button type="button" onClick={() => go(`?plan=${p.id}`)} className="press-soft w-full overflow-hidden rounded-card bg-surface text-left shadow-card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.svg} alt="" className="aspect-[3/2] w-full bg-white object-contain p-2" /><span className="block px-4 py-3"><span className="block truncate font-medium">{p.title}</span><span className="text-sm text-ink-muted">{p.client_name ? `${p.client_name}, ` : ""}{day(p.created_at)}</span></span></button></li>))}</ul>
        ) : <EmptyState icon={<Ruler className="h-6 w-6" />} title="Votre premier plan" action={talk}>Envoyez une photo du mur à Veanio et dites ce qui va où, avec les mesures. Il dessine la vue de face et le plan de dessus, cotés.</EmptyState>)}
        {view === "tarifs" && <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3"><p className="max-w-xl text-ink-muted">Vos prix hors taxes. Dictez-les à Veanio (« Carrelage au sol 45 € du m² ») ou ajoutez-les ici.</p>{d.can_set && <Button variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setItem("new")}>Ajouter un tarif</Button>}</div>
          {d.items.length > 0 && <ul className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card">{d.items.map((x) => (
            <li key={x.id}><button type="button" disabled={!d.can_set} onClick={() => setItem(x)} className="press-soft flex w-full items-center justify-between gap-4 px-4 py-3 text-left hover:bg-sunken/60">
              <span className="min-w-0"><span className="block font-medium">{x.name}</span><span className="text-sm text-ink-muted">{BASES[x.basis]}{x.waste_pct > 0 && `, ${x.waste_pct} % de chutes`}</span></span><span className="shrink-0 tabular-nums">{euros(x.price_cents)} / {UNITS[x.unit]}</span></button></li>))}</ul>}
        </section>}
        {view === "entreprise" && <CompanyForm start={d.company} missing={d.missing} can={d.can_set} onSaved={load} />}
      </>}
      {item && <ItemSheet item={item === "new" ? null : item} onClose={() => setItem(null)} onSaved={() => { setItem(null); load(); }} />}
      {quote && d?.ready && <QuoteSheet id={quote} items={d.items} onClose={() => go("")} onChanged={load} onOpen={(id) => go(`?devis=${id}`)} />}
      {plan && <PlanSheet id={plan} onClose={() => go("?vue=plans")} onChanged={load} />}
    </div>
  );
}

function ItemSheet({ item, onClose, onSaved }: { item: Item | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast(), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [f, setF] = useState({ name: item?.name ?? "", unit: item?.unit ?? "m2" as Unit, basis: item?.basis ?? "" as Basis | "", price: item ? String(item.price_cents / 100).replace(".", ",") : "", vat: item?.vat ?? "" as Vat | "", waste: String(item?.waste_pct ?? 0) });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const save = async () => {
    const cents = toCents(f.price);
    if (!f.name.trim() || cents === null) { setError("Donnez un nom et un prix."); return; }
    setBusy(true); setError("");
    try { await api(`/devis/tarifs${item ? `/${item.id}` : ""}`, { method: item ? "PUT" : "POST", body: { name: f.name, unit: f.unit, basis: f.basis || null, price_cents: cents, vat: f.vat || null, waste_pct: Math.min(50, Math.max(0, Math.round(Number(f.waste) || 0))) } }); toast("Tarif enregistré"); onSaved(); }
    catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  const remove = async () => { setBusy(true); try { await api(`/devis/tarifs/${item!.id}`, { method: "DELETE" }); toast("Tarif retiré"); onSaved(); } catch (e) { setError(errorMessage(e)); setBusy(false); } };
  const surface = f.unit === "m2" || f.unit === "ml";
  return (
    <Sheet title={item ? "Modifier le tarif" : "Nouveau tarif"} onClose={onClose} footer={<div className="flex flex-wrap gap-2"><Button loading={busy} onClick={save}>Enregistrer</Button>{item && <Button variant="ghost" disabled={busy} icon={<Trash2 className="h-4 w-4" />} onClick={remove}>Retirer de la liste</Button>}</div>}>
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label="Prestation"><Input value={f.name} maxLength={160} onChange={(e) => set({ name: e.target.value })} placeholder="Pose de carrelage au sol" /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Prix hors taxes"><Input value={f.price} inputMode="decimal" onChange={(e) => set({ price: e.target.value })} placeholder="45,00" /></Field>
          <Field label="Par"><Select value={f.unit} onChange={(e) => set({ unit: e.target.value as Unit, basis: "" })}>{Object.entries(UNIT_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field></div>
        {surface && <Field label="Ce qui se mesure" hint="Avec les dimensions de la pièce, Veanio trouve la quantité."><Select value={f.basis} onChange={(e) => set({ basis: e.target.value as Basis | "" })}><option value="">Selon le nom de la prestation</option>{Object.entries(BASES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>}
        <div className="grid grid-cols-2 gap-3"><Field label="TVA"><Select value={f.vat} onChange={(e) => set({ vat: e.target.value as Vat | "" })}><option value="">Taux habituel</option><option value="5.5">5,5 %</option><option value="10">10 %</option><option value="20">20 %</option><option value="0">0 %</option></Select></Field>
          {surface && <Field label="Chutes, en %"><Input value={f.waste} inputMode="numeric" onChange={(e) => set({ waste: e.target.value })} /></Field>}</div>
      </div>
    </Sheet>
  );
}

function CompanyForm({ start, missing, can, onSaved }: { start: Company; missing: string[]; can: boolean; onSaved: () => void }) {
  const toast = useToast(), [c, setC] = useState(start), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const set = (p: Partial<Company>) => setC((x) => ({ ...x, ...p }));
  const text = (k: "nom" | "statut" | "adresse" | "telephone" | "email" | "siret" | "tva" | "assurance", label: string, hint?: string, placeholder?: string) => <Field label={label} hint={hint}><Input value={c[k]} disabled={!can} placeholder={placeholder} onChange={(e) => set({ [k]: e.target.value })} /></Field>;
  const save = async () => { setBusy(true); setError(""); try { await api("/devis/entreprise", { method: "PUT", body: c }); toast("Informations enregistrées"); onSaved(); } catch (e) { setError(errorMessage(e)); } setBusy(false); };
  return (
    <Card className="space-y-5">
      <p className="text-ink-muted">Ces informations figurent sur chaque devis.{missing.length > 0 && <> Il manque : <span className="font-medium text-ink">{missing.join(", ")}</span>.</>}</p>
      {error && <Alert>{error}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        {text("nom", "Nom de l'entreprise")}{text("statut", "Statut", undefined, "Entreprise individuelle, SARL au capital de…")}
        {text("adresse", "Adresse", undefined, "12 rue des Lilas, 35000 Rennes")}{text("siret", "SIRET", "14 chiffres")}
        {text("telephone", "Téléphone")}{text("email", "E-mail")}
        <Field label="TVA" hint="En cas de doute, demandez à votre comptable."><Select value={c.regime} disabled={!can} onChange={(e) => set({ regime: e.target.value as Company["regime"] })}><option value="">À choisir</option><option value="franchise">Je ne facture pas la TVA (franchise)</option><option value="tva">Je facture la TVA</option></Select></Field>
        {c.regime === "tva" && <><Field label="Taux habituel"><Select value={c.taux} disabled={!can} onChange={(e) => set({ taux: e.target.value as Company["taux"] })}><option value="10">10 % (rénovation d&apos;un logement)</option><option value="20">20 %</option><option value="5.5">5,5 % (rénovation énergétique)</option></Select></Field>{text("tva", "Numéro de TVA")}</>}
        {text("assurance", "Assurance professionnelle", "Assureur, numéro de contrat, zone couverte. La décennale est obligatoire pour les travaux du bâtiment.")}
        <Field label="Validité du devis, en jours"><Input type="number" min={1} max={365} disabled={!can} value={c.validite} onChange={(e) => set({ validite: Number(e.target.value) })} /></Field>
        <Field label="Acompte à la signature, en %"><Input type="number" min={0} max={100} disabled={!can} value={c.acompte} onChange={(e) => set({ acompte: Number(e.target.value) })} /></Field>
      </div>
      <Field label="Conditions" optional><Textarea rows={3} maxLength={600} disabled={!can} value={c.conditions} onChange={(e) => set({ conditions: e.target.value })} placeholder="Solde à la fin des travaux, sous 30 jours." /></Field>
      <Checkbox label="Mes devis sont gratuits" checked={c.gratuit} disabled={!can} onChange={(e) => set({ gratuit: e.target.checked })} />
      {can ? <Button loading={busy} onClick={save}>Enregistrer</Button> : <p className="text-sm text-ink-muted">Seul le responsable peut modifier ces informations.</p>}
    </Card>
  );
}
