"use client";
// Demandes envoyées par les clients depuis leur espace : boîte de réception et réponses.
import { ArrowLeft, Check, Code2, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageTitle, useStaff } from "@/components/crm/CrmShell";
import { type ThreadData, type Ticket, TOPICS, Thread, TicketBadge } from "@/components/support/Thread";
import { Alert, Button, Card, Tabs, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { accountPath, sinceLabel } from "@/lib/crm";
import { PageSkeleton } from "@/components/motion";

type Row = Ticket & { tenant_id: string; tenant_name: string; author_name: string | null; last_body: string | null; last_author: string | null; messages: number };
type Detail = ThreadData & { tenant_id: string; tenant_name: string; author_name: string | null; author_email: string | null };
type Filter = "open" | "answered" | "closed";

export default function SupportInbox() {
  const [id, setId] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const read = () => setId(new URLSearchParams(window.location.search).get("id"));
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const go = (v: string | null) => { window.history.pushState(null, "", v ? `?id=${v}` : window.location.pathname); setId(v); window.scrollTo(0, 0); };
  if (id === undefined) return <PageSkeleton />;
  return id ? <One id={id} back={() => go(null)} /> : <Inbox open={go} />;
}

function Inbox({ open }: { open: (id: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("open");
  useEffect(() => { api<{ tickets: Row[] }>("/crm/support").then((r) => setRows(r.tickets)).catch((e) => setError(errorMessage(e))); }, []);
  const count = (f: Filter) => rows?.filter((r) => r.status === f).length ?? 0;
  const list = rows?.filter((r) => r.status === filter) ?? [];
  return (
    <div className="space-y-5">
      <PageTitle title="Demandes clients" sub="Les messages envoyés par vos clients depuis leur espace. Votre réponse leur arrive par e-mail et dans leur espace." />
      {error && <Alert>{error}</Alert>}
      {!rows ? !error && <PageSkeleton rows={3} /> : <>
        <Tabs label="Filtrer les demandes" value={filter} onChange={setFilter} items={[{ value: "open", label: "À répondre", count: count("open") }, { value: "answered", label: "Répondues", count: count("answered") }, { value: "closed", label: "Terminées", count: count("closed") }]} />
        {list.length === 0 ? <Card><p className="text-sm text-ink-muted">{filter === "open" ? "Aucune demande en attente." : "Aucune demande ici."}</p></Card> : (
          <Card padded={false}><ul className="divide-y divide-line">{list.map((t) => (
            <li key={t.id}><button type="button" onClick={() => open(t.id)} className="block w-full px-4 py-3.5 text-left hover:bg-sunken/60">
              <span className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate font-medium">{t.subject}</span><span className="shrink-0 text-xs text-ink-muted">{sinceLabel(t.updated_at)}</span></span>
              <span className="block truncate text-sm text-ink-muted">{t.tenant_name}, {TOPICS[t.topic].toLowerCase()}</span>
              {t.last_body && <span className="mt-1 line-clamp-2 block text-sm">{t.last_author === "veanio" && "Vous : "}{t.last_body}</span>}
            </button></li>))}</ul></Card>
        )}
      </>}
    </div>
  );
}

function One({ id, back }: { id: string; back: () => void }) {
  const staff = useStaff(), toast = useToast();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<Detail>(`/crm/support/${id}`).then((r) => { setD(r); window.dispatchEvent(new Event("veanio:demandes")); }).catch((e) => setError(errorMessage(e))), [id]);
  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]);
  const status = async (s: "open" | "closed") => {
    setBusy(true);
    try { await api(`/crm/support/${id}/status`, { method: "POST", body: { status: s } }); toast(s === "closed" ? "Demande terminée" : "Demande rouverte"); await load(); } catch (e) { toast(errorMessage(e), "error"); }
    setBusy(false);
  };
  const toDev = async () => {
    setBusy(true);
    try {
      const r = await api<{ already: boolean }>("/crm/pilotage/taches", { method: "POST", body: { area: "dev", title: d!.subject, details: d!.messages[0].body, kind: d!.topic === "bug" ? "bug" : "nouveaute", status: d!.topic === "bug" ? "todo" : "idea", ticket_id: d!.id } });
      toast(r.already ? "Déjà dans le tableau de développement" : "Ajoutée au tableau de développement");
    } catch (e) { toast(errorMessage(e), "error"); }
    setBusy(false);
  };
  return (
    <div className="max-w-2xl space-y-5">
      <button type="button" onClick={back} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-ink-muted hover:text-ink"><ArrowLeft aria-hidden className="h-4 w-4" />Demandes clients</button>
      {error && <Alert>{error}</Alert>}
      {!d ? !error && <PageSkeleton rows={3} /> : <>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2"><h1 className="text-2xl font-semibold tracking-tight">{d.subject}</h1>
            <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted"><TicketBadge t={d} team /><Link className="underline underline-offset-2" href={accountPath(d.tenant_id)}>{d.tenant_name}</Link>{d.author_email && <a className="underline underline-offset-2" href={`mailto:${d.author_email}`}>{d.author_name}</a>}</p></div>
          {staff.can.edit && <div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" disabled={busy} icon={<Code2 className="h-4 w-4" />} onClick={toDev}>Vers le développement</Button>{d.status === "closed" ? <Button size="sm" variant="secondary" loading={busy} icon={<RotateCcw className="h-4 w-4" />} onClick={() => status("open")}>Rouvrir</Button>
            : <Button size="sm" variant="secondary" loading={busy} icon={<Check className="h-4 w-4" />} onClick={() => status("closed")}>Marquer terminée</Button>}</div>}
        </div>
        <Thread data={d} path={`/crm/support/${id}`} team onSent={load} />
      </>}
    </div>
  );
}
