"use client";
// Mon profil : identité, préférences d'affichage, notifications, sécurité et données.
import { MailCheck, MailWarning } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AccountSettings } from "@/components/AccountSettings";
import { useMe } from "@/components/AppShell";
import { SecondFactor } from "@/components/org/SecondFactor";
import { PushToggle } from "@/components/PushToggle";
import { LanguageChoice } from "@/components/shell/LanguageChoice";
import { Alert, Button, Card, CardHeader, Field, Input, Switch, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { setCalm } from "@/lib/motion";
import { DEMO } from "@/lib/routes";

const ROLE = { owner: "Propriétaire", admin: "Responsable", member: "Accueil", employee: "Salarié" };

export function ProfileView() {
  const me = useMe(), toast = useToast();
  const [name, setName] = useState(me.user.full_name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [still, setStill] = useState(false);
  useEffect(() => setStill(document.documentElement.dataset.motion === "reduced"), []);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try { const r = await api<{ full_name: string }>("/auth/me", { method: "PUT", body: { full_name: name } }); setName(r.full_name); window.dispatchEvent(new CustomEvent("veanio:nom", { detail: r.full_name })); toast("Nom enregistré"); } catch (err) { setError(errorMessage(err)); }
    setBusy(false);
  };
  const Mail = me.user.email_verified === false ? MailWarning : MailCheck;
  return (
    <div className="space-y-5">
      <div className="night-panel flex flex-wrap items-center gap-5 rounded-frame p-6 shadow-float md:p-8">
        <span aria-hidden className="pop grid h-16 w-16 shrink-0 place-items-center rounded-full border-[3px] border-white text-xl font-semibold">{me.user.full_name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}</span>
        <div className="min-w-0 flex-1"><p className="truncate font-display text-2xl font-semibold md:text-3xl">{me.user.full_name}</p><p className="truncate text-white/70">{ROLE[me.role]}, {me.tenant.name}</p></div>
        {me.role === "owner" && <Link href="/app/abonnement" className="press inline-flex h-11 items-center justify-center rounded-control border max-md:w-full border-white/20 px-4 text-sm font-medium hover:bg-white/10">{me.subscription?.plan_name ?? "Abonnement"}</Link>}
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Informations personnelles" />
          <form onSubmit={save} className="space-y-4">
            <Field label="Nom affiché"><Input required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></Field>
            <div className="flex items-center gap-3 rounded-control bg-sunken/70 px-3 py-2.5 text-sm"><Mail aria-hidden className={`h-5 w-5 shrink-0 ${me.user.email_verified === false ? "text-warning" : "text-success"}`} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{me.user.email}</span><span className="text-ink-muted">{me.user.email_verified === false ? "Adresse à confirmer" : "Adresse de connexion"}</span></span></div>
            {error && <Alert>{error}</Alert>}
            <Button type="submit" loading={busy} disabled={name.trim() === me.user.full_name || name.trim().length < 2}>Enregistrer</Button>
          </form>
        </Card>
        <Card>
          <CardHeader title="Préférences" description="Sur cet appareil" />
          <Switch checked={still} onChange={(v) => { setStill(v); setCalm(v); }} label="Réduire les animations" description="Les écrans changent sans glissement ni effet. Le réglage de votre téléphone est aussi respecté." />
          {!DEMO && <LanguageChoice />}
        </Card>
      </div>
      <PushToggle />
      <SecondFactor />
      <AccountSettings />
    </div>
  );
}
