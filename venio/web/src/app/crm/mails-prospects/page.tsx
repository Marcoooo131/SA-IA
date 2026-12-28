"use client";
// Mails de prospection par code postal : on donne des codes postaux, on relit chaque message, on lit les réponses.
import { ArrowLeft, ChevronDown, ExternalLink, LayoutTemplate, Mail, MapPin, Pause, Play, RotateCcw, Send, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageTitle, useStaff } from "@/components/crm/CrmShell";
import { PageSkeleton } from "@/components/motion";
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Field, IconButton, Input, Select, Tabs, Textarea, cx, useToast } from "@/components/ui";
import type { BadgeTone } from "@/components/ui/feedback";
import { api, errorMessage } from "@/lib/api";
import { sinceLabel } from "@/lib/crm";

type Template = "direct" | "presentation";
type Templates = { choice: Template; ready: boolean; items: { key: Template; label: string }[] };
type Text = { subject: string; body: string };
type Zone = { id: string; postal_code: string; trades: string[]; status: "attente" | "en_cours" | "termine" | "erreur"; companies: number; with_email: number; detail: string | null };
type Overview = { mailbox: { configured: boolean; address: string | null; paused: boolean; daily_cap: number; sent_today: number; in_hours: boolean; checked_at: string | null; error: string | null };
  zones: Zone[]; unread: number; counts: { a_valider: number; en_file: number; envoye: number; echec: number }; trades: { key: string; label: string }[]; templates?: Templates };
type Msg = { id: string; prospect_id: string; kind: "premier" | "relance"; status: string; subject: string; body: string; error: string | null; at: string | null; display_name: string; trade_label: string;
  city: string | null; postal_code: string | null; email: string; email_source: string | null; website: string | null; observation: string | null; answered: boolean; template?: Template };
type ThreadRow = { id: string; display_name: string; trade_label: string; city: string | null; status: string; preview: string; at: string; automatic: boolean; unread: boolean; answered: boolean };
type Conversation = { prospect: { id: string; display_name: string; trade_label: string; city: string | null; email: string | null; phone: string | null; website: string | null; status: string };
  messages: { id: string; kind: "premier" | "relance" | "reponse" | "recu"; subject: string; body: string; automatic: boolean; at: string; author: string | null }[]; can_reply: boolean };
type View = "a_valider" | "reponses" | "envoyes";

const ZONE: Record<Zone["status"], [string, BadgeTone]> = { attente: ["En attente", "neutral"], en_cours: ["Recherche en cours", "info"], termine: ["Terminé", "good"], erreur: ["À relancer", "bad"] };
const SENT: Record<string, [string, BadgeTone]> = { en_file: ["Part bientôt", "info"], envoi: ["Envoi en cours", "info"], envoye: ["Envoyé", "good"], echec: ["Non remis", "bad"] };
const PATH = "/crm/prospect-mails";
const link = "inline-flex items-center gap-1 underline underline-offset-2";
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

export default function ProspectMailsPage() {
  const [id, setId] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const read = () => setId(new URLSearchParams(window.location.search).get("id"));
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const go = (v: string | null) => { window.history.pushState(null, "", v ? `?id=${v}` : `${window.location.pathname}${v === null ? "?vue=reponses" : ""}`); setId(v); window.scrollTo(0, 0); };
  if (id === undefined) return <PageSkeleton />;
  return id ? <ConversationView id={id} back={() => go(null)} /> : <Home open={go} />;
}

