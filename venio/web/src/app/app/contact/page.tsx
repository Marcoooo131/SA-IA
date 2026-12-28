"use client";
// Contact avec Veanio : nouvelle demande et suivi des échanges.
import { ArrowLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { type ThreadData, type Ticket, TOPICS, Thread, TicketBadge } from "@/components/support/Thread";
import { Alert, Button, Card, CardHeader, Field, Input, Select, Textarea, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useVeanio } from "@/lib/veanio";
import { fmtDate } from "@/lib/format";
import { PageSkeleton } from "@/components/motion";

export default function ContactPage() {
  const [id, setId] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const read = () => setId(new URLSearchParams(window.location.search).get("id"));
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const go = (v: string | null) => { window.history.pushState(null, "", v ? `?id=${v}` : window.location.pathname); setId(v); window.scrollTo(0, 0); };
  if (id === undefined) return <PageSkeleton />;
  return id ? <Conversation key={id} id={id} back={() => go(null)} /> : <Home open={go} />;
}

function Home({ open }: { open: (id: string) => void }) {
  const toast = useToast();
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [ready, setReady] = useState(true);
  const [f, setF] = useState({ topic: "question", subject: "", body: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(() => api<{ ready: boolean; tickets: Ticket[] }>("/support").then((r) => { setReady(r.ready); setTickets(r.tickets); }).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);
  useVeanio(load);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try { const r = await api<{ id: string }>("/support", { method: "POST", body: f }); toast("Demande envoyée"); open(r.id); } catch (x) { setError(errorMessage(x)); setBusy(false); }
  };
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Contacter Veanio</h1>
        <p className="mt-1 text-sm text-ink-muted">Une question, un problème, une idée : écrivez-nous ici. Vous êtes prévenu par e-mail dès que nous répondons.</p>
      </div>
      {!ready && <Alert kind="info">Le contact sera disponible dans quelques minutes : une mise à jour est en cours.</Alert>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,21fr)_minmax(0,13fr)]">
        {ready && <Card>
          <form className="space-y-4" onSubmit={send}>
            {error && <Alert>{error}</Alert>}
            <Field label="Votre demande concerne"><Select value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })}>{Object.entries(TOPICS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Sujet"><Input required maxLength={120} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} placeholder="Ajouter une prestation à domicile" /></Field>
            <Field label="Message"><Textarea required rows={6} maxLength={4000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} placeholder={f.topic === "bug" ? "Ce que vous faisiez, ce qui s'est passé, sur téléphone ou ordinateur" : "Expliquez-nous en quelques mots"} /></Field>
            <Button type="submit" size="lg" className="w-full sm:w-auto" loading={busy}>Envoyer la demande</Button>
          </form>
        </Card>}
        <Card>
          <CardHeader title="Vos demandes" />
          {!tickets ? <PageSkeleton rows={3} /> : tickets.length === 0 ? <p className="text-sm text-ink-muted">Vos échanges avec Veanio s&apos;afficheront ici.</p> : (
            <ul className="-mx-2 divide-y divide-line">{tickets.map((t) => (
              <li key={t.id}><button type="button" onClick={() => { if (t.unread_by_client) window.dispatchEvent(new Event("veanio:reponse-lue")); open(t.id); }} className="flex w-full items-center gap-3 rounded-control px-2 py-3 text-left hover:bg-sunken">
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{t.subject}</span><span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted"><TicketBadge t={t} />{fmtDate(t.updated_at)}</span></span>
                <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-ink-muted" /></button></li>))}</ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function Conversation({ id, back }: { id: string; back: () => void }) {
  const [d, setD] = useState<ThreadData | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => api<ThreadData>(`/support/${id}`).then(setD).catch((e) => setError(errorMessage(e))), [id]);
  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]);
  return (
    <div className="max-w-2xl space-y-5">
      <button type="button" onClick={back} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-ink-muted hover:text-ink"><ArrowLeft aria-hidden className="h-4 w-4" />Contacter Veanio</button>
      {error && <Alert>{error}</Alert>}
      {!d ? !error && <PageSkeleton rows={3} /> : <>
        <div className="space-y-2"><h1 className="text-2xl font-semibold tracking-tight">{d.subject}</h1><p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted"><TicketBadge t={d} />{TOPICS[d.topic]}</p></div>
        <Thread data={d} path={`/support/${id}`} onSent={load} />
      </>}
    </div>
  );
}
