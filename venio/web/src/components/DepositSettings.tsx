"use client";
import { ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, Button, Card, CardHeader, Checkbox, Field, Input, Select, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { DEMO } from "@/lib/routes";
import { PageSkeleton } from "@/components/motion";

type Cfg = { connected: boolean; charges_enabled: boolean; enabled: boolean; mode: "percent" | "fixed"; value: number; fee_note: string };

export function DepositSettings() {
  const toast = useToast();
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("");
  useEffect(() => {
    api<Cfg>("/deposits").then((c) => { setCfg(c); setAmount(c.mode === "fixed" ? String(c.value / 100) : String(c.value)); })
      .catch((e) => setError(errorMessage(e)));
  }, []);
  const go = async (path: string) => {
    if (DEMO) { toast("Démonstration : la page Stripe s'ouvrirait ici."); return; }
    setBusy(true);
    try { const r = await api<{ url: string }>(path, { method: "POST" }); window.location.assign(r.url); }
    catch (e) { toast(errorMessage(e), "error"); setBusy(false); }
  };
  const save = async (next: Cfg) => {
    const n = Number(amount.replace(",", "."));
    const value = next.mode === "fixed" ? Math.round(n * 100) : Math.round(n);
    setBusy(true);
    try { setCfg(await api<Cfg>("/deposits", { method: "PUT", body: { enabled: next.enabled, mode: next.mode, value } })); toast("Acompte enregistré"); }
    catch (e) { toast(errorMessage(e), "error"); }
    setBusy(false);
  };
  if (error) return <Alert>{error}</Alert>;
  if (!cfg) return <PageSkeleton />;
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Acompte à la réservation" description="Vos clients paient un acompte par carte pour confirmer leur rendez-vous. L'argent arrive directement sur votre compte bancaire, via Stripe." />
        {DEMO && <Alert kind="info" className="mb-4">Démonstration : compte Stripe fictif, aucun paiement réel.</Alert>}
        {!DEMO && !cfg.charges_enabled && (
          <div className="space-y-3">
            <p className="text-sm text-ink-muted">Étape 1 : reliez votre compte Stripe (gratuit, 5 minutes : identité, IBAN). {cfg.connected && "Votre inscription n'est pas terminée."}</p>
            <Button onClick={() => go("/deposits/connect")} loading={busy}>{cfg.connected ? "Terminer mon inscription Stripe" : "Relier mon compte Stripe"}</Button>
          </div>
        )}
        {cfg.charges_enabled && (
          <div className="space-y-4">
            <Checkbox checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} label="Demander un acompte pour confirmer chaque rendez-vous" />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Type d'acompte">
                <Select value={cfg.mode} onChange={(e) => { setCfg({ ...cfg, mode: e.target.value as Cfg["mode"] }); setAmount(e.target.value === "fixed" ? "20" : "30"); }}>
                  <option value="percent">Pourcentage du prix de la prestation</option>
                  <option value="fixed">Montant fixe</option>
                </Select>
              </Field>
              <Field label={cfg.mode === "fixed" ? "Montant (€)" : "Pourcentage (%)"} hint={cfg.mode === "percent" ? "Les prestations sans prix affiché ne demandent pas d'acompte." : "Minimum 1 €."}>
                <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </Field>
            </div>
            <p className="text-sm text-ink-muted">
              Remboursement automatique si le client annule dans le délai fixé (Paramètres › Page publique) ou si vous annulez.
              Acompte conservé en cas d&apos;annulation tardive ou d&apos;absence. {cfg.fee_note}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={() => save(cfg)} loading={busy}>Enregistrer</Button>
              <Button variant="secondary" onClick={() => go("/deposits/dashboard")} icon={<ExternalLink aria-hidden className="h-4 w-4" />}>Mes versements Stripe</Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
