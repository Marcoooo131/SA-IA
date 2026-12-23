"use client";
// Paramètres › Planity : utiliser Veanio en complément de Planity (fidélité, SMS, avis) et importer les
// rendez-vous Planity à partir des emails de réservation transférés automatiquement.
import { Check, Copy } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Switch, useToast, type BadgeTone } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { PageSkeleton } from "@/components/motion";

type Recent = { id: string; received_at: string; sender: string | null; subject: string | null; outcome: string; detail: string | null };
type Cfg = {
  enabled: boolean; provider: string; booking_url: string | null; inbound_address: string | null; inbound_ready: boolean;
  counts: { upcoming: number; total: number }; recent: Recent[];
};

const OUTCOME: Record<string, [string, BadgeTone]> = {
  imported: ["Importé", "good"], cancelled: ["Annulé", "neutral"], gmail_confirmation: ["Confirmation Gmail", "accent"],
  ignored: ["Ignoré", "neutral"], unreadable: ["Illisible", "warning"],
};

export function ComplementSettings() {
  const toast = useToast();
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => api<Cfg>("/complement").then((c) => { setCfg(c); setUrl(c.booking_url ?? ""); })
    .catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);

  const save = async (enabled: boolean) => {
    setBusy(true); setError("");
    try {
      const c = await api<Cfg>("/complement", { method: "PUT", body: { enabled, provider: "Planity", booking_url: url.trim() || null } });
      setCfg(c); setUrl(c.booking_url ?? "");
      toast(enabled ? "Mode complément activé" : "Mode complément désactivé");
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  if (!cfg) return error ? <Alert>{error}</Alert> : <PageSkeleton />;
  const confirmation = cfg.recent.find((r) => r.outcome === "gmail_confirmation");

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className="space-y-4">
        <CardHeader title="Vous utilisez Planity ?"
          description="Gardez Planity pour vos réservations : Veanio s'occupe de la fidélité, des SMS (appels manqués, relances) et des avis." />
        <Switch checked={cfg.enabled} disabled={busy} onChange={(v) => save(v)} label="Utiliser Veanio en complément de Planity" />
        <Field label="Votre lien de réservation Planity" hint="Votre page Veanio affichera un bouton « Prendre rendez-vous » vers ce lien.">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.planity.com/votre-salon" inputMode="url" />
        </Field>
        <Button variant="secondary" disabled={busy} onClick={() => save(cfg.enabled)}>Enregistrer le lien</Button>
        {cfg.enabled && (
          <ul className="list-disc space-y-1 pl-5 text-sm text-ink-muted">
            <li>Votre page Veanio ne prend plus de réservation : elle renvoie vers Planity.</li>
            <li>Le SMS envoyé après un appel manqué mène à votre page, donc à Planity.</li>
            <li>Fidélité, relances SMS, avis et appels manqués fonctionnent comme d&apos;habitude.</li>
          </ul>
        )}
        {error && <Alert>{error}</Alert>}
      </Card>

      {cfg.enabled && (
        <Card className="space-y-4">
          <CardHeader title="Importer vos rendez-vous Planity"
            description="Faites suivre automatiquement les emails de réservation de Planity : les rendez-vous s'ajoutent à votre agenda et vos clients à votre fichier Veanio." />
          {!cfg.inbound_ready || !cfg.inbound_address ? (
            <Alert kind="info">La réception des emails est en cours de mise en service. Votre adresse s&apos;affichera ici.</Alert>
          ) : (
            <>
              <div className="flex items-center gap-2 rounded-control border border-line bg-sunken px-3 py-2">
                <code className="min-w-0 flex-1 truncate text-sm">{cfg.inbound_address}</code>
                <Button variant="ghost" size="sm" onClick={async () => { await navigator.clipboard.writeText(cfg.inbound_address!); setCopied(true); }}>
                  {copied ? <><Check aria-hidden className="h-4 w-4" />Copiée</> : <><Copy aria-hidden className="h-4 w-4" />Copier</>}
                </Button>
              </div>
              <ol className="list-decimal space-y-1.5 pl-5 text-sm text-ink-muted">
                <li>Sur un ordinateur, ouvrez Gmail › Paramètres › <strong>Transfert et POP/IMAP</strong> › <strong>Ajouter une adresse de transfert</strong>, et collez l&apos;adresse ci-dessus.</li>
                <li>Gmail envoie un code de confirmation à cette adresse : il s&apos;affiche ci-dessous en quelques secondes (actualisez la page).</li>
                <li>Créez un filtre Gmail : <strong>De</strong> contient « planity », puis <strong>Transférer à</strong> cette adresse.</li>
              </ol>
              {confirmation?.detail && (
                <Alert kind="success" title="Code Gmail reçu">
                  <span className="break-all">{confirmation.detail.split(" — ").map((part, i) => part.startsWith("https://")
                    ? <a key={i} className="underline" href={part} target="_blank" rel="noreferrer"> Confirmer le transfert</a>
                    : <span key={i}>{part} </span>)}</span>
                </Alert>
              )}
              <p className="text-sm text-ink-muted">{cfg.counts.upcoming} rendez-vous Planity à venir · {cfg.counts.total} importés au total.</p>
            </>
          )}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Derniers emails reçus</h3>
              <Button variant="ghost" size="sm" onClick={load}>Actualiser</Button>
            </div>
            {cfg.recent.length === 0 ? <p className="text-sm text-ink-muted">Aucun email reçu pour l&apos;instant.</p> : (
              <ul className="divide-y divide-line text-sm">
                {cfg.recent.map((r) => {
                  const [label, tone] = OUTCOME[r.outcome] ?? [r.outcome, "neutral"];
                  return (
                    <li key={r.id} className="py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium">{r.subject || "(sans objet)"}</span>
                        <Badge tone={tone}>{label}</Badge>
                      </div>
                      <p className="truncate text-xs text-ink-muted">{fmtDateTime(r.received_at)}{r.outcome !== "gmail_confirmation" && r.detail ? ` · ${r.detail}` : ""}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
