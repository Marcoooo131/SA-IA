"use client";
// Tous les messages, partis ou prévus : chacun se relit, et ceux qui sont prévus se coupent.
import { ChevronRight, Mail, Smartphone } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { AutoMessages, MessageText } from "@/components/messages/Planned";
import { PageSkeleton, Pills } from "@/components/motion";
import { Alert, Badge, Button, Card, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { NOTIF_STATUS, TEMPLATE_LABELS, fmtDateTime } from "@/lib/format";
import { DEMO } from "@/lib/routes";
import { useVeanio } from "@/lib/veanio";

type N = { id: string; template_key: string; channel: string; to_address: string; status: string; provider: string | null; scheduled_for: string; sent_at: string | null; last_error: string | null; person?: string | null };
const CLIENT = /^client_/;

export default function SentPage() {
  const me = useMe(), toast = useToast();
  const [rows, setRows] = useState<N[] | null>(null), [error, setError] = useState("");
  const [view, setView] = useState<"prevus" | "partis">("prevus"), [open, setOpen] = useState<N | null>(null);
  const load = useCallback(() => api<N[]>("/notifications?limit=300").then((r) => { setRows(r); setError(""); }).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);
  useVeanio(load);
  const testMode = rows?.some((r) => r.status === "logged");
  const coming = (rows ?? []).filter((r) => r.status === "scheduled" || r.status === "sending").reverse(), past = (rows ?? []).filter((r) => r.status !== "scheduled" && r.status !== "sending");
  const list = view === "prevus" ? coming : past;
  const stop = async (r: N) => { try { await api(`/notifications/${r.id}/stop`, { method: "POST" }); toast("Ce message ne partira pas"); await load(); } catch (e) { toast(errorMessage(e), "error"); } };
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Envois</h1>
      {testMode && <Alert kind="info">Mode test : les messages marqués « Non envoyé » ont été préparés mais pas expédiés. L&apos;envoi réel s&apos;active quand le serveur d&apos;e-mails est configuré.</Alert>}
      {!DEMO && <AutoMessages />}
      {error && <Alert>{error}</Alert>}
      {!rows ? <PageSkeleton rows={3} /> : <>
        <Pills label="Messages" value={view} onChange={setView} items={[["prevus", "Vont partir", coming.length], ["partis", "Déjà partis", past.length]] as const} />
        {!list.length ? <Card><p className="text-sm text-ink-muted">{view === "prevus" ? "Aucun message prévu." : "Aucun message pour l'instant."}</p></Card> : (
          <ul className="overflow-hidden rounded-card bg-surface shadow-card">{list.map((r) => { const Icon = r.channel === "email" ? Mail : Smartphone; return (
            <li key={r.id} className="flex items-center gap-1 border-b border-line pr-2 last:border-b-0">
              <button type="button" onClick={() => !DEMO && setOpen(r)} className="press-soft flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left hover:bg-sunken/60">
                <Icon aria-hidden className="h-5 w-5 shrink-0 text-ink-muted" />
                <span className="min-w-0 flex-1 text-sm"><span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-medium">{TEMPLATE_LABELS[r.template_key] ?? "Message"}</span>
                  {view === "partis" && <Badge tone={r.status === "sent" ? "good" : r.status === "failed" ? "bad" : "neutral"}>{r.status === "logged" && r.provider === "demonstration" ? "Simulé (démonstration)" : NOTIF_STATUS[r.status] ?? r.status}</Badge>}</span>
                  <span className="block break-all text-ink-muted">{r.person ? `${r.person}, ` : ""}{r.to_address}</span>
                  <span className="block text-ink-muted first-letter:uppercase">{fmtDateTime(r.sent_at ?? r.scheduled_for, me.tenant.timezone)}</span>
                  {r.last_error && r.status !== "cancelled" && <span className="block text-danger">{r.last_error}</span>}</span>
                <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-ink-subtle" /></button>
              {view === "prevus" && CLIENT.test(r.template_key) && !DEMO && <Button variant="ghost" onClick={() => stop(r)}>Couper</Button>}
            </li>); })}</ul>)}
      </>}
      <MessageText id={open?.id ?? null} title={open ? TEMPLATE_LABELS[open.template_key] ?? "Message" : undefined} onClose={() => setOpen(null)} />
    </div>
  );
}
