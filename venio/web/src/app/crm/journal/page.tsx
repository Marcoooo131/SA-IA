"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PageTitle, useStaff } from "@/components/crm/CrmShell";
import { Alert, Card } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { AUDIT_ACTIONS, accountPath } from "@/lib/crm";
import { PageSkeleton } from "@/components/motion";

type Ev = { action: string; data: Record<string, unknown>; created_at: string; target_tenant_id: string | null; actor: string | null; account: string | null };

export default function JournalPage() {
  const me = useStaff();
  const [rows, setRows] = useState<Ev[] | null>(null);
  const [error, setError] = useState("");
  const [views, setViews] = useState(false);
  useEffect(() => { api<{ events: Ev[] }>("/crm/audit?limit=500").then((r) => setRows(r.events)).catch((e) => setError(errorMessage(e))); }, []);
  if (!me.can.manage_staff) return <Alert>Réservé aux administrateurs du back-office.</Alert>;
  const list = (rows ?? []).filter((e) => views || e.action !== "view");
  return (
    <div className="space-y-5">
      <PageTitle title="Journal de l'équipe" sub="Traçabilité : qui a consulté ou modifié quel compte, et quand."
        action={<label className="flex items-center gap-2 text-sm text-ink-muted"><input type="checkbox" checked={views} onChange={(e) => setViews(e.target.checked)} />Afficher les consultations</label>} />
      {error && <Alert>{error}</Alert>}
      {!rows ? <PageSkeleton rows={3} /> : list.length === 0 ? <Card><p className="text-sm text-ink-muted">Aucune action enregistrée.</p></Card> : (
        <Card padded={false} className="relative overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-line text-xs text-ink-muted"><tr><th className="px-5 py-2">Date</th><th className="px-3 py-2">Membre</th><th className="px-3 py-2">Action</th><th className="px-3 py-2">Compte</th><th className="px-3 py-2">Détail</th></tr></thead>
            <tbody className="divide-y divide-line">
              {list.map((e, i) => (
                <tr key={i}>
                  <td className="whitespace-nowrap px-5 py-2 text-ink-muted">{new Date(e.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</td>
                  <td className="px-3 py-2">{e.actor ?? "—"}</td>
                  <td className="px-3 py-2">{AUDIT_ACTIONS[e.action] ?? e.action}</td>
                  <td className="px-3 py-2">{e.target_tenant_id ? <Link className="hover:underline" href={accountPath(e.target_tenant_id)}>{e.account ?? "compte supprimé"}</Link> : "—"}</td>
                  <td className="px-3 py-2 text-xs text-ink-muted">{Object.entries(e.data ?? {}).filter(([k]) => k !== "user_id").map(([k, v]) => `${k} : ${String(v)}`).join(" · ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
