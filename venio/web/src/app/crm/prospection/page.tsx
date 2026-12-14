"use client";
import { Download, Mail, MapPin, Navigation, Phone, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PageTitle, useStaff } from "@/components/crm/CrmShell";
import { Alert, Badge, Button, Card, CardHeader, Checkbox, Field, Input, Select, Spinner, Textarea, useToast } from "@/components/ui";
import type { BadgeTone } from "@/components/ui/feedback";
import { api, errorMessage } from "@/lib/api";

type Trade = { key: string; label: string; naf: string[] };
type Found = { siret: string; siren: string; name: string; trade: string; naf: string | null; address: string | null; postal_code: string | null;
  city: string | null; lat: number | null; lng: number | null; manager: string | null; created_on: string | null; headcount: string | null; saved_status: string | null };
type Prospect = Omit<Found, "saved_status"> & { id: string; phone: string | null; email: string | null; website: string | null; status: string;
  assigned_to: string | null; assigned_name: string | null; notes: string | null; next_action_at: string | null; updated_at: string;
  emailed_at: string | null; followup_sent_at: string | null };
type ListResp = { prospects: Prospect[]; counts: Record<string, number>; team: { id: string; name: string }[] };

const STATUS: Record<string, [string, BadgeTone]> = {
  a_visiter: ["À visiter", "info"], visite: ["Visité", "neutral"], rappeler: ["À rappeler", "warning"], interesse: ["Intéressé", "accent"],
  signe: ["Signé", "good"], refus: ["Refus", "bad"], opposition: ["Ne plus contacter", "bad"],
};
const DEMO = process.env.NEXT_PUBLIC_VENIO_DEMO === "1";
const mapsUrl = (p: { name: string; address: string | null }) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name} ${p.address ?? ""}`)}`;

