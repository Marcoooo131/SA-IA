"use client";
// Suppression définitive d'un compte client : montre ce qui sera effacé, demande de retaper le nom.
import { useEffect, useState } from "react";
import { Alert, Button, Field, Input, Modal, Spinner } from "@/components/ui";
import { HoldButton } from "@/components/motion/gestes";
import { api, errorMessage } from "@/lib/api";
import { eur } from "@/lib/crm";

type Preview = { ready: boolean; name: string; bookings: number; upcoming: number; contacts: number; members: number; files: number; live_subscription: boolean; revenue_cents: number };
const n = (v: number, one: string, many = `${one}s`) => `${v} ${v > 1 ? many : one}`;
const same = (a: string, b: string) => a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();

export function DeleteAccount({ id, onClose, onDeleted }: { id: string; onClose: () => void; onDeleted: (name: string) => void }) {
  const [p, setP] = useState<Preview | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { api<Preview>(`/crm/accounts/${id}/deletion`).then(setP).catch((e) => setError(errorMessage(e))); }, [id]);
  const run = async () => {
    setBusy(true); setError("");
    try { await api(`/crm/accounts/${id}/delete`, { method: "POST", body: { name } }); onDeleted(p!.name); } catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Supprimer ce client" footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button>
      <HoldButton loading={busy} disabled={!p?.ready || !same(name, p.name)} onConfirm={run}>Supprimer définitivement</HoldButton></>}>
      <div className="space-y-4">
        {!p ? !error && <Spinner /> : <>
          <p>Tout l&apos;espace de <strong>{p.name}</strong> sera effacé, sans retour possible.</p>
          <ul className="list-disc space-y-1 pl-5 text-ink-muted">
            <li>Sa page de réservation, ses réglages et {n(p.members, "accès", "accès")}</li>
            <li>{n(p.contacts, "client")}, {n(p.bookings, "rendez-vous", "rendez-vous")} et {n(p.files, "fichier")}</li>
            {p.revenue_cents > 0 && <li>Ses {eur(p.revenue_cents)} encaissés sortent des statistiques. Les factures restent dans Stripe.</li>}
          </ul>
          {p.live_subscription && <Alert kind="warning">Son abonnement Stripe sera arrêté tout de suite, sans remboursement automatique.</Alert>}
          {p.upcoming > 0 && <Alert kind="warning">{n(p.upcoming, "rendez-vous", "rendez-vous")} à venir : les clients concernés ne seront pas prévenus.</Alert>}
          {!p.ready && <Alert>Le script SQL 0036 n&apos;est pas encore passé dans Supabase : la suppression est bloquée en attendant.</Alert>}
          <p className="text-ink-muted">Pour couper l&apos;accès sans rien effacer, utilisez plutôt « Suspendre l&apos;espace » dans l&apos;onglet Accès.</p>
          <Field label={`Retapez « ${p.name} » pour confirmer`}><Input autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        </>}
        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}
