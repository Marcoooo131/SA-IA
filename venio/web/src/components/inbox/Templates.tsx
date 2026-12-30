"use client";
// Modèles : les textes envoyés aux clients, avec l'aperçu de ce qu'ils recevront, et les réponses rapides.
import { ChevronRight, Mail, Plus, Smartphone, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Sheet } from "@/components/agenda/Sheet";
import { PageSkeleton } from "@/components/motion";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Textarea, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

type Preview = { text: string; sms: { segments: number; length: number } | null };
type Item = { key: string; title: string; when: string; channel: "email" | "sms"; default: string; body: string; changed: boolean; preview: Preview };
type Reply = { key: string | null; title: string; body: string };
type Data = { items: Item[]; replies: Reply[]; variables: Record<string, string> };

export function Templates() {
  const me = useMe();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<{ item: Item } | { reply: Reply | null } | null>(null);
  const load = useCallback(() => api<Data>("/templates").then(setD).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);
  if (error) return <Alert>{error}</Alert>;
  if (!d) return <PageSkeleton rows={5} />;
  const edit = me.role === "owner" || me.role === "admin", done = () => { setOpen(null); load(); };
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Card><CardHeader title="Messages automatiques" description="Réécrivez-les avec vos mots. Le lien pour déplacer ou annuler est toujours ajouté." />
        <ul className="-my-1 divide-y divide-line">{d.items.map((i) => { const Icon = i.channel === "sms" ? Smartphone : Mail; return (
          <li key={i.key}><button type="button" onClick={() => setOpen({ item: i })} className="press-soft flex w-full items-center gap-3 py-3 text-left"><Icon aria-hidden className="h-5 w-5 shrink-0 text-ink-muted" strokeWidth={1.75} />
            <span className="min-w-0 flex-1"><span className="flex items-center gap-2 font-medium">{i.title}{i.changed && <Badge tone="accent">Personnalisé</Badge>}</span><span className="block text-sm text-ink-muted">{i.when}</span></span><ChevronRight aria-hidden className="h-4 w-4 text-ink-subtle" /></button></li>); })}</ul></Card>
      <Card><CardHeader title="Réponses rapides" description="Proposées quand vous répondez à un appel ou à un message." action={<Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setOpen({ reply: null })}>Ajouter</Button>} />
        <ul className="-my-1 divide-y divide-line">{d.replies.map((r) => <li key={r.key ?? r.title}><button type="button" onClick={() => setOpen({ reply: r })} className="press-soft w-full py-3 text-left"><span className="block font-medium">{r.title}</span><span className="line-clamp-2 text-sm text-ink-muted">{r.body}</span></button></li>)}</ul></Card>
      {open && ("item" in open ? <EditItem item={open.item} variables={d.variables} readOnly={!edit} onClose={() => setOpen(null)} onDone={done} /> : <EditReply reply={open.reply} variables={d.variables} onClose={() => setOpen(null)} onDone={done} />)}
    </div>
  );
}

/** Zone de texte et boutons qui insèrent un mot automatique là où est le curseur. */
function Body({ value, onChange, variables, readOnly, rows = 8 }: { value: string; onChange: (v: string) => void; variables: [string, string][]; readOnly?: boolean; rows?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const insert = (k: string) => {
    const el = ref.current, at = el?.selectionStart ?? value.length, to = el?.selectionEnd ?? at;
    onChange(`${value.slice(0, at)}{${k}}${value.slice(to)}`);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + k.length + 2, at + k.length + 2); });
  };
  return (
    <div className="space-y-2">
      <Field label="Votre texte"><textarea ref={ref} readOnly={readOnly} rows={rows} maxLength={2000} value={value} onChange={(e) => onChange(e.target.value)} className="control w-full rounded-control border border-line-strong bg-surface px-3 py-2.5 text-base outline-none focus:border-ink focus:ring-4 focus:ring-ink/8 md:text-[15px]" /></Field>
      {!readOnly && <div className="flex flex-wrap gap-1.5" aria-label="Insérer">{variables.map(([k, l]) => <button key={k} type="button" onClick={() => insert(k)} className="press min-h-8 rounded-full bg-sunken px-3 text-xs font-medium">+ {l}</button>)}</div>}
    </div>
  );
}

