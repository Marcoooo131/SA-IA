"use client";
// Campagnes : choisir un groupe, écrire, voir exactement qui recevra quoi, puis mesurer les rendez-vous obtenus.
import { CalendarCheck, ChevronRight, Mail, Megaphone, Plus, Send, Smartphone, Users } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Sheet } from "@/components/agenda/Sheet";
import { PageSkeleton } from "@/components/motion";
import { Alert, Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, Field, Input, Select, Spinner, Textarea, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";

type Group = { key: string; label: string; help: string; count: number; idea: string };
type Campaign = { id: string; name: string; channel: "email" | "sms"; group: string; subject: string | null; body: string; status: "sent" | "cancelled"; scheduled_for: string | null; recipients: number; credits: number;
  result: { sent: number; failed: number; bookings: number; clients: number } };
type Data = { open: boolean; sms_ready: boolean; result_days: number; groups: Group[]; services: { id: string; name: string }[]; campaigns: Campaign[] };
/** Valeur d'un champ date et heure, à l'heure de cet appareil. */
const local = (ms: number, time?: string) => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString(); return `${d.slice(0, 10)}T${time ?? d.slice(11, 16)}`; };
type Preview = { recipients: number; excluded: { sans_coordonnee: number; refus: number; deja_contacte: number; sans_accord: number }; capped: boolean; text: string; to: string; names: string[]; segments: number | null; credits: number; when: string | null };
const WHY = { sans_coordonnee: "sans adresse ou mobile", refus: "ne veulent plus d'offres", deja_contacte: "déjà contactés depuis 14 jours", sans_accord: "jamais venus et sans accord" } as const;
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? "s" : ""}`;

export function Campaigns() {
  const me = useMe();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [compose, setCompose] = useState<Group | null>(null);
  const [open, setOpen] = useState<Campaign | null>(null);
  const load = useCallback(() => api<Data>("/campaigns").then(setD).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const k = new URLSearchParams(window.location.search).get("groupe"), g = d?.groups.find((x) => x.key === k); if (g?.count) { setCompose(g); window.history.replaceState(null, "", window.location.pathname); } }, [d]);
  if (error) return <Alert>{error}</Alert>;
  if (!d) return <PageSkeleton rows={5} />;
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold tracking-tight">Campagnes</h1><p className="mt-1 text-ink-muted">Écrivez à un groupe de clients et voyez combien reprennent rendez-vous.</p></div>
      {!d.open && <Alert kind="info">Les envois ouvriront bientôt. Vous pouvez déjà voir vos groupes et préparer un message.</Alert>}
      <section aria-labelledby="groupes"><h2 id="groupes" className="mb-3 font-semibold">À qui écrire ?</h2>
        <ul className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{d.groups.map((g) => (
          <li key={g.key}><button type="button" onClick={() => setCompose(g)} disabled={!g.count} className="press-soft flex h-full w-full items-start gap-4 rounded-card bg-surface p-4 text-left shadow-card disabled:opacity-60">
            <span className="tabular min-w-10 font-display text-3xl font-semibold leading-none">{g.count}</span><span className="min-w-0 flex-1"><span className="block font-medium">{g.label}</span><span className="block text-sm text-ink-muted">{g.help}</span></span>{g.count > 0 && <ChevronRight aria-hidden className="mt-0.5 h-4 w-4 text-ink-subtle" />}</button></li>))}</ul></section>
      <section aria-labelledby="passees"><h2 id="passees" className="mb-3 font-semibold">Mes campagnes</h2>
        {d.campaigns.length === 0 ? <EmptyState title="Aucune campagne envoyée" icon={<Megaphone className="h-7 w-7" />}>Choisissez un groupe ci-dessus : un message vous est proposé, à ajuster avec vos mots.</EmptyState> : (
          <ul className="overflow-hidden rounded-card bg-surface shadow-card">{d.campaigns.map((c) => { const Icon = c.channel === "sms" ? Smartphone : Mail, later = c.status === "sent" && !!c.scheduled_for && new Date(c.scheduled_for) > new Date(); return (
            <li key={c.id} className="border-b border-line last:border-b-0"><button type="button" onClick={() => setOpen(c)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-sunken/70">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sunken text-ink-muted"><Icon aria-hidden className="h-[18px] w-[18px]" /></span>
              <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2 font-medium">{c.name}{c.status === "cancelled" && <Badge>Arrêtée</Badge>}{later && <Badge tone="info">Programmée</Badge>}</span><span className="block text-sm text-ink-muted">{plural(c.recipients, "client")}{c.scheduled_for && `, ${fmtDateTime(c.scheduled_for, me.tenant.timezone)}`}</span></span>
              <span className="text-right"><span className="tabular block font-semibold">{c.result.bookings}</span><span className="text-xs text-ink-muted">rendez-vous</span></span></button></li>); })}</ul>)}
        {d.campaigns.length > 0 && <p className="mt-2 text-sm text-ink-muted">Rendez-vous pris par les destinataires dans les {d.result_days} jours. Certains seraient peut-être venus sans le message.</p>}</section>
      {compose && <Compose data={d} group={compose} onClose={() => setCompose(null)} onSent={() => { setCompose(null); load(); }} />}
      {open && <Result c={open} tz={me.tenant.timezone} days={d.result_days} onClose={() => setOpen(null)} onChanged={() => { setOpen(null); load(); }} />}
    </div>
  );
}

function Compose({ data, group, onClose, onSent }: { data: Data; group: Group; onClose: () => void; onSent: () => void }) {
  const me = useMe(), toast = useToast();
  const [f, setF] = useState({ channel: "email" as "email" | "sms", segment: group.key, service_id: "", subject: `Des nouvelles de ${me.tenant.name}`, body: group.idea });
  const [p, setP] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [later, setLater] = useState(false);
  const [at, setAt] = useState(() => local(Date.now() + 86_400_000, "10:00"));
  const payload = JSON.stringify({ ...f, service_id: f.service_id || null, when: later && at ? new Date(at).toISOString() : null });
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => { if (f.body.trim()) api<Preview>("/campaigns/preview", { method: "POST", body: JSON.parse(payload) }).then((r) => { if (alive) { setP(r); setError(""); } }).catch((e) => { if (alive) setError(errorMessage(e)); }); }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [payload, f.body]);
  const send = async () => {
    setBusy(true); setError("");
    try { const r = await api<{ recipients: number }>("/campaigns/send", { method: "POST", body: { ...JSON.parse(payload), expected: p!.recipients } }); toast(`Campagne ${later ? "programmée" : "lancée"} pour ${plural(r.recipients, "client")}`); onSent(); }
    catch (e) { setError(errorMessage(e)); setAsking(false); setBusy(false); api<Preview>("/campaigns/preview", { method: "POST", body: JSON.parse(payload) }).then(setP).catch(() => {}); }
  };
  const out = p ? (Object.entries(p.excluded) as [keyof typeof WHY, number][]).filter(([, n]) => n) : [];
  return (
    <Sheet guard title={group.label} subtitle={group.help} onClose={onClose} footer={
      <div className="flex items-center justify-between gap-3"><span className="text-sm"><span className="font-semibold">{p ? plural(p.recipients, "client") : "…"}</span>{!!p?.credits && <span className="text-ink-muted">, {plural(p.credits, "crédit")} SMS</span>}</span>
        <Button icon={<Send className="h-4 w-4" />} disabled={!data.open || !p?.recipients || !f.body.trim() || (f.channel === "email" && !f.subject.trim())} onClick={() => setAsking(true)}>{data.open ? later ? "Programmer" : "Envoyer" : "Bientôt disponible"}</Button></div>}>
      <div className="space-y-5">
        {error && <Alert>{error}</Alert>}
        <div role="radiogroup" aria-label="Envoyer par" className="grid grid-cols-2 gap-2">{([["email", "E-mail", "Compris", Mail], ["sms", "SMS", "Crédits SMS", Smartphone]] as const).map(([k, l, h, Icon]) => (
          <button key={k} type="button" role="radio" aria-checked={f.channel === k} disabled={k === "sms" && !data.sms_ready} onClick={() => setF({ ...f, channel: k })} className={cx("press flex items-center gap-3 rounded-control border px-3 py-2.5 text-left disabled:opacity-50", f.channel === k ? "border-ink ring-1 ring-ink" : "border-line-strong")}><Icon aria-hidden className="h-5 w-5" /><span><span className="block text-sm font-medium">{l}</span><span className="text-xs text-ink-muted">{h}</span></span></button>))}</div>
        <Field label="Seulement ceux qui ont pris" optional><Select value={f.service_id} onChange={(e) => setF({ ...f, service_id: e.target.value })}><option value="">Toutes les prestations</option>{data.services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        {f.channel === "email" && <Field label="Objet"><Input maxLength={120} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></Field>}
        <Field label="Message" hint="{prenom}, {entreprise} et {lien} sont remplacés pour chaque client."><Textarea rows={5} maxLength={1200} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
        <fieldset className="space-y-3"><legend className="mb-1.5 text-sm font-medium">Départ</legend>
          <div role="radiogroup" aria-label="Départ" className="grid grid-cols-2 gap-2">{([[false, "Maintenant"], [true, "Choisir la date"]] as const).map(([k, l]) => <button key={l} type="button" role="radio" aria-checked={later === k} onClick={() => setLater(k)} className={cx("press min-h-11 rounded-control border px-3 text-sm font-medium", later === k ? "border-ink ring-1 ring-ink" : "border-line-strong")}>{l}</button>)}</div>
          {later && <Field label="Jour et heure" hint="Dans les 60 jours. Vous pourrez l'arrêter jusqu'au départ."><Input type="datetime-local" required min={local(Date.now())} max={local(Date.now() + 60 * 86_400_000)} value={at} onChange={(e) => setAt(e.target.value)} /></Field>}</fieldset>
        <section aria-label="Aperçu"><h3 className="mb-2 text-sm font-semibold">{p ? `Ce que recevra ${p.to}` : "Aperçu"}</h3>{p ? <p className="whitespace-pre-line break-words rounded-card bg-sunken px-4 py-3 text-sm">{p.text}</p> : <Spinner />}
          {p?.when && <p className="mt-2 text-xs text-ink-muted">Départ : {fmtDateTime(p.when, me.tenant.timezone)}.{f.channel === "sms" && " Les SMS partent de 10 h à 19 h, jamais le dimanche ni un jour férié."}</p>}</section>
        {p && <section aria-label="Destinataires" className="text-sm"><p className="flex gap-2"><Users aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" /><span>{p.names.length ? `${p.names.join(", ")}${p.recipients > p.names.length ? ` et ${p.recipients - p.names.length} de plus` : ""}` : "Personne pour l'instant dans ce groupe."}</span></p>
          {out.length > 0 && <p className="mt-2 text-ink-muted">Non contactés : {out.map(([k, n]) => `${n} ${WHY[k]}`).join(", ")}.</p>}{p.capped && <p className="mt-2 text-ink-muted">Limité à 500 personnes par envoi.</p>}</section>}
      </div>
      <ConfirmDialog safe open={asking} title={`Écrire à ${p ? plural(p.recipients, "client") : ""} ?`} confirmLabel={later ? "Programmer" : "Envoyer"} busy={busy} onCancel={() => setAsking(false)} onConfirm={send}>
        {f.channel === "sms" ? `${plural(p?.credits ?? 0, "crédit")} SMS seront utilisés. ` : ""}{later && p?.when ? `Départ ${fmtDateTime(p.when, me.tenant.timezone)}. ` : ""}Chaque message contient un lien pour ne plus en recevoir.
      </ConfirmDialog>
    </Sheet>
  );
}

function Result({ c, tz, days, onClose, onChanged }: { c: Campaign; tz: string; days: number; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const waiting = c.status === "sent" && c.result.sent + c.result.failed < c.recipients;
  const stop = async () => { setBusy(true); try { const r = await api<{ cancelled: number }>(`/campaigns/${c.id}/cancel`, { method: "POST" }); toast(r.cancelled ? `${plural(r.cancelled, "message")} arrêté${r.cancelled > 1 ? "s" : ""}` : "Tout était déjà parti"); onChanged(); } catch (e) { toast(errorMessage(e), "error"); setBusy(false); } };
  return (
    <Sheet title={c.name} subtitle={`${c.group}${c.scheduled_for ? `, ${fmtDateTime(c.scheduled_for, tz)}` : ""}`} onClose={onClose} footer={waiting && <Button variant="secondary" loading={busy} onClick={stop}>Arrêter les messages pas encore partis</Button>}>
      <div className="space-y-5">
        <Card className="!shadow-none bg-paper"><CardHeader title={<span className="flex items-center gap-2"><CalendarCheck aria-hidden className="h-5 w-5 text-success" />{plural(c.result.bookings, "rendez-vous").replace(/vouss$/, "vous")}</span>} description={`Pris par ${plural(c.result.clients, "client")} dans les ${days} jours`} />
          <dl className="grid grid-cols-3 gap-3 text-sm">{([["Envoyés", c.result.sent], ["Échecs", c.result.failed], ["Crédits SMS", c.credits]] as const).map(([l, v]) => <div key={l}><dt className="text-ink-muted">{l}</dt><dd className="tabular text-lg font-semibold">{v}</dd></div>)}</dl></Card>
        <Link href={`/app/clients?campagne=${c.id}`} className="inline-block text-sm font-medium underline underline-offset-2">Voir les clients de cette campagne</Link>
        <section><h3 className="mb-2 text-sm font-semibold">Message</h3>{c.subject && <p className="mb-1 font-medium">{c.subject}</p>}<p className="whitespace-pre-line break-words rounded-card bg-sunken px-4 py-3 text-sm">{c.body}</p></section>
      </div>
    </Sheet>
  );
}