export default function ProspectionPage() {
  const me = useStaff();
  const toast = useToast();
  const [trades, setTrades] = useState<Trade[]>([]);
  const [enrichOn, setEnrichOn] = useState(false);
  const [cps, setCps] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [found, setFound] = useState<{ items: Found[]; total_pages: number; total_results: number } | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState<ListResp | null>(null);
  const [filter, setFilter] = useState({ status: "a_visiter", postal: "", trade: "", mine: false });
  const label = useMemo(() => Object.fromEntries(trades.map((t) => [t.key, t.label])), [trades]);

  useEffect(() => {
    api<{ trades: Trade[]; enrich: boolean }>("/crm/prospects/trades").then((r) => { setTrades(r.trades); setEnrichOn(r.enrich); })
      .catch((e) => toast(errorMessage(e), "error"));
  }, [toast]);
  const qs = useMemo(() => new URLSearchParams(Object.entries({ status: filter.status, postal: filter.postal, trade: filter.trade, mine: filter.mine ? "true" : "" })
    .filter(([, v]) => v)).toString(), [filter]);
  const load = useCallback(() => api<ListResp>(`/crm/prospects?${qs}`).then(setList).catch((e) => toast(errorMessage(e), "error")), [qs, toast]);
  useEffect(() => { load(); }, [load]);

  const search = async (p = 1) => {
    setBusy(true);
    try {
      const r = await api<{ items: Found[]; total_pages: number; total_results: number }>("/crm/prospects/search", {
        method: "POST", body: { postal_codes: cps.split(/[\s,;]+/).filter(Boolean), trades: picked, page: p } });
      setFound(r); setPage(p); setSel(new Set(r.items.filter((i) => !i.saved_status).map((i) => i.siret)));
    } catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(false); }
  };
  const save = async () => {
    if (!found) return;
    const items = found.items.filter((i) => sel.has(i.siret)).map(({ saved_status: _s, ...i }) => i);
    try {
      const r = await api<{ added: number; skipped: number }>("/crm/prospects", { method: "POST", body: { items } });
      toast(`${r.added} prospect${r.added > 1 ? "s" : ""} ajouté${r.added > 1 ? "s" : ""}${r.skipped ? ` (${r.skipped} déjà dans la liste)` : ""}`);
      setFound({ ...found, items: found.items.map((i) => (sel.has(i.siret) ? { ...i, saved_status: i.saved_status ?? "a_visiter" } : i)) });
      setSel(new Set()); await load();
    } catch (e) { toast(errorMessage(e), "error"); }
  };
  const mailable = list?.prospects.filter((p) => p.email && !p.emailed_at && p.status !== "opposition") ?? [];
  const bulkMail = async () => {
    if (!window.confirm(`Envoyer l'email de présentation à ${mailable.length} prospect${mailable.length > 1 ? "s" : ""} ?`)) return;
    try {
      const r = await api<{ sent: number; failed: number }>("/crm/prospects/email", { method: "POST", body: { ids: mailable.slice(0, 50).map((p) => p.id) } });
      toast(`${r.sent} email${r.sent > 1 ? "s" : ""} envoyé${r.sent > 1 ? "s" : ""}${r.failed ? `, ${r.failed} en échec` : ""}`); await load();
    } catch (e) { toast(errorMessage(e), "error"); }
  };
  const tour = list?.prospects.filter((p) => p.address).slice(0, 10) ?? [];
  const tourUrl = tour.length ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(tour[tour.length - 1].address!)}`
    + (tour.length > 1 ? `&waypoints=${encodeURIComponent(tour.slice(0, -1).map((p) => p.address).join("|"))}` : "") + "&travelmode=driving" : "";

  return (
    <div className="space-y-6">
      <PageTitle title="Prospection" sub="Trouvez les entreprises actives d'un secteur dans la base publique SIRENE, puis organisez vos visites." />

      <Card>
        <CardHeader title="Trouver des entreprises" description="Codes postaux (jusqu'à 10) et métiers. Sources : base SIRENE de l'Insee via l'API Recherche d'entreprises (data.gouv.fr)." />
        <div className="grid gap-4">
          <Field label="Codes postaux" hint="Séparés par des virgules, par exemple 35310, 35000">
            <Input inputMode="numeric" value={cps} onChange={(e) => setCps(e.target.value)} placeholder="35310, 35170" />
          </Field>
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-ink">Métiers</legend>
            <div className="flex flex-wrap gap-2">
              {trades.map((t) => {
                const on = picked.includes(t.key);
                return (
                  <button key={t.key} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((k) => k !== t.key) : [...picked, t.key])}
                    className={`rounded-full border px-3 py-1.5 text-sm ${on ? "border-ink bg-ink text-white" : "border-line-strong bg-surface text-ink hover:bg-sunken"}`}>{t.label}</button>
                );
              })}
            </div>
          </fieldset>
          <div><Button icon={<Search className="h-4 w-4" />} loading={busy} disabled={!cps.trim() || picked.length === 0} onClick={() => search(1)}>Rechercher</Button></div>
        </div>

        {found && (
          <div className="mt-6 border-t border-line pt-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-ink-muted">{found.total_results} entreprise{found.total_results > 1 ? "s" : ""} · page {page} / {found.total_pages}</p>
              <div className="flex flex-wrap gap-2">
                {page > 1 && <Button variant="secondary" size="sm" onClick={() => search(page - 1)}>Page précédente</Button>}
                {page < found.total_pages && <Button variant="secondary" size="sm" onClick={() => search(page + 1)}>Page suivante</Button>}
                {me.can.edit && <Button size="sm" disabled={sel.size === 0} onClick={save}>Ajouter à ma liste ({sel.size})</Button>}
              </div>
            </div>
            {found.items.length === 0 ? <p className="text-sm text-ink-muted">Aucune entreprise active trouvée sur cette page.</p> : (
              <ul className="divide-y divide-line">
                {found.items.map((i) => (
                  <li key={i.siret} className="flex gap-3 py-3">
                    <input type="checkbox" aria-label={`Sélectionner ${i.name}`} className="mt-1 h-4 w-4" disabled={!!i.saved_status} checked={sel.has(i.siret)}
                      onChange={(e) => { const s = new Set(sel); if (e.target.checked) s.add(i.siret); else s.delete(i.siret); setSel(s); }} />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-ink">{i.name} {i.saved_status && <Badge tone={STATUS[i.saved_status]?.[1] ?? "neutral"}>{STATUS[i.saved_status]?.[0] ?? "Dans la liste"}</Badge>}</p>
                      <p className="text-sm text-ink-muted">{label[i.trade] ?? i.naf}{i.manager && ` · ${i.manager}`}{i.headcount && ` · ${i.headcount}`}</p>
                      <p className="text-sm text-ink-muted">{i.address}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Card>

      <Card padded={false}>
        <div className="space-y-4 p-5">
          <CardHeader title="Ma liste de prospection" action={!DEMO && (
            <a href={`/api/crm/prospects/export.csv?${qs}`} className="inline-flex items-center gap-1.5 rounded-control border border-line-strong bg-surface px-3 py-1.5 text-sm font-medium hover:bg-sunken">
              <Download aria-hidden className="h-4 w-4" />CSV</a>)} />
          <div className="flex flex-wrap gap-2">
            {Object.entries(STATUS).map(([k, [l]]) => (
              <button key={k} type="button" aria-pressed={filter.status === k} onClick={() => setFilter({ ...filter, status: filter.status === k ? "" : k })}
                className={`rounded-full border px-3 py-1 text-sm ${filter.status === k ? "border-ink bg-ink text-white" : "border-line-strong bg-surface"}`}>
                {l} <span className="tabular opacity-70">{list?.counts[k] ?? 0}</span></button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Input aria-label="Filtrer par code postal" placeholder="Code postal" inputMode="numeric" value={filter.postal} onChange={(e) => setFilter({ ...filter, postal: e.target.value })} />
            <Select aria-label="Filtrer par métier" value={filter.trade} onChange={(e) => setFilter({ ...filter, trade: e.target.value })}>
              <option value="">Tous les métiers</option>{trades.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </Select>
            <Checkbox label="Mes prospects" checked={filter.mine} onChange={(e) => setFilter({ ...filter, mine: e.target.checked })} />
          </div>
          {me.can.edit && mailable.length > 0 && (
            <Button variant="secondary" size="sm" icon={<Mail className="h-4 w-4" />} onClick={bulkMail}>
              Envoyer la présentation par email ({Math.min(mailable.length, 50)})</Button>)}
          <p className="text-xs text-ink-muted">Emails envoyés au nom du commercial, réponses vers veniopro.contact@gmail.com, avec signature et lien de désinscription. Passer un prospect en « Visité » ou « Intéressé » envoie automatiquement, une seule fois, le message de suivi s&apos;il a un email.</p>
          {tourUrl && <a href={tourUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-signal-strong underline underline-offset-2">
            <Navigation aria-hidden className="h-4 w-4" />Itinéraire de tournée ({tour.length} adresse{tour.length > 1 ? "s" : ""})</a>}
        </div>
        {!list ? <div className="p-5"><Spinner /></div> : list.prospects.length === 0
          ? <p className="px-5 pb-5 text-sm text-ink-muted">Aucun prospect pour ces filtres. Lancez une recherche ci-dessus.</p>
          : <ul className="divide-y divide-line border-t border-line">{list.prospects.map((p) => (
              <ProspectRow key={p.id} p={p} label={label[p.trade] ?? p.trade} team={list.team} canEdit={me.can.edit} enrichOn={enrichOn} onSaved={load} />))}</ul>}
      </Card>
      <SignatureCard />
      <p className="text-xs text-ink-muted">Prospection entre professionnels : présentez-vous, proposez à chaque entreprise de ne plus être contactée (statut « Ne plus contacter »). Les fiches sans échange depuis 3 ans sont supprimées automatiquement.</p>
    </div>
  );
}

function ProspectRow({ p, label, team, canEdit, enrichOn, onSaved }:
  { p: Prospect; label: string; team: { id: string; name: string }[]; canEdit: boolean; enrichOn: boolean; onSaved: () => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ status: p.status, phone: p.phone ?? "", email: p.email ?? "", website: p.website ?? "", notes: p.notes ?? "",
    assigned_to: p.assigned_to ?? "", next_action_at: p.next_action_at ?? "" });
  const [g, setG] = useState<{ phone?: string; website?: string; maps_url?: string; found: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      const r = await api<{ followup_sent?: boolean }>(`/crm/prospects/${p.id}`, { method: "PATCH", body: { ...f, assigned_to: f.assigned_to || null, next_action_at: f.next_action_at || null } });
      toast(r.followup_sent ? "Prospect enregistré, email de suivi envoyé" : "Prospect enregistré"); onSaved();
    } catch (e) { toast(errorMessage(e), "error"); } finally { setSaving(false); }
  };
  const sendIntro = async () => {
    try {
      const r = await api<{ sent: number }>("/crm/prospects/email", { method: "POST", body: { ids: [p.id] } });
      toast(r.sent ? "Email de présentation envoyé" : "Email non envoyé (adresse manquante ou déjà envoyé)", r.sent ? undefined : "error"); onSaved();
    } catch (e) { toast(errorMessage(e), "error"); }
  };
  const lookup = async () => {
    try { setG(await api(`/crm/prospects/${p.id}/enrich`, { method: "POST" })); } catch (e) { toast(errorMessage(e), "error"); }
  };
  const [st, tone] = STATUS[p.status] ?? [p.status, "neutral" as BadgeTone];
  return (
    <li className="px-5 py-4">
      <button type="button" className="flex w-full items-start justify-between gap-3 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="min-w-0">
          <span className="block font-medium text-ink">{p.name}</span>
          <span className="block text-sm text-ink-muted">{label}{p.manager && ` · ${p.manager}`}</span>
          <span className="block text-sm text-ink-muted">{p.address}</span>
        </span>
        <span className="shrink-0 text-right"><Badge tone={tone}>{st}</Badge>{p.next_action_at && <span className="mt-1 block text-xs text-ink-muted">{p.next_action_at}</span>}</span>
      </button>
      <div className="mt-2 flex flex-wrap gap-4 text-sm">
        <a href={mapsUrl(p)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2"><MapPin aria-hidden className="h-4 w-4" />Plan</a>
        {p.phone && <a href={`tel:${p.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1 underline underline-offset-2"><Phone aria-hidden className="h-4 w-4" />{p.phone}</a>}
        {p.email && <a href={`mailto:${p.email}`} className="underline underline-offset-2">{p.email}</a>}
      </div>
      {open && (
        <div className="mt-4 grid gap-3 rounded-card border border-line bg-sunken/40 p-4">
          {p.status === "opposition" ? <Alert kind="info">Cette entreprise ne souhaite plus être contactée.</Alert> : <>
            {enrichOn && (
              <div className="text-sm">
                <Button variant="secondary" size="sm" onClick={lookup}>Chercher téléphone et site (Google)</Button>
                {g && (g.found ? (
                  <p className="mt-2 text-ink-muted">Google : {g.phone ?? "pas de téléphone"}{g.website && <> · <a className="underline" href={g.website} target="_blank" rel="noreferrer">site</a></>}
                    {canEdit && (g.phone || g.website) && <> · <button type="button" className="font-medium text-signal-strong underline"
                      onClick={() => setF({ ...f, phone: g.phone ?? f.phone, website: g.website ?? f.website })}>Utiliser</button></>}</p>
                ) : <p className="mt-2 text-ink-muted">Aucune fiche Google trouvée.</p>)}
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Statut"><Select value={f.status} disabled={!canEdit} onChange={(e) => setF({ ...f, status: e.target.value })}>
                {Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              <Field label="Commercial"><Select value={f.assigned_to} disabled={!canEdit} onChange={(e) => setF({ ...f, assigned_to: e.target.value })}>
                <option value="">Personne</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
              <Field label="Téléphone"><Input type="tel" value={f.phone} disabled={!canEdit} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
              <Field label="Email"><Input type="email" value={f.email} disabled={!canEdit} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
              <Field label="Site web"><Input value={f.website} disabled={!canEdit} onChange={(e) => setF({ ...f, website: e.target.value })} /></Field>
              <Field label="Prochaine action"><Input type="date" value={f.next_action_at} disabled={!canEdit} onChange={(e) => setF({ ...f, next_action_at: e.target.value })} /></Field>
            </div>
            <Field label="Notes"><Textarea value={f.notes} disabled={!canEdit} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Compte rendu de la visite, objections, rappel prévu…" /></Field>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              {canEdit && p.email && !p.emailed_at && <Button variant="secondary" size="sm" icon={<Mail className="h-4 w-4" />} onClick={sendIntro}>Envoyer la présentation</Button>}
              {p.emailed_at && <span className="text-ink-muted">Présentation envoyée le {p.emailed_at.slice(0, 10)}</span>}
              {p.followup_sent_at && <span className="text-ink-muted">Suivi envoyé le {p.followup_sent_at.slice(0, 10)}</span>}
            </div>
            <p className="text-xs text-ink-muted">SIRET {p.siret}{p.created_on && ` · créée le ${p.created_on}`}{p.headcount && ` · ${p.headcount}`}</p>
            {canEdit && <div><Button loading={saving} onClick={save}>Enregistrer</Button></div>}
          </>}
        </div>
      )}
    </li>
  );
}

function SignatureCard() {
  const toast = useToast();
  const [sig, setSig] = useState<{ name: string; title: string; phone: string; html: string } | null>(null);
  useEffect(() => { api<{ name: string; title: string; phone: string; html: string }>("/crm/prospects/signature").then(setSig).catch(() => {}); }, []);
  if (!sig) return null;
  const save = async () => {
    try { setSig(await api("/crm/prospects/signature", { method: "PUT", body: { name: sig.name, title: sig.title, phone: sig.phone } })); toast("Signature enregistrée"); }
    catch (e) { toast(errorMessage(e), "error"); }
  };
  return (
    <Card>
      <CardHeader title="Ma signature email" description="Ajoutée en bas de chaque email de prospection que vous envoyez, avec le logo Veanio." />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Nom affiché"><Input value={sig.name} onChange={(e) => setSig({ ...sig, name: e.target.value })} /></Field>
        <Field label="Fonction"><Input value={sig.title} onChange={(e) => setSig({ ...sig, title: e.target.value })} placeholder="Équipe Veanio" /></Field>
        <Field label="Téléphone"><Input type="tel" value={sig.phone} onChange={(e) => setSig({ ...sig, phone: e.target.value })} placeholder="06 12 34 56 78" /></Field>
      </div>
      <div className="mt-4 overflow-x-auto rounded-card border border-line bg-white p-4" dangerouslySetInnerHTML={{ __html: sig.html }} />
      <Button className="mt-4" onClick={save}>Enregistrer la signature</Button>
    </Card>
  );
}
