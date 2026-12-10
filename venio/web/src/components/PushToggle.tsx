"use client";
import { Bell, BellOff } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, Button, Card, CardHeader, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { DEMO } from "@/lib/routes";

function b64ToBytes(b64: string): Uint8Array {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Active les notifications « Nouveau rendez-vous » sur cet appareil (téléphone, application Android, ordinateur). */
export function PushToggle() {
  const toast = useToast();
  const [supported, setSupported] = useState(true);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (DEMO || !("serviceWorker" in navigator) || !("PushManager" in window)) { setSupported(false); return; }
    navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => setOn(!!s)).catch(() => {});
  }, []);
  const enable = async () => {
    setBusy(true);
    try {
      const { key } = await api<{ key: string | null }>("/push/key");
      if (!key) throw new Error("Notifications indisponibles pour le moment.");
      if ((await Notification.requestPermission()) !== "granted") throw new Error("Autorisez les notifications pour Veanio dans les réglages du téléphone.");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) as BufferSource });
      await api("/push/subscribe", { method: "POST", body: sub.toJSON() });
      setOn(true); toast("Notifications activées sur cet appareil");
    } catch (e) { toast(errorMessage(e), "error"); }
    setBusy(false);
  };
  const disable = async () => {
    setBusy(true);
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (sub) { await api("/push/unsubscribe", { method: "POST", body: { endpoint: sub.endpoint } }).catch(() => {}); await sub.unsubscribe(); }
      setOn(false);
    } catch (e) { toast(errorMessage(e), "error"); }
    setBusy(false);
  };
  return (
    <Card>
      <CardHeader title="Notifications sur ce téléphone" description="Recevez « Nouveau rendez-vous » dès qu'un client réserve, même application fermée." />
      {!supported ? <Alert kind="info">Ce navigateur ne gère pas les notifications. Sur Android, utilisez l&apos;application Veanio ou Chrome ; sur iPhone, ajoutez Veanio à l&apos;écran d&apos;accueil.</Alert>
        : on ? <Button variant="secondary" loading={busy} onClick={disable} icon={<BellOff aria-hidden className="h-4 w-4" />}>Désactiver sur cet appareil</Button>
        : <Button loading={busy} onClick={enable} icon={<Bell aria-hidden className="h-4 w-4" />}>Activer les notifications</Button>}
    </Card>
  );
}
