"use client";
// Lien de refus présent dans chaque campagne : un seul geste, sans compte. Rien ne change à la simple ouverture de la page.
import { useEffect, useState } from "react";
import { Alert, Button, Card, Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

export function StopView({ slug, code }: { slug: string; code: string }) {
  const [d, setD] = useState<{ business: string; channel: "email" | "sms"; address: string; stopped: boolean } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const path = `/public/refus/${slug}/${encodeURIComponent(code)}`;
  useEffect(() => { api<typeof d>(path).then(setD).catch((e) => setError(errorMessage(e))); }, [path]);
  const save = async (stop: boolean) => { setBusy(true); setError(""); try { const r = await api<{ stopped: boolean }>(path, { method: "POST", body: { stop } }); setD((x) => x && { ...x, stopped: r.stopped }); } catch (e) { setError(errorMessage(e)); } setBusy(false); };
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center px-5 py-10">
      {error && <Alert className="mb-4">{error}</Alert>}
      {!d ? !error && <Spinner /> : (
        <Card className="space-y-4"><h1 className="text-xl font-semibold">{d.stopped ? "C'est noté" : `Ne plus recevoir les offres de ${d.business} ?`}</h1>
          <p className="text-ink-muted">{d.stopped ? `${d.business} ne vous enverra plus d'offres par ${d.channel === "sms" ? "SMS" : "e-mail"} (${d.address}).` : `Cela concerne les offres envoyées par ${d.channel === "sms" ? "SMS" : "e-mail"} à ${d.address}.`} Les messages liés à vos rendez-vous continuent.</p>
          {d.stopped ? <Button variant="ghost" loading={busy} onClick={() => save(false)}>Annuler, je veux bien les recevoir</Button> : <Button className="w-full" loading={busy} onClick={() => save(true)}>Ne plus recevoir d&apos;offres</Button>}</Card>)}
    </main>
  );
}