function Home({ open }: { open: (id: string) => void }) {
  const me = useStaff(), toast = useToast();
  const [o, setO] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>("a_valider");
  const [round, setRound] = useState(0);   // les mails à relire ont été réécrits
  const load = useCallback(() => api<Overview>(PATH).then((r) => { setO(r); setError(""); }).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { if (new URLSearchParams(window.location.search).get("vue") === "reponses") setView("reponses"); load(); }, [load]);
  const working = o?.zones.some((z) => z.status === "attente" || z.status === "en_cours");
  useEffect(() => { const t = setInterval(load, working ? 10_000 : 60_000); return () => clearInterval(t); }, [load, working]);
  if (error && !o) return <><PageTitle title="Mails prospects" /><Alert>{error}</Alert></>;
  if (!o) return <PageSkeleton rows={4} />;
  const box = o.mailbox;
  const setBox = async (body: { paused?: boolean; daily_cap?: number }) => { try { await api(`${PATH}/mailbox`, { method: "PATCH", body }); await load(); } catch (e) { toast(errorMessage(e), "error"); } };
  const templates = o.templates?.ready ? o.templates : undefined;
  const setTemplate = async (template: Template) => {
    try {
      const { rewritten } = await api<{ rewritten: number }>(`${PATH}/template`, { method: "PUT", body: { template } });
      toast(rewritten ? `Modèle changé, ${plural(rewritten, "mail réécrit", "mails réécrits")}` : "Modèle changé pour les prochains mails");
      setRound((n) => n + 1); await load();
    } catch (e) { toast(errorMessage(e), "error"); }
  };
  return (
    <div className="space-y-6">
      <PageTitle title="Mails prospects" sub="Donnez un code postal : Veanio trouve les adresses, prépare un mail par entreprise, vous relisez, il part, et les réponses arrivent ici." />
      {!box.configured && <Alert kind="info" title="La boîte Gmail n'est pas encore reliée">La recherche et la préparation fonctionnent, mais rien ne partira avant. Il faut un mot de passe d&apos;application Google, à coller dans Render.</Alert>}
      {box.error && <Alert title="La boîte mail ne répond pas">{box.error} Les mails validés attendent, aucun n&apos;est perdu.</Alert>}
      <Zones o={o} canEdit={me.can.edit} reload={load} />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-muted">
        <span><strong className="tabular text-ink">{box.sent_today}</strong> envoyé{box.sent_today > 1 ? "s" : ""} aujourd&apos;hui sur {box.daily_cap}</span>
        {o.counts.en_file > 0 && <span>{o.counts.en_file} en file{box.paused ? " (en pause)" : !box.in_hours ? ", départ en semaine de 9 h à 18 h" : ""}</span>}
        {me.can.edit && <>
          <Select aria-label="Mails par jour au plus" className="!w-auto" value={box.daily_cap} onChange={(e) => setBox({ daily_cap: Number(e.target.value) })}>{[5, 10, 15, 20, 25].map((n) => <option key={n} value={n}>{n} par jour</option>)}</Select>
          {templates && <Select aria-label="Modèle de tous les mails à relire et des prochains" className="!w-auto" value={templates.choice} onChange={(e) => setTemplate(e.target.value as Template)}>{templates.items.map((t) => <option key={t.key} value={t.key}>Modèle : {t.label}</option>)}</Select>}
          <Button size="sm" variant="secondary" icon={box.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />} onClick={() => setBox({ paused: !box.paused })}>{box.paused ? "Reprendre" : "Tout mettre en pause"}</Button></>}
      </div>
      <Tabs label="Mails" value={view} onChange={setView} items={[{ value: "a_valider", label: "À valider", count: o.counts.a_valider }, { value: "reponses", label: "Réponses", count: o.unread }, { value: "envoyes", label: "Envoyés", count: o.counts.envoye + o.counts.en_file }]} />
      {view === "a_valider" && <ToApprove key={round} canEdit={me.can.edit} templates={templates?.items ?? []} version={o.counts.a_valider} left={Math.max(0, box.daily_cap - box.sent_today - o.counts.en_file)} reload={load} />}
      {view === "reponses" && <Replies open={open} version={o.unread} />}
      {view === "envoyes" && <SentList version={o.counts.envoye + o.counts.en_file + o.counts.echec} canEdit={me.can.edit} reload={load} />}
      <p className="text-xs text-ink-muted">Adresses publiées par les entreprises : leur site, la liste des entreprises RGE (ADEME, Licence Ouverte) et OpenStreetMap (© les contributeurs d&apos;OpenStreetMap, licence ODbL). Une réponse « STOP » efface l&apos;entreprise et bloque son adresse.</p>
    </div>
  );
}

