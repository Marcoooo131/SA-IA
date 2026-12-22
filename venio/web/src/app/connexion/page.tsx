"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthShell } from "@/components/AuthShell";
import { PasswordInput } from "@/components/PasswordInput";
import { Alert, Button, Field, Input } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const r = await api<{ staff?: boolean; seller?: boolean; workspace?: boolean }>("/auth/login", { method: "POST", body: { email, password } });
      // Équipe Veanio : back-office si demandé ou sans espace entreprise.
      const next = new URLSearchParams(window.location.search).get("suite");
      if (r.seller && (r.workspace === false || next === "/vendeur")) { router.push("/vendeur"); return; }
      if (next === "/m" && r.workspace !== false) { router.push("/m"); return; }
      router.push(r.staff && (r.workspace === false || next === "/crm") ? "/crm" : "/app");
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  }

  return (
    <AuthShell title="Connexion" action={<>Pas encore de compte ? <Link className="link" href="/inscription">Essai gratuit</Link></>}>
      <form onSubmit={submit} className="space-y-5">
        <Field label="Email"><Input required type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></Field>
        <Field label="Mot de passe"><PasswordInput required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" loading={loading} size="lg" className="w-full">Se connecter</Button>
        <p><Link className="link inline-block py-1" href="/mot-de-passe-oublie">Mot de passe oublié ?</Link></p>
      </form>
    </AuthShell>
  );
}
