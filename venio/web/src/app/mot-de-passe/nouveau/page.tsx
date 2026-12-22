"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AuthShell } from "@/components/AuthShell";
import { PasswordInput } from "@/components/PasswordInput";
import { Alert, Button, Field } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

export default function NewPassword() {
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => setToken(new URLSearchParams(window.location.search).get("jeton") ?? ""), []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 10) { setError("Le mot de passe doit contenir au moins 10 caractères."); return; }
    if (password !== confirm) { setError("Les deux mots de passe ne sont pas identiques."); return; }
    setLoading(true);
    try { await api("/auth/password/reset", { method: "POST", body: { token, password } }); setDone(true); }
    catch (err) { setError(errorMessage(err)); }
    setLoading(false);
  }

  return (
    <AuthShell title="Nouveau mot de passe" action={<Link className="link" href="/connexion">Se connecter</Link>}>
      {done ? (
        <div className="space-y-5">
          <Alert kind="success" title="Mot de passe modifié">Par sécurité, toutes vos sessions ont été fermées. Connectez-vous avec votre nouveau mot de passe.</Alert>
          <Link href="/connexion" className="inline-flex font-medium text-signal-strong underline underline-offset-2">Se connecter</Link>
        </div>
      ) : token === "" ? (
        <div className="space-y-5">
          <Alert>Ce lien est incomplet. Ouvrez le lien reçu par email, ou demandez-en un nouveau.</Alert>
          <Link href="/mot-de-passe-oublie" className="inline-flex font-medium text-signal-strong underline underline-offset-2">Demander un nouveau lien</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <Field label="Nouveau mot de passe" hint="10 caractères minimum."><PasswordInput required minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" /></Field>
          <Field label="Confirmez le mot de passe"><PasswordInput required value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" /></Field>
          {error && (
            <Alert>{error}{/plus valable/.test(error) && <> <Link href="/mot-de-passe-oublie" className="font-semibold underline underline-offset-2">Demander un nouveau lien</Link></>}</Alert>
          )}
          <Button type="submit" loading={loading} disabled={token === null} size="lg" className="w-full">Enregistrer</Button>
        </form>
      )}
    </AuthShell>
  );
}
