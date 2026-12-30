"use client";
// Le client crée lui-même sa carte de fidélité : /fidelite/inscription?slug=<page du professionnel> (QR code en boutique).
import { Gift } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, Button, Checkbox, Field, Input, Spinner } from "@/components/ui";
import { CardFlat } from "@/components/loyalty/LoyaltyCard";
import type { ProgramFace } from "@/components/loyalty/model";
import { PAYS } from "@/langues/langue";
import { api, errorMessage } from "@/lib/api";

type Info = { business: { name: string; slug: string; logo_url: string | null; color: string | null };
  program: ProgramFace & { winback_enabled: boolean } };

export default function JoinPage() {
  const [slug, setSlug] = useState("");
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState("");
  const [f, setF] = useState({ first_name: "", last_name: "", phone: "", email: "", sms_consent: false, accept_privacy: false, website: "" });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get("slug") ?? "";
    setSlug(s);
    if (!s) { setError("Lien incomplet."); return; }
    api<Info>(`/public/loyalty/join/${encodeURIComponent(s)}`).then(setInfo).catch((e) => setError(errorMessage(e)));
  }, []);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const r = await api<{ created: boolean; token?: string; sent?: string | null }>(`/public/loyalty/join/${encodeURIComponent(slug)}`, {
        method: "POST", body: { ...f, email: f.email || null, phone: f.phone || null } });
      if (r.token) { window.location.href = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/fidelite/?c=${r.token}`; return; }
      setDone(r.sent === "sms" ? "Vous avez déjà une carte : nous venons de vous renvoyer son lien par SMS."
        : r.sent === "email" ? "Vous avez déjà une carte : nous venons de vous renvoyer son lien par email."
        : "Vous avez déjà une carte chez ce professionnel : demandez-lui de vous la renvoyer.");
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  if (error && !info) return <main className="mx-auto max-w-md p-6"><Alert>{error}</Alert></main>;
  if (!info) return <main className="grid min-h-screen place-items-center"><Spinner /></main>;
  const p = info.program;
  return (
    <main className="mx-auto max-w-md space-y-5 px-5 py-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Votre carte {info.business.name}</h1>
        <p className="mt-1.5 flex gap-2 text-ink-muted"><Gift className="h-5 w-5 shrink-0 text-signal-strong" aria-hidden />
          {p.mode === "cagnotte" ? `${p.percent} % de chaque achat crédité sur votre cagnotte.` : `${p.stamps_goal} passages = ${p.reward_label}.`}</p>
      </div>
      <CardFlat business={info.business} program={p} card={{ number: "00000000", first_name: f.first_name.trim() || "Votre prénom", stamps: 0, balance_cents: 0 }} />
      {p.terms && <p className="text-sm text-ink-muted">Conditions : {p.terms}</p>}
      {done ? <Alert kind="success">{done}</Alert> : (
        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Prénom"><Input required value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} autoComplete="given-name" /></Field>
            <Field label="Nom"><Input value={f.last_name} onChange={(e) => setF({ ...f, last_name: e.target.value })} autoComplete="family-name" /></Field>
          </div>
          <Field label="Mobile"><Input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="tel" /></Field>
          <Field label="Email" hint="Votre carte vous est aussi envoyée par email."><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></Field>
          <input type="text" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} />
          {PAYS === "FR" && p.winback_enabled && <Checkbox label={`J'accepte de recevoir un SMS de ${info.business.name} si je ne suis pas revenu depuis longtemps (désinscription à tout moment depuis ma carte).`}
            checked={f.sms_consent} onChange={(e) => setF({ ...f, sms_consent: e.target.checked })} />}
          <Checkbox label="J'accepte que mes coordonnées soient utilisées pour gérer ma carte de fidélité." checked={f.accept_privacy}
            onChange={(e) => setF({ ...f, accept_privacy: e.target.checked })} />
          {error && <Alert>{error}</Alert>}
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!f.first_name.trim() || (!f.phone && !f.email) || !f.accept_privacy}>Créer ma carte</Button>
          <p className="text-center text-xs text-ink-muted"><a className="underline" href="/confidentialite">Confidentialité</a> · Propulsé par Veanio</p>
        </form>
      )}
    </main>
  );
}
