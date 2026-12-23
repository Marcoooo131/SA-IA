"use client";
// Double vérification : un code à 6 chiffres en plus du mot de passe, avec l'app d'authentification du téléphone.
import { ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { PasswordInput } from "@/components/shell/AuthShell";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

type Start = { secret: string; uri: string; qr: string };

export function SecondFactor() {
  const toast = useToast();
  const [s, setS] = useState<{ enabled: boolean; recovery_left: number } | null>(null);
  const [step, setStep] = useState<"idle" | "password" | "scan" | "codes">("idle");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [start, setStart] = useState<Start | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => api<{ enabled: boolean; recovery_left: number }>("/auth/second-factor").then(setS).catch(() => {});   // base pas encore à jour : le bloc ne s'affiche pas
  useEffect(() => { load(); }, []);
  if (!s) return null;
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(""); try { await fn(); } catch (e) { setError(errorMessage(e)); } setBusy(false); };
  const confirm = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    if (s.enabled) { await api("/auth/second-factor/disable", { method: "POST", body: { password } }); toast("Double vérification désactivée"); setStep("idle"); await load(); }
    else { setStart(await api<Start>("/auth/second-factor/start", { method: "POST", body: { password } })); setStep("scan"); }
    setPassword("");
  }); };
  const enable = (e: React.FormEvent) => { e.preventDefault(); run(async () => { setCodes((await api<{ recovery: string[] }>("/auth/second-factor/enable", { method: "POST", body: { code } })).recovery); setCode(""); setStep("codes"); await load(); }); };
  return (
    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><ShieldCheck aria-hidden className="h-5 w-5" />Double vérification {s.enabled && <Badge tone="good">Active</Badge>}</span>} description="Un code de votre téléphone en plus du mot de passe : même si quelqu'un le trouve, il ne peut pas entrer." />
      {error && <Alert className="mb-4">{error}</Alert>}
      {step === "idle" && <div className="space-y-3">{s.enabled && <p className="text-sm text-ink-muted">Codes de secours restants : {s.recovery_left}.</p>}<Button variant="secondary" onClick={() => { setStep("password"); setError(""); }}>{s.enabled ? "Désactiver" : "Activer"}</Button></div>}
      {step === "password" && <form onSubmit={confirm} className="max-w-sm space-y-4"><Field label="Votre mot de passe"><PasswordInput required aria-label="Votre mot de passe" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field><div className="flex gap-2"><Button type="submit" loading={busy}>{s.enabled ? "Désactiver" : "Continuer"}</Button><Button variant="ghost" onClick={() => setStep("idle")}>Annuler</Button></div></form>}
      {step === "scan" && start && <form onSubmit={enable} className="grid gap-6 md:grid-cols-[auto_1fr]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={start.qr} alt="Code à scanner avec votre app d'authentification" className="h-44 w-44 rounded-control bg-white max-md:mx-auto" />
        <div className="space-y-4"><ol className="list-decimal space-y-2 pl-5 text-sm"><li>Installez une app d&apos;authentification, par exemple Google Authenticator.</li><li>Scannez ce code. Sur ce téléphone, <a className="font-medium underline underline-offset-2" href={start.uri}>ouvrez l&apos;app directement</a> ou saisissez la clé : <span className="break-all font-mono text-xs">{start.secret}</span></li><li>Tapez le code à 6 chiffres affiché.</li></ol>
          <Field label="Code à 6 chiffres"><Input required inputMode="numeric" autoComplete="one-time-code" maxLength={7} className="tabular block max-w-40 text-lg tracking-widest" value={code} onChange={(e) => setCode(e.target.value)} /></Field><Button type="submit" loading={busy} disabled={code.replace(/\D/g, "").length !== 6}>Activer</Button></div></form>}
      {step === "codes" && <div className="space-y-4"><Alert kind="warning">Notez ces codes de secours et rangez-les ailleurs que sur ce téléphone. Chacun marche une fois, si vous perdez votre téléphone. Ils ne seront plus affichés.</Alert>
        <ul className="grid grid-cols-2 gap-2 font-mono sm:grid-cols-4">{codes.map((c) => <li key={c} className="rounded-control bg-sunken px-3 py-2 text-center text-sm">{c}</li>)}</ul>
        <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => navigator.clipboard.writeText(codes.join("\n")).then(() => toast("Codes copiés")).catch(() => {})}>Copier</Button><Button onClick={() => { setStep("idle"); setCodes([]); }}>Je les ai notés</Button></div></div>}
    </Card>
  );
}
