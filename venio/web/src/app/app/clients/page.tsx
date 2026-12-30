"use client";
import { BellRing, ChevronRight, Ellipsis, FileUp, Search, Heart, Trash2, UserPlus, Users } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { ClientSheet } from "@/components/clients/ClientSheet";
import { DuplicatesSheet } from "@/components/clients/Duplicates";
import { ImportSheet, Workbook } from "@/components/clients/Transfer";
import { useMe } from "@/components/AppShell";
import { Alert, Avatar, Badge, Button, Card, EmptyState, Field, IconButton, Input, Select, Tabs, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useVeanio } from "@/lib/veanio";
import { type ClientList, type ClientRow, type Counts, SEGMENTS, SEGMENT_HELP, type Segment, fullName, showDay, showPhone } from "@/lib/clients";
import { PageSkeleton, Pills } from "@/components/motion";
import { euros } from "@/lib/format";
import { DEMO } from "@/lib/routes";

type Entry = { id: string; first_name: string; email: string; phone: string | null; note: string | null; service: string | null;
  created_at: string; notified_count: number };
const PAGE = 50;

export default function ClientsPage() {
  const [tab, setTab] = useState<"clients" | "attente">("clients");
  useEffect(() => { if (new URLSearchParams(window.location.search).get("onglet") === "attente") setTab("attente"); }, []);
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Clients</h1>
      <Tabs label="Clients" value={tab} onChange={setTab} items={[{ value: "clients" as const, label: "Fiches clients" }, { value: "attente" as const, label: "Liste d'attente" }]} />
      {tab === "clients" ? <Suspense fallback={<PageSkeleton rows={5} />}><Clients /></Suspense> : <Waitlist />}
    </div>
  );
}

