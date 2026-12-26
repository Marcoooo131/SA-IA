"use client";
// « On en parle ? » : laisser son nom et un moyen d'être joint, pendant ou après la démonstration. Jamais obligatoire.
import Link from "next/link";
import { useState } from "react";
import { Honeypot } from "@/components/site/LeadForms";
import { Alert, Button, Checkbox, Field, Input, cx } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { NO_CONTACT, contactGiven, leaveContact, type DemoContactFields } from "@/lib/demoContact";

export function ContactFields({ value: f, onChange, required = false }: { value: DemoContactFields; onChange: (f: DemoContactFields) => void; required?: boolean }) {
  return (
    <div className="relative space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Votre nom"><Input required={required} maxLength={120} autoComplete="name" value={f.name} onChange={(e) => onChange({ ...f, name: e.target.value })} /></Field>
        <Field label="Téléphone ou e-mail"><Input required={required} maxLength={254} autoComplete="tel" value={f.reach} onChange={(e) => onChange({ ...f, reach: e.target.value })} /></Field>
      </div>
      <Honeypot value={f.website} onChange={(website) => onChange({ ...f, website })} />
      <Checkbox required={required} checked={f.accept_privacy} onChange={(e) => onChange({ ...f, accept_privacy: e.target.checked })}
        label={<>J&apos;accepte que Veanio me recontacte par téléphone ou par e-mail pour me présenter son service (<Link className="underline underline-offset-2" href="/legal/confidentialite" target="_blank">confidentialité</Link>).</>} />
    </div>
  );
}

export function DemoContact({ trade, className }: { trade?: string; className?: string }) {
  const [f, setF] = useState(NO_CONTACT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(contactGiven);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try { await leaveContact(f, trade); setSent(true); } catch (err) { setError(errorMessage(err)); }
    setBusy(false);
  };
  if (sent) return <Alert kind="success" title="C'est noté" className={className}>Nous vous recontactons sous 24 heures ouvrées pour répondre à vos questions.</Alert>;
  return (
    <form onSubmit={send} className={cx("space-y-4 rounded-card border border-line bg-surface p-5", className)}>
      <div><p className="text-lg font-semibold text-ink">Une question ? On vous rappelle.</p><p className="mt-1 text-sm text-ink-muted">Dix minutes au téléphone pour voir si Veanio convient à votre activité.</p></div>
      <ContactFields value={f} onChange={setF} required />
      {error && <Alert>{error}</Alert>}
      <Button type="submit" variant="secondary" size="lg" loading={busy} className="max-sm:w-full">Être rappelé</Button>
    </form>
  );
}
