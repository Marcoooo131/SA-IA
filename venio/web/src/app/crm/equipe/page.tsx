"use client";
import { UserPlus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { PageTitle, RoleBadge, useStaff } from "@/components/crm/CrmShell";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Select, Spinner, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { STAFF_ROLES, type StaffRole, shortDate, sinceLabel } from "@/lib/crm";

type Member = { user_id: string; full_name: string; email: string; role: StaffRole; active: boolean; created_at: string; last_login_at: string | null; created_by: string | null };

export default function TeamPage() {
  const me = useStaff();
  const toast = useToast();
  const [rows, setRows] = useState<Member[] | null>(null);
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("support");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api<{ staff: Member[] }>("/crm/staff").then((r) => setRows(r.staff)).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast(ok); await load(); return true; } catch (e) { toast(errorMessage(e), "error"); return false; }
  };
  const roles = (Object.keys(STAFF_ROLES) as StaffRole[]).filter((r) => r !== "owner" || me.can.grant_owner);

  if (!me.can.manage_staff) return <Alert>Réservé aux administrateurs du back-office.</Alert>;
  return (
    <div className="space-y-6">
      <PageTitle title="Équipe & accès" sub="Qui peut ouvrir le back-office Veanio, et ce que chaque rôle autorise." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,21fr)_minmax(0,13fr)]">
        <Card padded={false} className="relative overflow-x-auto">
          {error && <div className="p-5"><Alert>{error}</Alert></div>}
          {!rows ? <div className="p-5"><Spinner /></div> : (
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-line text-xs text-ink-muted"><tr><th className="px-5 py-2">Membre</th><th className="px-3 py-2">Rôle</th><th className="px-3 py-2">Connexion</th><th className="px-3 py-2">Accès</th></tr></thead>
              <tbody className="divide-y divide-line">
                {rows.length === 0 && <tr><td colSpan={4} className="px-5 py-4 text-ink-muted">Aucun membre ajouté. Les propriétaires définis par VENIO_STAFF_OWNER_EMAILS ont toujours accès.</td></tr>}
                {rows.map((m) => {
                  const self = m.user_id === me.user_id;
                  const locked = self || (m.role === "owner" && !me.can.grant_owner);
                  return (
                    <tr key={m.user_id} className={m.active ? "" : "opacity-60"}>
                      <td className="px-5 py-2.5"><p className="font-medium">{m.full_name}{self && " (vous)"}</p><p className="text-xs text-ink-muted">{m.email} · ajouté le {shortDate(m.created_at)}{m.created_by && ` par ${m.created_by}`}</p></td>
                      <td className="px-3 py-2.5">{locked ? <RoleBadge role={m.role} /> : (
                        <Select aria-label={`Rôle de ${m.full_name}`} value={m.role} className="w-auto py-1"
                          onChange={(e) => act(() => api(`/crm/staff/${m.user_id}`, { method: "PATCH", body: { role: e.target.value } }), "Rôle modifié")}>
                          {roles.map((r) => <option key={r} value={r}>{STAFF_ROLES[r].label}</option>)}
                        </Select>
                      )}</td>
                      <td className="px-3 py-2.5 text-ink-muted">{sinceLabel(m.last_login_at)}</td>
                      <td className="px-3 py-2.5">{locked ? <Badge tone={m.active ? "good" : "neutral"}>{m.active ? "Actif" : "Retiré"}</Badge> : (
                        <Button size="sm" variant={m.active ? "ghost" : "secondary"}
                          onClick={() => act(() => api(`/crm/staff/${m.user_id}`, { method: "PATCH", body: { active: !m.active } }), m.active ? "Accès retiré" : "Accès rétabli")}>
                          {m.active ? "Retirer l'accès" : "Rétablir"}
                        </Button>
                      )}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Donner accès" description="La personne doit déjà avoir un compte Veanio (inscription ou invitation)." />
            <form className="space-y-3" onSubmit={async (e) => {
              e.preventDefault(); setBusy(true);
              if (await act(() => api("/crm/staff", { method: "POST", body: { email, role } }), "Accès donné")) setEmail("");
              setBusy(false);
            }}>
              <Field label="Email du compte"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
              <Field label="Rôle"><Select value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
                {roles.map((r) => <option key={r} value={r}>{STAFF_ROLES[r].label}</option>)}
              </Select></Field>
              <Button type="submit" loading={busy} icon={<UserPlus className="h-4 w-4" />}>Ajouter</Button>
            </form>
          </Card>
          <Card>
            <CardHeader title="Rôles" />
            <ul className="space-y-2 text-sm">{(Object.keys(STAFF_ROLES) as StaffRole[]).map((r) => (
              <li key={r}><RoleBadge role={r} /> <span className="text-ink-muted">{STAFF_ROLES[r].help}</span></li>
            ))}</ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