function Zones({ o, canEdit, reload }: { o: Overview; canEdit: boolean; reload: () => Promise<void> }) {
  const toast = useToast();
  const [cps, setCps] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const label = Object.fromEntries(o.trades.map((t) => [t.key, t.label]));
  const add = async (postal_codes: string[], trades: string[]) => {
    setBusy(true);
    try { await api(`${PATH}/zones`, { method: "POST", body: { postal_codes, trades } }); setCps(""); toast("Recherche lancée, quelques minutes par code postal"); await reload(); } catch (e) { toast(errorMessage(e), "error"); }
    setBusy(false);
  };
  const remove = async (z: Zone) => { try { await api(`${PATH}/zones/${z.id}`, { method: "DELETE" }); await reload(); } catch (e) { toast(errorMessage(e), "error"); } };
  return (
    <Card>
      <CardHeader title="Codes postaux" />
      {canEdit && <div className="grid gap-4">
        <Field label="Où chercher" hint="Jusqu'à 10 à la fois, séparés par des virgules"><Input inputMode="numeric" value={cps} onChange={(e) => setCps(e.target.value)} placeholder="35310, 35170" /></Field>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-ink">Métiers</legend>
          <div className="flex flex-wrap gap-2">{o.trades.map((t) => {
            const on = picked.includes(t.key);
            return <button key={t.key} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((k) => k !== t.key) : [...picked, t.key])}
              className={cx("rounded-full border px-3 py-1.5 text-sm", on ? "border-ink bg-ink text-white" : "border-line-strong bg-surface text-ink hover:bg-sunken")}>{t.label}</button>;
          })}</div>
          <p className="mt-2 text-sm text-ink-muted">Les artisans du bâtiment donnent le plus d&apos;adresses. Pour les coiffeurs et les instituts, visez les villes.</p>
        </fieldset>
        <div><Button loading={busy} icon={<MapPin className="h-4 w-4" />} disabled={!cps.trim() || !picked.length} onClick={() => add(cps.split(/[\s,;]+/).filter(Boolean), picked)}>Chercher les adresses</Button></div>
      </div>}
      {o.zones.length > 0 && <ul className={cx("divide-y divide-line", canEdit && "mt-5 border-t border-line")}>{o.zones.map((z) => (
        <li key={z.id} className="flex items-start justify-between gap-3 py-3">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 font-medium"><span className="tabular">{z.postal_code}</span><Badge tone={ZONE[z.status][1]}>{ZONE[z.status][0]}</Badge></p>
            <p className="text-sm text-ink-muted">{z.trades.map((t) => label[t] ?? t).join(", ")}</p>
            {z.status === "termine" && <p className="text-sm">{plural(z.companies, "entreprise")}, {z.with_email ? plural(z.with_email, "nouveau mail préparé", "nouveaux mails préparés") : "aucune nouvelle adresse mail publiée. Essayez un autre métier ou une ville plus grande."}</p>}
            {z.detail && <p className="text-sm text-danger">{z.detail}</p>}
          </div>
          {canEdit && <div className="flex shrink-0">
            {(z.status === "termine" || z.status === "erreur") && <IconButton label={`Relancer la recherche sur ${z.postal_code}`} onClick={() => add([z.postal_code], z.trades)}><RotateCcw className="h-4 w-4" /></IconButton>}
            <IconButton label={`Retirer ${z.postal_code}`} onClick={() => remove(z)}><Trash2 className="h-4 w-4" /></IconButton></div>}
        </li>))}</ul>}
    </Card>
  );
}

function ToApprove({ canEdit, templates, version, left, reload }: { canEdit: boolean; templates: Templates["items"]; version: number; left: number; reload: () => Promise<void> }) {
  const toast = useToast();
  const [quick, setQuick] = useState(true);
  const [more, setMore] = useState(false);   // continuer au-delà des mails du jour
  const [list, setList] = useState<Msg[] | null>(null);
  useEffect(() => { api<{ messages: Msg[] }>(`${PATH}/messages`).then((r) => setList(r.messages)).catch((e) => toast(errorMessage(e), "error")); }, [version, toast]);
  const done = (id: string) => { setList((l) => l?.filter((m) => m.id !== id) ?? null); reload(); };
  const changed = (id: string, v: Partial<Msg>) => setList((l) => l?.map((m) => (m.id === id ? { ...m, ...v } : m)) ?? null);
  if (!list) return <PageSkeleton rows={2} />;
  if (!list.length) return <EmptyState title="Rien à valider" icon={<Mail className="h-6 w-6" />}>Ajoutez un code postal ci-dessus pour préparer de nouveaux mails.</EmptyState>;
  const todo = more ? list.length : Math.min(list.length, left);
  return (
    <div className="space-y-4">
      {canEdit && <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-ink-muted">{quick ? (todo ? `Encore ${plural(todo, "mail")} à relire${more ? "" : " aujourd'hui"}` : "") : plural(list.length, "mail préparé", "mails préparés")}</span>
        <button type="button" className="min-h-11 font-medium text-signal-strong underline underline-offset-2" onClick={() => setQuick(!quick)}>{quick ? "Voir la liste" : "Relecture rapide"}</button></div>}
      {!canEdit || !quick ? <ul className="space-y-4">{list.map((m, i) => <Draft key={m.id} m={m} first={i === 0} canEdit={canEdit} templates={templates} changed={changed} done={done} />)}</ul>
        : todo ? <Quick key={list[0].id} m={list[0]} templates={templates} changed={changed} done={done} />
        : <EmptyState title="C'est bon pour aujourd'hui" icon={<Send className="h-6 w-6" />} action={<Button variant="secondary" onClick={() => setMore(true)}>Avancer sur demain</Button>}>Vos mails du jour partent un par un. {plural(list.length, "autre attend", "autres attendent")} pour la suite.</EmptyState>}
    </div>
  );
}

