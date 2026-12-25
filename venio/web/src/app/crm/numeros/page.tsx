"use client";
import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageTitle, useStaff } from "@/components/crm/CrmShell";
import { Alert, Badge, Button, Card, CardHeader, Field, IconButton, Input, Spinner, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { shortDate } from "@/lib/crm";

type Num = { e164: string; label: string | null; created_at: string; assigned_at: string | null; tenant_id: string | null; line_id: string | null; tenant_name: string | null };
type Stock = { numbers: Num[]; webhook_url: string; free: number };

export default function NumbersPage() {
  const me = useStaff();
  const toast = useToast();
  const [d, setD] = useState<Stock | null>(null);
  const [error, setError] = useState("");
  const [e164, setE164] = useState("");
  const [label, setLabel] = useState("");
  const load = useCallback(() => api<Stock>("/crm/numbers").then(setD).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);
  const add = async () => {
    try { await api("/crm/numbers", { method: "POST", body: { e164, label: label || null } }); toast("Numéro ajouté au stock"); setE164(""); setLabel(""); await load(); }
    catch (e) { toast(errorMessage(e), "error"); }
  };
  const remove = async (n: string) => {
    if (!window.confirm(`Retirer ${n} du stock ?`)) return;
    try { await api(`/crm/numbers/${encodeURIComponent(n)}`, { method: "DELETE" }); await load(); }
    catch (e) { toast(errorMessage(e), "error"); }
  };
  if (!me.can.manage_staff) return <Alert>Réservé aux administrateurs du back-office.</Alert>;
  return (
    <div className="space-y-6">
      <PageTitle title="Numéros Veanio" sub="Les numéros Twilio achetés par l'équipe. Un client abonné en obtient un d'un clic ; vous pouvez aussi l'attribuer depuis la fiche du compte." />
      {error && <Alert>{error}</Alert>}
      {d && d.free === 0 && <Alert kind="warning" title="Stock vide">Les clients qui cliquent sur « Obtenir mon numéro Veanio » verront un message d&apos;attente et vous recevrez un e-mail.</Alert>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,21fr)_minmax(0,13fr)]">
        <Card padded={false} className="relative overflow-x-auto">
          {!d ? <div className="p-5"><Spinner /></div> : (
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="border-b border-line text-xs text-ink-muted"><tr><th className="px-5 py-2">Numéro</th><th className="px-3 py-2">Attribué à</th><th className="px-3 py-2">Ajouté</th><th /></tr></thead>
              <tbody className="divide-y divide-line">
                {d.numbers.length === 0 && <tr><td colSpan={4} className="px-5 py-4 text-ink-muted">Aucun numéro dans le stock.</td></tr>}
                {d.numbers.map((n) => (
                  <tr key={n.e164}>
                    <td className="px-5 py-3"><code>{n.e164}</code>{n.label && <span className="ml-2 text-ink-muted">{n.label}</span>}</td>
                    <td className="px-3 py-3">{n.line_id && n.tenant_id
                      ? <Link className="underline" href={`/crm/compte?id=${n.tenant_id}`}>{n.tenant_name ?? "Compte"}</Link>
                      : <Badge tone="good">Libre</Badge>}</td>
                    <td className="px-3 py-3 text-ink-muted">{shortDate(n.created_at)}</td>
                    <td className="px-3 py-3 text-right">{!n.line_id && <IconButton label="Retirer du stock" onClick={() => remove(n.e164)}><Trash2 className="h-4 w-4" /></IconButton>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Ajouter un numéro" />
            <div className="space-y-3">
              <Field label="Numéro Twilio"><Input type="tel" value={e164} onChange={(e) => setE164(e.target.value)} placeholder="+33 9 70 00 00 00" /></Field>
              <Field label="Note" optional><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Ex. Paris" /></Field>
              <Button onClick={add} disabled={!e164.trim()} icon={<Plus aria-hidden className="h-4 w-4" />}>Ajouter au stock</Button>
            </div>
          </Card>
          {d && (
            <Card>
              <CardHeader title="Réglage Twilio (une fois par numéro)" />
              <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-muted">
                <li>Twilio → Phone Numbers → le numéro → Voice Configuration.</li>
                <li>« A call comes in » : Webhook, HTTP POST, adresse :</li>
              </ol>
              <code className="mt-2 block break-all rounded bg-surface px-2 py-1 text-xs">{d.webhook_url}</code>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
