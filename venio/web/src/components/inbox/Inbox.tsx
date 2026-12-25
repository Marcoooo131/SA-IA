"use client";
// Boîte unique : appels manqués et messages de la page. Qui s'en occupe, où ça en est, et répondre sans changer d'écran.
import { Check, Mail, MessageSquareText, NotebookPen, Phone, PhoneMissed, Search, Send, Smartphone, UserPlus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Sheet } from "@/components/agenda/Sheet";
import { PageSkeleton, Pills } from "@/components/motion";
import { ago } from "@/components/shell/ActivityList";
import { Alert, Badge, Button, EmptyState, Field, Input, Select, Spinner, Textarea, buttonClass, cx, useToast, type BadgeTone } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { smsCount } from "@/lib/sms";

type Stage = "nouveau" | "a_rappeler" | "contacte" | "rdv" | "sans_suite";
type Item = { id: string; source: string; title: string; name: string; phone: string | null; display: string | null; email: string | null; preview: string; at: string; stage: Stage; assignee_id: string | null; wants_callback: boolean };
type View = "a_traiter" | "a_moi" | "termines" | "tous";
type Box = { items: Item[]; counts: Record<View, number>; team: { id: string; name: string }[]; me: string };
type Event = { kind: "appel" | "message" | "sms" | "email" | "note" | "rdv"; at: string; mine: boolean; text: string; state: string | null; author?: string | null; error?: string | null };
type Detail = { id: string; name: string; phone: string | null; display: string | null; email: string | null; stage: Stage; assignee_id: string | null; events: Event[];
  client: { key: string; first_name: string; last_name: string | null; note: string; favorite: boolean } | null; can_sms: boolean; sms_blocked: boolean; reply_to: string; team: { id: string; name: string }[]; replies: { title: string; body: string }[] };
const STAGE: Record<Stage, [string, BadgeTone]> = { nouveau: ["Nouveau", "accent"], a_rappeler: ["À rappeler", "warning"], contacte: ["Contacté", "info"], rdv: ["Rendez-vous obtenu", "good"], sans_suite: ["Sans suite", "neutral"] };
const SENT: Record<string, string> = { sent: "Envoyé", scheduled: "Envoi en cours", sending: "Envoi en cours", logged: "Enregistré, non envoyé", failed: "Échec de l'envoi", skipped: "Non envoyé", cancelled: "Annulé" };

export function Inbox() {
  const [view, setView] = useState<View>("a_traiter");
  const [q, setQ] = useState("");
  const [box, setBox] = useState<Box | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const turn = useRef(0);
  useEffect(() => { setOpen(new URLSearchParams(window.location.search).get("id")); }, []);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    try { const r = await api<Box>(`/inbox?vue=${view}${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ""}`); if (mine === turn.current) { setBox(r); setError(""); } }
    catch (e) { if (mine === turn.current) setError(errorMessage(e)); }
  }, [view, q]);
  useEffect(() => { const t = setTimeout(load, q ? 220 : 0); return () => clearTimeout(t); }, [load, q]);
  const who = (id: string | null) => box?.team.find((m) => m.id === id)?.name.split(" ")[0];
  return (
    <div className="space-y-4">
      <div className="relative"><Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" /><Input type="search" className="pl-[37px]" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, numéro, mot du message…" aria-label="Rechercher une conversation" /></div>
      <Pills label="Filtrer les conversations" value={view} onChange={setView} items={[["a_traiter", "À traiter", box?.counts.a_traiter], ["a_moi", "Pour moi", box?.counts.a_moi], ["termines", "Terminées", box?.counts.termines], ["tous", "Toutes", box?.counts.tous]] as const} />
      {error && <Alert>{error}</Alert>}
      {!box ? !error && <PageSkeleton rows={4} /> : box.items.length === 0 ? (
        <EmptyState title={q ? "Aucune conversation trouvée" : view === "a_traiter" ? "Tout est traité" : "Rien ici pour l'instant"} icon={<Check className="h-7 w-7" />}>
          {q ? "Essayez avec le nom ou la fin du numéro." : view === "a_moi" ? "Les conversations dont vous êtes responsable s'afficheront ici." : "Les appels manqués et les messages de votre page arrivent ici."}</EmptyState>
      ) : (
        <ul className="overflow-hidden rounded-card bg-surface shadow-card">{box.items.map((i) => {
          const Icon = i.source === "appel" ? PhoneMissed : MessageSquareText, todo = i.stage === "nouveau" || i.stage === "a_rappeler";
          return (
            <li key={i.id} className="border-b border-line last:border-b-0">
              <button type="button" onClick={() => setOpen(i.id)} className="flex w-full items-start gap-3 px-4 py-3.5 text-left hover:bg-sunken/70">
                <span className={cx("grid h-10 w-10 shrink-0 place-items-center rounded-full", todo ? "bg-signal-soft text-signal-strong" : "bg-sunken text-ink-muted")}><Icon aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.9} /></span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3"><span className={cx("truncate", todo ? "font-semibold" : "font-medium")}>{i.name}</span><span className="shrink-0 text-xs text-ink-muted">{ago(i.at)}</span></span>
                  <span className="line-clamp-2 text-sm text-ink-muted">{i.title} : {i.preview}</span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-1.5"><Badge tone={STAGE[i.stage][1]}>{STAGE[i.stage][0]}</Badge>{i.wants_callback && todo && <Badge tone="warning">Veut être rappelé</Badge>}{who(i.assignee_id) && <Badge>{who(i.assignee_id)}</Badge>}</span>
                </span>
              </button>
            </li>); })}</ul>)}
      {open && <Conversation key={open} id={open} onClose={() => setOpen(null)} onChanged={load} />}
    </div>
  );
}