/** Le texte d'un mail et son modèle. Changer de modèle garde ce qui a été écrit à la main : on le retrouve en revenant. */
function useDraft(m: Msg, changed: (id: string, v: Partial<Msg>) => void) {
  const toast = useToast();
  const [f, setF] = useState<Text>({ subject: m.subject, body: m.body });
  const [template, setT] = useState<Template>(m.template ?? "direct");
  const [changing, setChanging] = useState(false);
  const kept = useRef<Partial<Record<Template, Text>>>({});
  const change = async (to: Template) => {
    if (to === template) return;
    setChanging(true);
    try {
      const r = await api<Text>(`${PATH}/messages/${m.id}/template`, { method: "POST", body: { template: to } });
      kept.current[template] = f;
      const text = kept.current[to] ?? { subject: r.subject, body: r.body };
      setF(text); setT(to); changed(m.id, { ...text, template: to });
    } catch (e) { toast(errorMessage(e), "error"); }
    setChanging(false);
  };
  return { f, setF, template, change, changing };
}

/** « Changer de modèle » : chaque appui passe au modèle suivant. */
function TemplateButton({ m, templates, d }: { m: Msg; templates: Templates["items"]; d: ReturnType<typeof useDraft> }) {
  if (m.kind !== "premier" || templates.length < 2) return null;
  const at = templates.findIndex((t) => t.key === d.template), next = templates[(at + 1) % templates.length];
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
    <Button size="sm" variant="secondary" loading={d.changing} icon={<LayoutTemplate className="h-4 w-4" />} onClick={() => d.change(next.key)}>Changer de modèle</Button>
    <span className="text-ink-muted">Modèle : {templates[at]?.label}</span></div>;
}

/** Le mail mis en page, tel que l'entreprise le verra. Aucun script n'y tourne. */
function Preview({ id, body, template }: { id: string; body: string; template: Template }) {
  const [page, setPage] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [height, setHeight] = useState(900);
  useEffect(() => {
    let on = true;
    setPage(null); setError("");
    api<{ html: string }>(`${PATH}/messages/${id}/preview`, { method: "POST", body: { body, template } }).then((r) => on && setPage(r.html)).catch((e) => on && setError(errorMessage(e)));
    return () => { on = false; };
  }, [id, body, template]);
  if (error) return <><Alert>{error}</Alert><p className="mt-3 whitespace-pre-line break-words">{body}</p></>;
  if (page === null) return <PageSkeleton rows={3} />;
  return <iframe title="Aperçu du mail" sandbox="allow-same-origin" className="w-full rounded-card border border-line bg-white" style={{ height }}
    onLoad={(e) => setHeight((e.currentTarget.contentDocument?.documentElement.scrollHeight ?? 900) + 2)}
    srcDoc={`<!doctype html><meta charset="utf-8"><style>html{height:auto}body{margin:0;padding:20px 16px;background:#fff;overflow-wrap:anywhere}a{pointer-events:none}</style>${page}`} />;
}

