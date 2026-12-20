"use client";
// Back-office : mise en service de la réception des emails de réservation (complément Planity).
import { useEffect, useState } from "react";
import { Alert, Button, Card, CardHeader } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { DEMO } from "@/lib/routes";

type Status = { domain: string | null; secret_set: boolean; brevo: boolean };

export function InboundSetup() {
  const [s, setS] = useState<Status | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!DEMO) api<Status>("/crm/inbound/status").then(setS).catch(() => {}); }, []);
  if (DEMO || !s) return null;
  const ready = !!s.domain && s.secret_set && s.brevo;
  return (
    <Card className="space-y-3">
      <CardHeader title="Réception des emails Planity"
        description="Les pros en mode complément transfèrent leurs emails de réservation Planity vers une adresse Veanio." />
      <ul className="space-y-1 text-sm">
        <li>Sous-domaine (VENIO_INBOUND_DOMAIN) : <strong>{s.domain ?? "non renseigné"}</strong></li>
        <li>Clé secrète (VENIO_INBOUND_SECRET) : <strong>{s.secret_set ? "renseignée" : "non renseignée"}</strong></li>
        <li>Clé Brevo : <strong>{s.brevo ? "renseignée" : "non renseignée"}</strong></li>
      </ul>
      {s.domain && (
        <p className="text-sm text-ink-muted">Chez votre hébergeur de nom de domaine, ajoutez pour <code>{s.domain}</code> deux enregistrements MX :
          <code> inbound1.sendinblue.com.</code> (priorité 10) et <code>inbound2.sendinblue.com.</code> (priorité 20).</p>
      )}
      <Button disabled={!ready || busy} onClick={async () => {
        setBusy(true); setMsg(null);
        try { await api("/crm/inbound/setup", { method: "POST" }); setMsg({ ok: true, text: "Webhook de réception créé chez Brevo." }); }
        catch (e) { setMsg({ ok: false, text: errorMessage(e) }); } finally { setBusy(false); }
      }}>Activer la réception chez Brevo</Button>
      {msg && <Alert kind={msg.ok ? "success" : "error"}>{msg.text}</Alert>}
    </Card>
  );
}