function EditItem({ item, variables, readOnly, onClose, onDone }: { item: Item; variables: Record<string, string>; readOnly: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [body, setBody] = useState(item.body);
  const [view, setView] = useState(item.preview);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  useEffect(() => {
    if (body === item.body) { setView(item.preview); return; }
    const t = setTimeout(() => { if (body.trim()) api<Preview>(`/templates/${item.key}/preview`, { method: "POST", body: { body } }).then((v) => { setView(v); setError(""); }).catch((e) => setError(errorMessage(e))); }, 350);
    return () => clearTimeout(t);
  }, [body, item]);
  const run = async (name: string, fn: () => Promise<unknown>, done: string) => { setBusy(name); try { await fn(); toast(done); onDone(); } catch (e) { setError(errorMessage(e)); setBusy(""); } };
  return (
    <Sheet guard title={item.title} subtitle={item.when} onClose={onClose} footer={!readOnly && <div className="flex flex-wrap gap-2"><Button loading={busy === "save"} disabled={!body.trim() || body === item.body} onClick={() => run("save", () => api(`/templates/${item.key}`, { method: "PUT", body: { body } }), "Texte enregistré")}>Enregistrer</Button>{item.changed && <Button variant="ghost" loading={busy === "reset"} onClick={() => run("reset", () => api(`/templates/${item.key}`, { method: "DELETE" }), "Texte de départ rétabli")}>Revenir au texte de départ</Button>}</div>}>
      <div className="space-y-5">
        {error && <Alert>{error}</Alert>}
        {readOnly && <Alert kind="info">Seul un responsable peut modifier ce texte.</Alert>}
        <Body value={body} onChange={setBody} variables={Object.entries(variables)} readOnly={readOnly} rows={item.channel === "sms" ? 4 : 8} />
        <section aria-label="Aperçu"><h3 className="mb-2 text-sm font-semibold">Ce que le client recevra</h3><p className="whitespace-pre-line break-words rounded-card bg-sunken px-4 py-3 text-sm">{view.text}</p>
          {view.sms && <p className="mt-2 text-xs text-ink-muted">{view.sms.length} caractères, {view.sms.segments} crédit{view.sms.segments > 1 && "s"} SMS par envoi</p>}</section>
      </div>
    </Sheet>
  );
}

function EditReply({ reply, variables, onClose, onDone }: { reply: Reply | null; variables: Record<string, string>; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState(reply?.title ?? "");
  const [body, setBody] = useState(reply?.body ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const run = async (name: string, fn: () => Promise<unknown>, done: string) => { setBusy(name); try { await fn(); toast(done); onDone(); } catch (e) { setError(errorMessage(e)); setBusy(""); } };
  return (
    <Sheet guard title={reply ? "Réponse rapide" : "Nouvelle réponse rapide"} onClose={onClose} footer={<div className="flex gap-2"><Button loading={busy === "save"} disabled={!title.trim() || !body.trim()} onClick={() => run("save", () => api("/templates/replies", { method: "POST", body: { key: reply?.key ?? null, title, body } }), "Réponse enregistrée")}>Enregistrer</Button>
      {reply?.key && <Button variant="ghost" icon={<Trash2 className="h-4 w-4" />} loading={busy === "del"} onClick={() => run("del", () => api(`/templates/${encodeURIComponent(reply.key!)}`, { method: "DELETE" }), "Réponse supprimée")}>Supprimer</Button>}</div>}>
      <div className="space-y-4">{error && <Alert>{error}</Alert>}<Field label="Titre"><Input maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex. Je vous rappelle" /></Field>
        <Body value={body} onChange={setBody} rows={5} variables={Object.entries(variables).filter(([k]) => ["prenom", "entreprise", "lien"].includes(k)).map(([k, l]) => [k, k === "lien" ? "Lien de réservation" : l])} /></div>
    </Sheet>
  );
}