/** Un mail à la fois, en entier : un appui pour l'envoyer ou le passer, le suivant arrive. */
type DraftProps = { m: Msg; templates: Templates["items"]; changed: (id: string, v: Partial<Msg>) => void; done: (id: string) => void };
function Quick({ m, templates, changed, done }: DraftProps) {
  const toast = useToast();
  const d = useDraft(m, changed), { f, setF } = d;
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState<"" | "ok" | "skip">("");
  const act = async (what: "ok" | "skip") => {
    setBusy(what);
    try { await api(`${PATH}/messages/${m.id}/${what === "ok" ? "approve" : "skip"}`, { method: "POST", body: what === "ok" ? f : undefined }); done(m.id); } catch (e) { toast(errorMessage(e), "error"); setBusy(""); }
  };
  return (
    <Card padded={false}>
      <div className="px-5 pt-4">
        <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">{m.display_name}{m.kind === "relance" && <Badge tone="warning">Relance</Badge>}</p>
        <p className="text-sm text-ink-muted">{m.trade_label}{m.city && `, ${m.city}`}</p>
        <p className="flex flex-wrap gap-x-4 text-sm text-ink-muted"><span className="break-all">{m.email}</span>{m.website && <a className={link} href={m.website} target="_blank" rel="noreferrer"><ExternalLink aria-hidden className="h-4 w-4" />Voir son site</a>}</p>
        <div className="mt-3 empty:hidden"><TemplateButton m={m} templates={templates} d={d} /></div>
      </div>
      {edit ? <div className="grid gap-4 px-5 py-4"><Field label="Objet"><Input value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></Field>
        <Field label="Message"><Textarea className="min-h-80" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
        {d.template === "presentation" && <div><Button size="sm" variant="secondary" onClick={() => setEdit(false)}>Voir l&apos;aperçu</Button></div>}</div>
        : <div className="px-5 py-4 text-sm"><p className="mb-3 font-medium">{f.subject}</p>{d.template === "presentation" ? <Preview id={m.id} body={f.body} template={d.template} /> : <p className="whitespace-pre-line break-words">{f.body}</p>}
          <button type="button" className="mt-2 min-h-11 font-medium text-signal-strong underline underline-offset-2" onClick={() => setEdit(true)}>Modifier</button></div>}
      <div className="sticky bottom-0 grid grid-cols-2 gap-3 rounded-b-card border-t border-line bg-surface px-5 py-3">
        <Button variant="secondary" loading={busy === "skip"} disabled={!!busy || d.changing} onClick={() => act("skip")}>Passer</Button>
        <Button loading={busy === "ok"} disabled={!!busy || d.changing} icon={<Send className="h-4 w-4" />} onClick={() => act("ok")}>Envoyer</Button></div>
    </Card>
  );
}

