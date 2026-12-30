"use client";
// Droits : qui peut ouvrir l'espace et jusqu'où. Seul le propriétaire modifie.
import { UserPlus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { ago } from "@/components/shell/ActivityList";
import { Alert, Badge, Button, Card, CardHeader, ConfirmDialog, Field, Input, Select, Skeleton, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

type Role = "owner" | "admin" | "member" | "employee";
type Person = { id: string; full_name: string; email: string; activated: boolean; last_login_at: string | null; role: Role; person: string | null; me: boolean };
type Data = { people: Person[]; roles: { key: Role; label: string; help: string }[]; can_manage: boolean };

export function Access() {
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Person | null>(null);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ full_name: "", email: "", role: "member" });
  const load = useCallback(() => api<Data>("/team/access").then(setD).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);
  const act = async (fn: () => Promise<unknown>, done: string) => { setBusy(true); setError(""); try { await fn(); toast(done); await load(); return true; } catch (e) { setError(errorMessage(e)); await load(); return false; } finally { setBusy(false); } };
  if (!d) return error ? <Alert>{error}</Alert> : <Skeleton className="h-64" />;
  const name = (r: Role) => (r === "owner" ? "Propriétaire" : d.roles.find((x) => x.key === r)?.label);
  return (
    <div className="space-y-5">
      {error && !adding && <Alert>{error}</Alert>}
      <Card><CardHeader title="Qui a accès" action={d.can_manage && <Button size="sm" variant="secondary" icon={<UserPlus className="h-4 w-4" />} onClick={() => setAdding(true)}>Donner un accès</Button>} />
        <ul className="-my-1 divide-y divide-line">{d.people.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-0 flex-1 basis-52"><p className="flex items-center gap-2 font-medium"><span className="truncate">{p.full_name}</span>{p.me && <Badge>Vous</Badge>}{!p.activated && <Badge tone="warning">Invitation envoyée</Badge>}</p><p className="truncate text-sm text-ink-muted">{p.email}{p.last_login_at && `, vu ${ago(p.last_login_at)}`}</p></div>
            {d.can_manage && p.role !== "owner" ? <div className="flex items-center gap-1"><Select aria-label={`Droits de ${p.full_name}`} className="!w-auto" value={p.role} disabled={busy} onChange={(e) => act(() => api(`/team/access/${p.id}`, { method: "PUT", body: { role: e.target.value } }), "Droits modifiés")}>{d.roles.map((r) => <option key={r.key} value={r.key} disabled={r.key === "employee" && !p.person}>{r.label}</option>)}</Select><Button size="sm" variant="ghost" onClick={() => setRemoving(p)}>Retirer</Button></div> : <Badge>{name(p.role)}</Badge>}</li>))}</ul></Card>
      <Card><CardHeader title="Ce que chacun peut faire" /><dl className="space-y-3 text-sm">{[{ key: "owner", label: "Propriétaire", help: "Tout, y compris l'abonnement et les droits des autres" }, ...d.roles].map((r) => <div key={r.key} className="grid gap-x-4 sm:grid-cols-[144px_1fr]"><dt className="font-medium">{r.label}</dt><dd className="text-ink-muted">{r.help}</dd></div>)}</dl></Card>
      {adding && <Sheet guard title="Donner un accès" subtitle="Pour quelqu'un qui n'a pas d'agenda à lui : accueil, associé, comptable." onClose={() => setAdding(false)}>
        <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await act(() => api("/team/access", { method: "POST", body: f }), `Invitation envoyée à ${f.email}`)) { setAdding(false); setF({ full_name: "", email: "", role: "member" }); } }}>{error && <Alert>{error}</Alert>}
          <Field label="Prénom et nom"><Input required minLength={2} maxLength={120} value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field><Field label="E-mail"><Input required type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Droits" hint={d.roles.find((r) => r.key === f.role)?.help}><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{d.roles.filter((r) => r.key !== "employee").map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</Select></Field>
          <Button type="submit" loading={busy}>Envoyer l&apos;invitation</Button></form></Sheet>}
      <ConfirmDialog open={!!removing} title={`Retirer l'accès de ${removing?.full_name ?? ""} ?`} confirmLabel="Retirer l'accès" busy={busy} onCancel={() => setRemoving(null)} onConfirm={async () => { if (removing) await act(() => api(`/team/access/${removing.id}`, { method: "DELETE" }), "Accès retiré"); setRemoving(null); }}>Cette personne est déconnectée tout de suite. Ses rendez-vous et sa fiche employé restent.</ConfirmDialog>
    </div>
  );
}
