"use client";
import { BellRing } from "lucide-react";
import { useState } from "react";
import { Alert, Button, Checkbox, Field, Input } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

/** « Aucun créneau ne vous convient ? » : inscription à la liste d'attente, prévenu par e-mail si une place se libère. */
export function WaitlistForm({ slug, serviceKey, tenantName }: { slug: string; serviceKey: string | null; tenantName: string }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ first_name: "", email: "", phone: "", note: "", accept: false });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setBusy(true); setError("");
    try {
      await api(`/public/${slug}/waitlist`, { method: "POST", body: { first_name: f.first_name, email: f.email, phone: f.phone || null,
        note: f.note || null, service_key: serviceKey, accept_privacy: f.accept } });
      setDone(true);
    } catch (e) { setError(errorMessage(e)); }
    setBusy(false);
  };
  if (done) return <Alert kind="success" title="Vous êtes sur la liste d'attente">Dès qu&apos;un créneau se libère chez {tenantName}, vous recevez un e-mail. Le premier qui réserve obtient la place.</Alert>;
  if (!open) return (
    <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 text-sm font-medium underline">
      <BellRing aria-hidden className="h-4 w-4" />Aucun créneau ne vous convient ? Être prévenu si une place se libère
    </button>
  );
  return (
    <div className="space-y-3 rounded-card border border-line p-4">
      <p className="font-medium">Liste d&apos;attente</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Prénom"><Input value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} autoComplete="given-name" /></Field>
        <Field label="E-mail"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></Field>
        <Field label="Téléphone" optional><Input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="tel" /></Field>
        <Field label="Vos disponibilités" optional><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Ex. le soir après 18 h" /></Field>
      </div>
      <Checkbox checked={f.accept} onChange={(e) => setF({ ...f, accept: e.target.checked })}
        label={<>J&apos;accepte que {tenantName} me contacte au sujet d&apos;un créneau (<a className="underline" href="/legal/confidentialite" target="_blank">confidentialité</a>).</>} />
      {error && <Alert>{error}</Alert>}
      <Button onClick={submit} loading={busy} disabled={!f.first_name || !f.email || !f.accept}>M&apos;inscrire</Button>
    </div>
  );
}