function Clients() {
  const [q, setQ] = useState("");
  const [segment, setSegment] = useState<Segment>("tous");
  const [list, setList] = useState<ClientRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [choices, setChoices] = useState<{ services: { id: string; name: string }[]; campaigns: { id: string; name: string }[] } | null>(null);
  const [by, setBy] = useState("");   // « prestation:… » ou « campagne:… »
  const [panel, setPanel] = useState<"new" | "doublons" | "import" | "plus" | null>(null), me = useMe(), [az, setAz] = useState(false);
  const [more, setMore] = useState(false);
  const turn = useRef(0);   // seule la dernière recherche s'affiche
  const url = useSearchParams();   // lien direct vers une fiche ou une recherche, y compris depuis cette page
  useEffect(() => { if (!DEMO) api<NonNullable<typeof choices>>("/clients/filters").then(setChoices).catch(() => {}); }, []);
  useEffect(() => { if (url.get("campagne")) setBy(`campagne:${url.get("campagne")}`); if (url.get("q")) setQ(url.get("q")!); const kind = SEGMENTS.find(([k]) => k === url.get("segment")); if (kind) setSegment(kind[0]); if (url.get("fiche")) setOpen(url.get("fiche")); if (url.get("importer") && me.role !== "member" && !DEMO) setPanel("import"); }, [url, me.role]);
  const load = useCallback(async (offset = 0, size = PAGE) => {
    const mine = ++turn.current, p = new URLSearchParams({ limit: String(size), offset: String(offset), ...(!offset && { totaux: "1" }), ...(az && { tri: "nom" }), notes: "1" });
    if (q.trim()) p.set("q", q.trim());
    if (segment !== "tous") p.set("segment", segment);
    if (by) { const [k, v] = by.split(":"); p.set(k, v); }
    try {
      const r = await api<ClientList>(`/clients?${p}`);
      if (mine !== turn.current) return;
      setList((l) => (offset && l ? [...l, ...r.clients.filter((c) => !l.some((x) => x.key === c.key))] : r.clients));
      setTotal(r.total ?? r.clients.length); setError("");
      if (r.counts) setCounts(r.counts);
    } catch (e) { if (mine === turn.current) setError(errorMessage(e)); }
  }, [q, segment, by, az]);
  useEffect(() => { const t = setTimeout(() => load(), 220); return () => clearTimeout(t); }, [load]);
  const refresh = () => load(0, Math.min(300, Math.max(PAGE, list?.length ?? 0)));
  useVeanio(refresh);
  const filtered = !!q.trim() || segment !== "tous" || !!by;

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1"><Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
          <Input type="search" className="pl-[2.35rem]" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, téléphone, mot d'une note…" aria-label="Rechercher un client" /></div>
        {counts && <Button aria-label="Ajouter un client" icon={<UserPlus className="h-4 w-4" />} onClick={() => setPanel("new")}><span className="max-sm:hidden">Ajouter un client</span></Button>}
        {counts && !DEMO && <Button variant="secondary" aria-label="Trier, importer, télécharger" icon={<Ellipsis className="h-4 w-4" />} onClick={() => setPanel("plus")} />}
      </div>
      {counts && <Pills label="Filtrer les clients" value={segment} onChange={setSegment} items={SEGMENTS.filter(([k]) => k === "tous" || k === segment || counts[k] > 0).map(([k, l]) => [k, l, counts[k]] as const)} />}
      {choices && (choices.services.length > 1 || choices.campaigns.length > 0) && (
        <Select aria-label="Filtrer par prestation ou par campagne" value={by} onChange={(e) => setBy(e.target.value)} className="sm:!w-auto">
          <option value="">Toutes les prestations</option>
          <optgroup label="Ont pris ou prévu">{choices.services.map((s) => <option key={s.id} value={`prestation:${s.id}`}>{s.name}</option>)}</optgroup>
          {choices.campaigns.length > 0 && <optgroup label="Ont reçu la campagne">{choices.campaigns.map((c) => <option key={c.id} value={`campagne:${c.id}`}>{c.name}</option>)}</optgroup>}
        </Select>)}
      {SEGMENT_HELP[segment] && <p className="text-sm text-ink-muted">{SEGMENT_HELP[segment]}</p>}
      {!!counts?.doublons && segment === "tous" && !q && (
        <button type="button" onClick={() => setPanel("doublons")} className="press-soft flex w-full items-center gap-3 rounded-card border border-warning/30 bg-warning-soft/60 px-4 py-3 text-left text-sm">
          <Users aria-hidden className="h-5 w-5 shrink-0 text-warning" /><span className="flex-1"><strong className="font-semibold">{counts.doublons} doublon{counts.doublons > 1 && "s"} possible{counts.doublons > 1 && "s"}</strong><span className="block text-ink-muted">Dites-nous si c&apos;est la même personne.</span></span><ChevronRight aria-hidden className="h-4 w-4 text-ink-muted" />
        </button>)}
      {error && <Alert>{error}</Alert>}
      {!list ? !error && <PageSkeleton rows={5} /> : list.length === 0 ? (
        filtered ? <EmptyState title="Aucun client trouvé" action={<Button variant="secondary" onClick={() => { setQ(""); setSegment("tous"); setBy(""); }}>Voir tous les clients</Button>}>Essayez avec le nom, ou seulement la fin du numéro.</EmptyState>
          : <EmptyState title="Pas encore de client" icon={<Users className="h-7 w-7" />} action={counts && <div className="flex flex-wrap justify-center gap-2"><Button onClick={() => setPanel("new")}>Ajouter un client</Button>{me.role !== "member" && !DEMO && <Button variant="secondary" icon={<FileUp className="h-4 w-4" />} onClick={() => setPanel("import")}>Importer ma liste</Button>}</div>}>Chaque personne qui réserve a sa fiche ici, créée toute seule. Vous avez déjà une liste ? Importez-la.</EmptyState>
      ) : (
        <>
          <ul className="overflow-hidden rounded-card bg-surface shadow-card">
            {list.map((c) => (
              <li key={c.key} className="border-b border-line last:border-b-0">
                <button type="button" onClick={() => setOpen(c.key)} className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-sunken/70">
                  <Avatar name={fullName(c)} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5"><span className="min-w-0 break-words font-medium leading-snug text-ink">{fullName(c)}</span>{c.favorite && <Heart aria-label="Favori" className="h-4 w-4 shrink-0 fill-signal text-ink" />}</span>
                    <span className="block text-sm text-ink-muted [overflow-wrap:anywhere]">{showPhone(c.phone) || c.email || "Sans coordonnée"}</span>
                    {(!!c.owes_cents || (c.pack_left != null && c.pack_left <= 2)) && <span className="mt-1 flex flex-wrap gap-1.5">
                      {!!c.owes_cents && <Badge tone="warning">À régler {euros(c.owes_cents)}</Badge>}
                      {c.pack_left != null && c.pack_left <= 2 && <Badge tone={c.pack_left ? "warning" : "bad"}>{c.pack_left ? `Carnet : reste ${c.pack_left}` : "Carnet terminé"}</Badge>}
                    </span>}
                    {c.found && <span className="block text-sm italic text-ink-muted">Note : {c.found}</span>}
                  </span>
                  <span className="shrink-0 text-right text-sm text-ink-muted">
                    {c.to_call ? <Badge tone="warning">À rappeler</Badge> : <span className="block">{c.visits} visite{c.visits > 1 && "s"}</span>}
                    {c.next_visit ? <span className="block text-ink">Prévu le {showDay(c.next_visit).replace(/ \d{4}$/, "")}</span> : c.last_visit && <span className="block">{showDay(c.last_visit)}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {list.length < total && <div className="text-center"><Button variant="secondary" loading={more} onClick={async () => { setMore(true); await load(list.length); setMore(false); }}>Afficher plus</Button><p className="tabular mt-2 text-xs text-ink-muted">{list.length} sur {total}</p></div>}
        </>
      )}
      {panel === "import" && <ImportSheet onClose={() => setPanel(null)} onDone={refresh} />}
      {panel === "plus" && <Sheet title="Ma liste de clients" onClose={() => setPanel(null)}>
        <div className="space-y-6">
          <section><h3 className="mb-2 text-sm font-semibold">Ordre de la liste</h3><Pills label="Ordre de la liste" value={az ? "nom" : "recent"} onChange={(v) => { setAz(v === "nom"); setPanel(null); }} items={[["recent", "Derniers venus"], ["nom", "De A à Z"]] as const} /></section>
          {me.role !== "member" && <section><h3 className="mb-2 text-sm font-semibold">J&apos;ai déjà une liste ailleurs</h3><Button variant="secondary" icon={<FileUp className="h-4 w-4" />} onClick={() => setPanel("import")}>Importer mes clients</Button></section>}
          {me.role === "owner" && <section><h3 className="mb-2 text-sm font-semibold">Garder une copie</h3><Workbook /></section>}
        </div></Sheet>}
      {panel === "new" && <NewClient onClose={() => setPanel(null)} onDone={(key) => { setPanel(null); refresh(); setOpen(key); }} />}
      {panel === "doublons" && <DuplicatesSheet onClose={() => setPanel(null)} onChanged={refresh} />}
      {open && <ClientSheet id={open} onClose={() => setOpen(null)} onChanged={refresh} onOpen={setOpen} />}
    </div>
  );
}

function NewClient({ onClose, onDone }: { onClose: () => void; onDone: (key: string) => void }) {
  const toast = useToast();
  const [f, setF] = useState({ first_name: "", last_name: "", phone: "", email: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try { const r = await api<{ key: string; existing: boolean }>("/clients", { method: "POST", body: f }); toast(r.existing ? "Déjà connu : voici sa fiche" : "Client ajouté", r.existing ? "info" : "success"); onDone(r.key); }
    catch (x) { setError(errorMessage(x)); setBusy(false); }
  };
  return (
    <Sheet guard title="Ajouter un client" onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <div className="grid grid-cols-2 gap-3"><Field label="Prénom"><Input required maxLength={80} value={f.first_name} onChange={set("first_name")} autoComplete="off" /></Field><Field label="Nom" optional><Input maxLength={80} value={f.last_name} onChange={set("last_name")} autoComplete="off" /></Field></div>
        <Field label="Téléphone" optional><Input type="tel" inputMode="tel" maxLength={30} value={f.phone} onChange={set("phone")} autoComplete="off" /></Field>
        <Field label="E-mail" optional><Input type="email" inputMode="email" maxLength={200} value={f.email} onChange={set("email")} autoComplete="off" /></Field>
        <Button type="submit" loading={busy} className="w-full">Ajouter</Button>
      </form>
    </Sheet>
  );
}

function Waitlist() {
  const toast = useToast();
  const [rows, setRows] = useState<Entry[] | null>(null);
  const load = useCallback(() => api<{ entries: Entry[] }>("/waitlist").then((r) => setRows(r.entries)).catch((e) => toast(errorMessage(e), "error")), [toast]);
  useEffect(() => { load(); }, [load]);
  const remove = async (id: string) => { await api(`/waitlist/${id}`, { method: "DELETE" }).catch(() => {}); load(); };
  return (
    <div className="space-y-3">
      <p className="flex items-start gap-2 text-sm text-ink-muted"><BellRing aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
        Les visiteurs qui ne trouvent pas de créneau s&apos;inscrivent depuis votre page. Dès qu&apos;un rendez-vous est annulé, les 10 premiers reçoivent un e-mail : le premier qui réserve prend la place.</p>
      {!rows ? <PageSkeleton rows={3} /> : rows.length === 0 ? <Card><p className="text-sm text-ink-muted">Personne en attente.</p></Card> : (
        <ul className="divide-y divide-line rounded-frame border border-line bg-surface">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span>
                <span className="font-medium">{r.first_name}</span> · {r.phone ?? r.email}
                <span className="block text-ink-muted">{r.service ?? "Toute prestation"}{r.note ? ` · ${r.note}` : ""} · inscrit le {showDay(r.created_at)}{r.notified_count ? ` · prévenu ${r.notified_count} fois` : ""}</span>
              </span>
              <IconButton label="Retirer de la liste" onClick={() => remove(r.id)}><Trash2 className="h-4 w-4" /></IconButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
