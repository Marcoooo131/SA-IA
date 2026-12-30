"use client";
import { suivreLaPage } from "@/langues/espace";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { AuthShell, PasswordInput } from "@/components/shell/AuthShell";
import { ApiError, api, errorMessage } from "@/lib/api";

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState<string | null>(null);   // demandé seulement si la double vérification est active
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const r = await api<{ staff?: boolean; seller?: boolean; workspace?: boolean }>("/auth/login", { method: "POST", body: { email, password, ...(code ? { code: code.trim() } : {}) } });
      suivreLaPage();
      // Équipe Veanio : back-office si demandé ou sans espace entreprise.
      const next = new URLSearchParams(window.location.search).get("suite");
      if (r.seller && (r.workspace === false || next === "/vendeur")) { router.push("/vendeur"); return; }
      if (next === "/m" && r.workspace !== false) { router.push("/m"); return; }
      router.push(r.staff && (r.workspace === false || next === "/crm") ? "/crm" : "/app");
    } catch (err) {
      if (err instanceof ApiError && err.code === "second_factor_required") setCode((c) => c ?? "");
      else setError(errorMessage(err));
      setLoading(false);
    }
  }

  return (
    <AuthShell title="Bon retour" intro="Connectez-vous à votre espace." progress={loading ? 1 : email && password ? 0.8 : email ? 0.5 : 0.2}>
      <form onSubmit={submit} className="stagger mt-8 space-y-4">
        <Field label="Email"><Input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></Field>
        <Field label="Mot de passe"><PasswordInput required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
        <p className="-mt-2 text-right text-sm"><Link className="inline-flex min-h-11 items-center text-ink-muted underline underline-offset-2 hover:text-ink" href="/mot-de-passe-oublie">Mot de passe oublié ?</Link></p>
        {code !== null && <Field label="Code de vérification" hint="Celui de votre app d'authentification, ou un code de secours."><Input required autoFocus inputMode="text" autoComplete="one-time-code" maxLength={20} className="tabular text-lg tracking-widest" value={code} onChange={(e) => setCode(e.target.value)} /></Field>}
        {error && <Alert>{error}</Alert>}
        <Button type="submit" loading={loading} size="lg" className="w-full">Se connecter</Button>
        <p className="text-center text-sm text-ink-muted">Pas encore de compte ? <Link className="font-medium text-signal-strong underline underline-offset-2" href="/inscription">Essai gratuit</Link></p>
      </form>
    </AuthShell>
  );
}
