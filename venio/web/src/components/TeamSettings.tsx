"use client";
// Paramètres › Équipe : collaborateurs, couleur dans l'agenda, prestations de chacun et accès salarié.
import { Mail, Plus, UserMinus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Switch, useToast, type BadgeTone } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { PageSkeleton } from "@/components/motion";

type Member = { id: string; name: string; job_title: string | null; color: string; is_active: boolean; email: string | null;
  access: "responsable" | "actif" | "invité" | null; upcoming: number; service_ids: string[] };
type Team = { members: Member[]; services: { id: string; name: string }[] };

const ACCESS: Record<string, [string, BadgeTone]> = { responsable: ["Responsable", "accent"], actif: ["Accès actif", "good"], "invité": ["Invitation envoyée", "warning"] };
const PALETTE = ["#2f6fed", "#e0663a", "#1f8a4c", "#9b51e0", "#d4a017", "#0e9aa7", "#c2185b", "#5d6d7e"];

export function TeamSettings() {
  const toast = useToast();
  const [team, setTeam] = useState<Team | null>(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", job_title: "", email: "" });
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<Team>("/team").then(setTeam).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);

  const patch = async (m: Member, body: Partial<Member>) => {
    try {
      const updated = await api<Member>(`/team/${m.id}`, { method: "PATCH", body });
      setTeam((t) => t && { ...t, members: t.members.map((x) => (x.id === m.id ? updated : x)) });
    } catch (e) { toast(errorMessage(e)); }
  };

  const add = async () => {
    setBusy(true); setError("");
    try {
      await api("/team", { method: "POST", body: { name: form.name.trim(), job_title: form.job_title.trim() || null, email: form.email.trim() || null } });
      toast(form.email ? `Collaborateur ajouté, invitation envoyée à ${form.email}` : "Collaborateur ajouté");
      setForm({ name: "", job_title: "", email: "" });
      await load();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  if (!team) return error ? <Alert>{error}</Alert> : <PageSkeleton />;

  return (
    <div className="space-y-5">
      <Card className="space-y-4">
        <CardHeader title="Ajouter un collaborateur"
          description="Chaque collaborateur a sa colonne dans l'agenda et ses horaires. Avec une adresse email, il reçoit un accès réduit : il ne voit que ses rendez-vous et reçoit leurs notifications." />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Prénom et nom"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Sarah Lemoine" /></Field>
          <Field label="Poste (facultatif)"><Input value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })} placeholder="Ex. assistante" /></Field>
          <Field label="Email pour son accès (facultatif)"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="sarah@exemple.fr" /></Field>
        </div>
        <Button onClick={add} loading={busy} disabled={!form.name.trim()}><Plus aria-hidden className="h-4 w-4" />Ajouter</Button>
        {error && <Alert>{error}</Alert>}
      </Card>

      {team.members.map((m) => <MemberCard key={m.id} m={m} services={team.services} onPatch={(b) => patch(m, b)} onReload={load} />)}
      <p className="text-sm text-ink-muted">Les horaires de chaque collaborateur se règlent dans l&apos;onglet Horaires. Dans l&apos;agenda, un menu sur chaque rendez-vous permet de l&apos;attribuer à quelqu&apos;un d&apos;autre.</p>
    </div>
  );
}

function MemberCard({ m, services, onPatch, onReload }: { m: Member; services: Team["services"]; onPatch: (b: Partial<Member>) => void; onReload: () => void }) {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(m.name);
  const access = m.access ? ACCESS[m.access] : null;

  const invite = async () => {
    setBusy(true);
    try { await api(`/team/${m.id}/access`, { method: "POST", body: { email: email.trim() } }); toast(`Invitation envoyée à ${email.trim()}`); setEmail(""); onReload(); }
    catch (e) { toast(errorMessage(e)); } finally { setBusy(false); }
  };
  const revoke = async () => {
    if (!confirm(`Retirer l'accès de ${m.name} ? Ses rendez-vous restent dans l'agenda.`)) return;
    try { await api(`/team/${m.id}/access`, { method: "DELETE" }); toast("Accès retiré"); onReload(); } catch (e) { toast(errorMessage(e)); }
  };

  return (
    <Card className={m.is_active ? "space-y-4" : "space-y-4 opacity-70"}>
      <div className="flex flex-wrap items-center gap-3">
        <span aria-hidden className="grid h-10 w-10 place-items-center rounded-full text-sm font-semibold text-white" style={{ background: m.color }}>
          {m.name.split(" ").map((w) => w.charAt(0)).join("").slice(0, 2).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <Input aria-label="Nom" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== m.name && onPatch({ name: name.trim() })}
            className="h-9 max-w-xs font-semibold" />
          <p className="mt-1 text-xs text-ink-muted">{m.job_title ? `${m.job_title} · ` : ""}{m.upcoming} rendez-vous à venir</p>
        </div>
        {access && <Badge tone={access[1]}>{access[0]}</Badge>}
        <Switch checked={m.is_active} onChange={(v) => onPatch({ is_active: v })} label="Actif" />
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Couleur dans l'agenda">
        <span className="text-sm text-ink-muted">Couleur :</span>
        {PALETTE.map((c) => (
          <button key={c} type="button" aria-label={`Couleur ${c}`} aria-pressed={m.color === c} onClick={() => onPatch({ color: c })}
            className="h-6 w-6 rounded-full ring-offset-2" style={{ background: c, boxShadow: m.color === c ? `0 0 0 2px #fff, 0 0 0 4px ${c}` : undefined }} />
        ))}
      </div>

      {services.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-medium">Prestations réalisées</p>
          <div className="flex flex-wrap gap-2">
            {services.map((sv) => {
              const on = m.service_ids.includes(sv.id);
              return (
                <button key={sv.id} type="button" aria-pressed={on}
                  onClick={() => onPatch({ service_ids: on ? m.service_ids.filter((x) => x !== sv.id) : [...m.service_ids, sv.id] })}
                  className={on ? "rounded-full border border-ink bg-ink px-3 py-1 text-sm text-white" : "rounded-full border border-line bg-surface px-3 py-1 text-sm text-ink-muted"}>
                  {sv.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {m.access === "responsable" ? null : m.access ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-sunken px-3 py-2 text-sm">
          <span className="flex items-center gap-2"><Mail aria-hidden className="h-4 w-4" />{m.email}</span>
          <Button variant="ghost" size="sm" onClick={revoke}><UserMinus aria-hidden className="h-4 w-4" />Retirer l&apos;accès</Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Donner un accès à son agenda" className="min-w-56 flex-1">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Son adresse email" />
          </Field>
          <Button variant="secondary" onClick={invite} loading={busy} disabled={!email.includes("@")}><Mail aria-hidden className="h-4 w-4" />Envoyer l&apos;invitation</Button>
        </div>
      )}
    </Card>
  );
}