function Conversation({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const me = useMe(), toast = useToast();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [channel, setChannel] = useState<"email" | "sms" | "note" | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [naming, setNaming] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const load = useCallback(() => api<Detail>(`/inbox/${id}`).then((r) => { setD(r); setChannel((c) => c ?? (r.email ? "email" : r.can_sms ? "sms" : "note")); setError(""); }).catch((e) => setError(errorMessage(e))), [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (d) end.current?.scrollIntoView({ block: "nearest" }); }, [d]);
  const act = async (name: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(name); setError("");
    try { await fn(); await load(); onChanged(); if (done) toast(done); return true; } catch (e) { setError(errorMessage(e)); return false; } finally { setBusy(""); }
  };
  const patch = (body: object, done?: string) => act("patch", () => api(`/inbox/${id}`, { method: "PATCH", body }), done);
  const send = async () => { if (await act("send", () => api(`/inbox/${id}/reply`, { method: "POST", body: { channel, body: text } }), channel === "note" ? "Note ajoutée" : "Réponse envoyée")) setText(""); };
  const count = channel === "sms" && text ? smsCount(text) : null;
  return (
    <Sheet title={d?.name ?? "Conversation"} onClose={onClose} subtitle={d && [d.display, d.email].filter(Boolean).filter((x) => x !== d.name).join(", ")}
      footer={d && channel && (
        <div className="space-y-2.5">
          <div role="tablist" aria-label="Répondre par" className="flex flex-wrap gap-1.5">
            {([["email", "E-mail", Mail, !!d.email], ["sms", "SMS", Smartphone, d.can_sms], ["note", "Note interne", NotebookPen, true]] as const).map(([k, l, Icon, ok]) => ok && (
              <button key={k} type="button" role="tab" aria-selected={channel === k} onClick={() => setChannel(k)} className={cx("press inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium", channel === k ? "bg-ink text-white" : "bg-sunken text-ink-muted")}><Icon aria-hidden className="h-4 w-4" />{l}</button>))}
          </div>
          <Textarea aria-label="Votre message" rows={3} className="!min-h-20" maxLength={channel === "sms" ? 480 : 4000} value={text} onChange={(e) => setText(e.target.value)} placeholder={channel === "note" ? "Visible par votre équipe seulement" : `Votre message à ${d.name}`} />
          {channel !== "note" && !text && <div className="flex flex-wrap gap-1.5">{d.replies.slice(0, 4).map((r) => <button key={r.title + r.body} type="button" onClick={() => setText(r.body)} className="press min-h-8 rounded-full border border-line-strong px-3 text-xs font-medium hover:border-ink/40">{r.title}</button>)}</div>}
          <div className="flex items-center justify-between gap-3"><span className="text-xs text-ink-muted">{channel === "email" ? `Sa réponse arrivera à ${d.reply_to}` : count ? `${count} crédit${count > 1 ? "s" : ""} SMS` : ""}</span>
            <Button size="sm" loading={busy === "send"} disabled={!text.trim()} icon={<Send className="h-4 w-4" />} onClick={send}>{channel === "note" ? "Ajouter" : "Envoyer"}</Button></div>
        </div>)}>
      {error && <Alert className="mb-4">{error}</Alert>}
      {!d ? !error && <Spinner label="Ouverture…" /> : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Étape"><Select value={d.stage} disabled={busy === "patch"} onChange={(e) => patch({ stage: e.target.value })}>{Object.entries(STAGE).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Responsable"><Select value={d.assignee_id ?? ""} disabled={busy === "patch"} onChange={(e) => patch({ assignee_id: e.target.value || null })}><option value="">Personne</option>{d.team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
          </div>
          <div className="flex flex-wrap gap-2">
            {d.phone && <a href={`tel:${d.phone}`} className={buttonClass("secondary", "sm")}><Phone aria-hidden className="h-4 w-4" />Appeler</a>}
            {d.client ? <Link href={`/app/clients?fiche=${d.client.key}`} className={buttonClass("secondary", "sm")}>Ouvrir sa fiche</Link>
              : !naming && <Button size="sm" variant="secondary" icon={<UserPlus className="h-4 w-4" />} onClick={() => setNaming(true)}>Créer sa fiche client</Button>}
          </div>
          {naming && !d.client && <ProspectForm guess={/\d/.test(d.name) ? "" : d.name} busy={busy === "client"} onCancel={() => setNaming(false)} onSave={async (b) => { if (await act("client", () => api(`/inbox/${id}/client`, { method: "POST", body: b }), "Fiche client créée")) setNaming(false); }} />}
          {d.client?.note && <p className="rounded-control bg-paper px-3 py-2 text-sm"><span className="font-medium">Votre note : </span>{d.client.note}</p>}
          {d.sms_blocked && <p className="text-sm text-ink-muted">Cette personne ne souhaite plus recevoir de SMS.</p>}
          <ol className="space-y-3">{d.events.map((e, i) => (
            <li key={i} className={cx("flex", e.mine ? "justify-end" : "justify-start")}>
              {e.kind === "appel" || e.kind === "rdv" ? <p className="mx-auto inline-flex items-center gap-1.5 text-xs text-ink-muted">{e.kind === "appel" ? <PhoneMissed aria-hidden className="h-3.5 w-3.5" /> : <Check aria-hidden className="h-3.5 w-3.5 text-success" />}{e.text}, {fmtDateTime(e.at, me.tenant.timezone)}</p> : (
                <div className={cx("max-w-[88%] rounded-card px-3.5 py-2.5 text-sm", e.kind === "note" ? "border border-warning/30 bg-warning-soft/60" : e.mine ? "bg-ink text-white" : "bg-sunken")}>
                  <p className="whitespace-pre-line break-words">{e.text}</p>
                  <p className={cx("mt-1 text-xs", e.mine && e.kind !== "note" ? "text-white/70" : "text-ink-muted")}>{[e.kind === "note" ? "Note" : e.kind === "sms" ? "SMS" : e.kind === "email" ? "E-mail" : null, e.author?.split(" ")[0], ago(e.at), e.state && SENT[e.state]].filter(Boolean).join(", ")}</p>
                </div>)}
            </li>))}</ol>
          <div ref={end} />
        </div>)}
    </Sheet>
  );
}

function ProspectForm({ guess, busy, onCancel, onSave }: { guess: string; busy: boolean; onCancel: () => void; onSave: (b: { first_name: string; last_name: string }) => void }) {
  const [first, ...rest] = guess.split(" ");
  const [f, setF] = useState({ first_name: first, last_name: rest.join(" ") });
  return (
    <form className="space-y-3 rounded-card bg-paper p-4" onSubmit={(e) => { e.preventDefault(); onSave(f); }}>
      <div className="grid grid-cols-2 gap-3"><Field label="Prénom"><Input required maxLength={80} value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} /></Field><Field label="Nom" optional><Input maxLength={80} value={f.last_name} onChange={(e) => setF({ ...f, last_name: e.target.value })} /></Field></div>
      <div className="flex gap-2"><Button type="submit" size="sm" loading={busy}>Créer la fiche</Button><Button size="sm" variant="ghost" onClick={onCancel}>Annuler</Button></div>
    </form>
  );
}
