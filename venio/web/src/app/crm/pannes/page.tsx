"use client";
// Pannes : ce qui a échoué sur Veanio, et la base de données est-elle à jour.
import { CheckCircle2, DatabaseZap } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { PageTitle, useStaff } from "@/components/crm/CrmShell";
import { PageSkeleton } from "@/components/motion";
import { Alert, Badge, Button, Card, EmptyState, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

type Row = { signature: string; place: string; message: string; count: number; first_at: string; last_at: string; resolved_at: string | null };
type Data = { errors: Row[]; missing_migrations: string[]; alert_email: string; mail_ready: boolean };
const when = (iso: string) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });

export default function ErrorsPage() {
  const staff = useStaff(), toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => api<Data>("/crm/pannes").then(setD).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);
  if (error) return <Alert>{error}</Alert>;
  if (!d) return <PageSkeleton />;
  const open = d.errors.filter((e) => !e.resolved_at), done = d.errors.filter((e) => e.resolved_at);
  const fix = async (s: string) => { try { await api(`/crm/pannes/${s}/resolue`, { method: "POST" }); toast("Marquée comme corrigée"); load(); } catch (e) { toast(errorMessage(e), "error"); } };
  return (
    <div className="space-y-5">
      <PageTitle title="Pannes" sub={d.mail_ready ? `Un e-mail part à ${d.alert_email} dès qu'une nouvelle erreur apparaît.` : "Les e-mails ne sont pas configurés : les erreurs s'affichent seulement ici."} />
      {d.missing_migrations.length > 0
        ? <Alert title="La base de données est en retard">Il manque ce SQL dans Supabase : <strong>{d.missing_migrations.join(", ")}</strong>. Certaines fonctions ne marchent pas tant qu&apos;il n&apos;est pas passé.</Alert>
        : <Alert kind="success">La base de données est à jour avec le code.</Alert>}
      {open.length === 0 ? <EmptyState title="Aucune panne en cours" icon={<CheckCircle2 className="h-7 w-7" />}>Rien n&apos;a échoué depuis la dernière correction.</EmptyState> : (
        <ul className="space-y-3">{open.map((e) => (
          <li key={e.signature}><Card className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="break-all font-medium">{e.place}</p><Badge tone="bad">{e.count} fois</Badge></div>
            <p className="break-words text-sm text-ink-muted">{e.message}</p>
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-ink-muted">Dernière fois le {when(e.last_at)}, première le {when(e.first_at)}</p>
              {staff.can.edit !== false && <Button size="sm" variant="secondary" onClick={() => fix(e.signature)}>C&apos;est corrigé</Button>}</div>
          </Card></li>))}</ul>)}
      {done.length > 0 && <details className="text-sm"><summary className="cursor-pointer py-2 font-medium">Corrigées ({done.length})</summary><ul className="mt-2 divide-y divide-line">{done.map((e) => <li key={e.signature} className="py-2"><span className="break-all">{e.place}</span><span className="block text-ink-muted">{e.message}</span></li>)}</ul></details>}
      <p className="flex items-start gap-2 text-sm text-ink-muted"><DatabaseZap aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />Aucune donnée de client n&apos;est enregistrée ici : seulement l&apos;endroit et le type d&apos;erreur.</p>
    </div>
  );
}