function Draft({ m, first, canEdit, templates, changed, done }: DraftProps & { first: boolean; canEdit: boolean }) {
  const toast = useToast();
  const [open, setOpen] = useState(first);
  useEffect(() => { if (first) setOpen(true); }, [first]);
  const d = useDraft(m, changed), { f, setF } = d;
  const [look, setLook] = useState(false);
  const [busy, setBusy] = useState<"" | "ok" | "skip">("");
  const act = async (what: "ok" | "skip") => {
    setBusy(what);
    try {
      await api(`${PATH}/messages/${m.id}/${what === "ok" ? "approve" : "skip"}`, { method: "POST", body: what === "ok" ? f : undefined });
      toast(what === "ok" ? `Validé, il partira à son tour vers ${m.email}` : "Écarté"); done(m.id);
    } catch (e) { toast(errorMessage(e), "error"); setBusy(""); }
  };
  return (
    <li><Card padded={false}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-start justify-between gap-3 px-5 py-4 text-left">
        <span className="min-w-0"><span className="flex flex-wrap items-center gap-2 font-medium text-ink">{m.display_name}{m.kind === "relance" && <Badge tone="warning">Relance</Badge>}</span>
          <span className="block text-sm text-ink-muted">{m.trade_label}{m.city && `, ${m.city}`}</span><span className="block truncate text-sm text-ink-muted">{m.email}</span></span>
        <ChevronDown aria-hidden className={cx("mt-1 h-4 w-4 shrink-0 text-ink-muted transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="grid gap-4 border-t border-line px-5 py-4">
        <div className="flex flex-wrap gap-4 text-sm">
          {m.website && <a className={link} href={m.website} target="_blank" rel="noreferrer"><ExternalLink aria-hidden className="h-4 w-4" />Voir son site</a>}
          {m.email_source && m.email_source !== m.website && <a className={link} href={m.email_source} target="_blank" rel="noreferrer"><ExternalLink aria-hidden className="h-4 w-4" />Où l&apos;adresse est publiée</a>}
        </div>
        {m.observation && m.kind === "premier" && <p className="text-sm text-ink-muted">Le mail parle de son site : jetez-y un œil pour vérifier.</p>}
        {canEdit && <TemplateButton m={m} templates={templates} d={d} />}
        <Field label="Objet"><Input value={f.subject} disabled={!canEdit} onChange={(e) => setF({ ...f, subject: e.target.value })} /></Field>
        <Field label="Message" hint="Ajoutez une phrase à vous, c'est ce qui fait répondre. Signature et désinscription s'ajoutent toutes seules."><Textarea className="min-h-80" value={f.body} disabled={!canEdit} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
        {d.template === "presentation" && <div className="grid gap-3"><div><Button size="sm" variant="secondary" onClick={() => setLook(!look)}>{look ? "Masquer l'aperçu" : "Voir l'aperçu"}</Button></div>
          {look && <Preview id={m.id} body={f.body} template={d.template} />}</div>}
        {canEdit && <div className="flex flex-wrap gap-2"><Button loading={busy === "ok"} disabled={!!busy || d.changing} icon={<Send className="h-4 w-4" />} onClick={() => act("ok")}>Valider l&apos;envoi</Button><Button variant="secondary" loading={busy === "skip"} disabled={!!busy} onClick={() => act("skip")}>Ne pas écrire</Button></div>}
      </div>}
    </Card></li>
  );
}

function Replies({ open, version }: { open: (id: string) => void; version: number }) {
  const toast = useToast();
  const [rows, setRows] = useState<ThreadRow[] | null>(null);
  useEffect(() => { api<{ threads: ThreadRow[] }>(`${PATH}/threads`).then((r) => setRows(r.threads)).catch((e) => toast(errorMessage(e), "error")); }, [version, toast]);
  if (!rows) return <PageSkeleton rows={2} />;
  if (!rows.length) return <EmptyState title="Pas encore de réponse" icon={<Mail className="h-6 w-6" />}>Les réponses s&apos;affichent ici quelques minutes après leur arrivée dans Gmail.</EmptyState>;
  return <Card padded={false}><ul className="divide-y divide-line">{rows.map((t) => (
    <li key={t.id}><button type="button" onClick={() => open(t.id)} className="block w-full px-5 py-4 text-left hover:bg-sunken/60">
      <span className="flex items-baseline justify-between gap-3"><span className={cx("flex min-w-0 items-center gap-2", t.unread ? "font-semibold" : "font-medium")}>{t.unread && <span className="h-2 w-2 shrink-0 rounded-full bg-danger" aria-label="Non lue" />}<span className="truncate">{t.display_name}</span></span><span className="shrink-0 text-xs text-ink-muted">{sinceLabel(t.at)}</span></span>
      <span className="block text-sm text-ink-muted">{t.trade_label}{t.city && `, ${t.city}`}{t.automatic ? " · réponse automatique" : t.answered ? " · vous avez répondu" : ""}</span>
      <span className="mt-1 line-clamp-2 block text-sm">{t.preview}</span>
    </button></li>))}</ul></Card>;
}

function SentList({ version, canEdit, reload }: { version: number; canEdit: boolean; reload: () => Promise<void> }) {
  const toast = useToast();
  const [rows, setRows] = useState<Msg[] | null>(null);
  useEffect(() => { api<{ messages: Msg[] }>(`${PATH}/messages?vue=envoyes`).then((r) => setRows(r.messages)).catch((e) => toast(errorMessage(e), "error")); }, [version, toast]);
  const cancel = async (m: Msg) => { try { await api(`${PATH}/messages/${m.id}/skip`, { method: "POST" }); setRows((l) => l?.filter((x) => x.id !== m.id) ?? null); await reload(); } catch (e) { toast(errorMessage(e), "error"); } };
  if (!rows) return <PageSkeleton rows={2} />;
  if (!rows.length) return <EmptyState title="Aucun mail envoyé" icon={<Send className="h-6 w-6" />}>Validez un premier mail pour commencer.</EmptyState>;
  return <Card padded={false}><ul className="divide-y divide-line">{rows.map((m) => (
    <li key={m.id} className="flex items-start justify-between gap-3 px-5 py-3.5">
      <div className="min-w-0"><p className="truncate font-medium">{m.display_name}</p><p className="truncate text-sm text-ink-muted">{m.email}{m.kind === "relance" && ", relance"}</p>{m.error && <p className="text-sm text-danger">{m.error}</p>}
        {m.status === "en_file" && canEdit && <button type="button" className="mt-1 text-sm font-medium text-signal-strong underline underline-offset-2" onClick={() => cancel(m)}>Annuler l&apos;envoi</button>}</div>
      <div className="shrink-0 text-right"><Badge tone={m.answered ? "accent" : SENT[m.status][1]}>{m.answered ? "A répondu" : SENT[m.status][0]}</Badge>{m.at && <p className="mt-1 text-xs text-ink-muted">{sinceLabel(m.at)}</p>}</div>
    </li>))}</ul></Card>;
}

function ConversationView({ id, back }: { id: string; back: () => void }) {
  const me = useStaff(), toast = useToast();
  const [d, setD] = useState<Conversation | null>(null);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const load = useCallback(() => api<Conversation>(`${PATH}/threads/${id}`).then((r) => { setD(r); window.dispatchEvent(new Event("veanio:reponses")); }).catch((e) => setError(errorMessage(e))), [id]);
  useEffect(() => { load(); }, [load]);
  const send = async () => {
    setBusy("send");
    try { await api(`${PATH}/threads/${id}/reply`, { method: "POST", body: { body: text } }); setText(""); toast("Réponse envoyée"); await load(); } catch (e) { toast(errorMessage(e), "error"); }
    setBusy("");
  };
  const status = async (s: string) => {
    if (s === "opposition" && !window.confirm("Effacer cette entreprise et ne plus jamais lui écrire ?")) return;
    setBusy(s);
    try { await api(`/crm/prospects/${id}`, { method: "PATCH", body: { status: s } }); toast("Enregistré"); if (s === "opposition") back(); else await load(); } catch (e) { toast(errorMessage(e), "error"); }
    setBusy("");
  };
  return (
    <div className="max-w-2xl space-y-5">
      <button type="button" onClick={back} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-ink-muted hover:text-ink"><ArrowLeft aria-hidden className="h-4 w-4" />Réponses</button>
      {error && <Alert>{error}</Alert>}
      {!d ? !error && <PageSkeleton rows={3} /> : <>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{d.prospect.display_name}</h1>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-muted"><span>{d.prospect.trade_label}{d.prospect.city && `, ${d.prospect.city}`}</span><span>{d.prospect.email}</span>
            {d.prospect.phone && <a className={link} href={`tel:${d.prospect.phone.replace(/\s/g, "")}`}>{d.prospect.phone}</a>}{d.prospect.website && <a className={link} href={d.prospect.website} target="_blank" rel="noreferrer">Son site</a>}</p>
        </div>
        <ul className="space-y-3">{d.messages.map((m) => (
          <li key={m.id} className={cx("max-w-[92%] rounded-card px-4 py-3 text-sm", m.kind === "recu" ? "bg-surface shadow-card" : "ml-auto bg-sunken")}>
            <p className="mb-1 text-xs text-ink-muted">{m.kind === "recu" ? d.prospect.display_name : m.author ?? "Veanio"}{m.automatic && " (réponse automatique)"} · {sinceLabel(m.at)}</p>
            <p className="whitespace-pre-line break-words">{m.body}</p>
          </li>))}</ul>
        {me.can.edit && <Card>
          <Field label="Votre réponse"><Textarea value={text} disabled={!d.can_reply} onChange={(e) => setText(e.target.value)} /></Field>
          {!d.can_reply && <p className="mt-2 text-sm text-ink-muted">Reliez la boîte Gmail pour répondre d&apos;ici.</p>}
          <div className="mt-3 flex flex-wrap gap-2"><Button loading={busy === "send"} disabled={!text.trim() || !d.can_reply || !!busy} icon={<Send className="h-4 w-4" />} onClick={send}>Répondre</Button>
            {d.prospect.status !== "interesse" && <Button variant="secondary" disabled={!!busy} loading={busy === "interesse"} onClick={() => status("interesse")}>Intéressé</Button>}
            {d.prospect.status !== "refus" && <Button variant="secondary" disabled={!!busy} loading={busy === "refus"} onClick={() => status("refus")}>Pas intéressé</Button>}
            <Button variant="secondary" disabled={!!busy} loading={busy === "opposition"} onClick={() => status("opposition")}>Ne plus contacter</Button></div>
        </Card>}
      </>}
    </div>
  );
}
