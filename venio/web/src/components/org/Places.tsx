"use client";
// Mes établissements : une ligne par lieu, l'essentiel du jour, et passer de l'un à l'autre.
import { ArrowRight, Building2, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { PageSkeleton } from "@/components/motion";
import { Alert, Badge, Button, Card, Field, Input, Select, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { money } from "@/lib/money";
import { withBase } from "@/lib/routes";

type Nums = { today: number; week: number; messages: number; calls: number; value_30d_cents: number };
type Place = Nums & { id: string; name: string; slug: string; city: string | null; role: string; current: boolean; blocked: boolean };
type Data = { places: Place[]; total: Nums; can_add: boolean; verticals: { code: string; label: string }[] };

export function Places() {
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState("");
  const [f, setF] = useState({ name: "", vertical: "" });
  const load = () => api<Data>("/organisation").then(setD).catch((e) => setError(errorMessage(e)));
  useEffect(() => { load(); }, []);
  const go = async (id: string) => { setBusy(id); try { await api("/auth/switch", { method: "POST", body: { tenant_id: id } }); window.location.href = withBase("/app"); } catch (e) { setError(errorMessage(e)); setBusy(""); } };
  const add = async (e: React.FormEvent) => { e.preventDefault(); setBusy("add"); setError(""); try { await api("/organisation", { method: "POST", body: f }); toast("Établissement créé"); setAdding(false); setF({ name: "", vertical: "" }); await load(); } catch (err) { setError(errorMessage(err)); } setBusy(""); };
  if (!d) return error ? <Alert>{error}</Alert> : <PageSkeleton rows={3} />;
  const line = (n: Nums) => [["Aujourd'hui", n.today], ["7 jours", n.week], ["À traiter", n.messages + n.calls], ["30 derniers jours", money(n.value_30d_cents)]] as const;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-semibold tracking-tight">Établissements</h1><p className="mt-1 text-ink-muted">Chaque lieu a sa page, son agenda, son équipe et ses clients.</p></div>{d.can_add && <Button variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)}>Ajouter un lieu</Button>}</div>
      {error && !adding && <Alert>{error}</Alert>}
      {d.places.length > 1 && <div className="night-panel rounded-frame p-5 shadow-float md:p-7"><p className="text-sm text-white/70">Tous vos lieux</p><dl className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-4">{line(d.total).map(([l, v]) => <div key={l}><dd className="tabular font-display text-2xl font-semibold">{v}</dd><dt className="text-sm text-white/70">{l}</dt></div>)}</dl></div>}
      <ul className="grid gap-4 lg:grid-cols-2">{d.places.map((p) => (
        <li key={p.id}><Card className="h-full"><div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sunken"><Building2 aria-hidden className="h-5 w-5" /></span><div className="min-w-0 flex-1"><h2 className="truncate font-semibold">{p.name}</h2><p className="text-sm text-ink-muted">{p.city ?? "Adresse à compléter"}</p></div>{p.current ? <Badge tone="accent">Ouvert ici</Badge> : p.blocked && <Badge tone="warning">Abonnement à activer</Badge>}</div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">{line(p).map(([l, v]) => <div key={l}><dd className="tabular text-lg font-semibold">{v}</dd><dt className="text-ink-muted">{l}</dt></div>)}</dl>
          {!p.current && <Button className="mt-4" size="sm" variant="secondary" loading={busy === p.id} onClick={() => go(p.id)}>Ouvrir ce lieu<ArrowRight aria-hidden className="h-4 w-4" /></Button>}</Card></li>))}</ul>
      <p className="text-sm text-ink-muted">Les 30 derniers jours additionnent le prix affiché des rendez-vous honorés, pas les encaissements.</p>
      {adding && <Sheet guard title="Ajouter un lieu" onClose={() => setAdding(false)}><form onSubmit={add} className="space-y-4">{error && <Alert>{error}</Alert>}
        <Field label="Nom de l'établissement"><Input required minLength={2} maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ex. Salon Rennes centre" /></Field>
        <Field label="Métier"><Select required value={f.vertical} onChange={(e) => setF({ ...f, vertical: e.target.value })}><option value="" disabled>Choisir…</option>{d.verticals.map((v) => <option key={v.code} value={v.code}>{v.label}</option>)}</Select></Field>
        <Alert kind="info">Chaque lieu a son propre abonnement. Il n&apos;est jamais facturé sans que vous l&apos;activiez.</Alert>
        <Button type="submit" loading={busy === "add"}>Créer le lieu</Button></form></Sheet>}
    </div>
  );
}
