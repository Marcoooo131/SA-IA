"use client";
// Muse, l'assistant de Meta : il publie sur l'Instagram de l'entreprise ce qu'elle a validé dans Veanio. Reliaison en deux copier-coller.
import { Check, Copy, ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { useLoad } from "@/components/pilot/common";
import { Alert, Badge, Button, ButtonLink, Card, ConfirmDialog, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { MUSE_ASK, type Muse, type MuseKey, museMessage } from "@/lib/insta";

const SITE = "https://muse.ai/";

export function MuseCard({ auto }: { auto: boolean }) {
  const toast = useToast(), { data: m, load, setData } = useLoad<Muse>("/instagram/muse");
  const [key, setKey] = useState<MuseKey | null>(null), [ask, setAsk] = useState(false), [busy, setBusy] = useState("");
  if (!m || (auto && !m.linked)) return null;   // Veanio publie déjà tout seul
  const start = async () => { setBusy("on"); try { setKey(await api<MuseKey>("/instagram/muse", { method: "POST" })); await load(); } catch (e) { toast(errorMessage(e), "error"); } setBusy(""); };
  const stop = async () => { setBusy("off"); try { await api("/instagram/muse", { method: "DELETE" }); toast("Muse n'a plus accès à Veanio"); setAsk(false); await load(); } catch (e) { toast(errorMessage(e), "error"); } setBusy(""); };
  const copy = () => navigator.clipboard.writeText(MUSE_ASK).then(() => toast("Phrase copiée")).catch(() => toast("Copie impossible", "error"));
  return (<>
    <Card className="space-y-3">
      {!m.linked ? (
        <div className="flex flex-wrap items-center justify-between gap-4"><div className="min-w-0 flex-1 basis-56"><h2 className="font-semibold">Laissez Muse publier pour vous</h2>
          <p className="mt-1 text-sm text-ink-muted">Muse, l&apos;assistant gratuit de Meta, met sur votre Instagram ce que vous avez validé ici. Sans lui, vous recevez un rappel à l&apos;heure choisie et vous partagez en deux touches.</p></div>
          <Button loading={busy === "on"} onClick={start}>Relier Muse</Button></div>
      ) : !m.last_at ? (
        <div className="flex flex-wrap items-center justify-between gap-4"><div className="min-w-0 flex-1 basis-56"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">Muse</h2><Badge tone="warning">À terminer</Badge></div>
          <p className="mt-1 text-sm text-ink-muted">Muse ne s&apos;est pas encore connecté à Veanio.</p></div>
          <Button loading={busy === "on"} onClick={start}>Recommencer</Button></div>
      ) : (
        <><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">Muse</h2><Badge tone="good">Relié</Badge></div>
          <p className="text-sm">Quand une publication est prête, dites-lui «&nbsp;{MUSE_ASK}&nbsp;».</p>
          <div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={copy}>Copier la phrase</Button><ButtonLink size="sm" variant="secondary" href={SITE} target="_blank" rel="noreferrer">Ouvrir Muse<ExternalLink aria-hidden className="h-3.5 w-3.5" /></ButtonLink></div></>
      )}
      {m.linked && <p className="text-sm text-ink-muted">{m.last_at && `Dernier passage le ${fmtDateTime(m.last_at)}. `}<button type="button" className="underline underline-offset-2" onClick={() => setAsk(true)}>Retirer l&apos;accès</button></p>}
    </Card>
    {key && <MuseSheet link={key} done={!!m.last_at} onSeen={setData} onClose={() => { setKey(null); load(); }} />}
    <ConfirmDialog open={ask} busy={busy === "off"} title="Retirer l'accès de Muse ?" confirmLabel="Retirer" onCancel={() => setAsk(false)} onConfirm={stop}>La clé cesse aussitôt de marcher. Vos publications restent ici, et vous pourrez les partager vous-même.</ConfirmDialog>
  </>);
}

function MuseSheet({ link, done, onSeen, onClose }: { link: MuseKey; done: boolean; onSeen: (m: Muse) => void; onClose: () => void }) {
  const toast = useToast(), [copied, setCopied] = useState(""), message = museMessage(link.url);
  // La personne passe par Muse puis revient : l'état se met à jour tout seul.
  useEffect(() => {
    if (done) return;
    const t = setInterval(() => { api<Muse>("/instagram/muse").then((m) => { if (m.last_at) onSeen(m); }).catch(() => undefined); }, 4000);
    return () => clearInterval(t);
  }, [done, onSeen]);
  const copy = (what: string, text: string) => navigator.clipboard.writeText(text).then(() => { setCopied(what); toast(what === "cle" ? "Clé copiée" : "Message copié"); }).catch(() => toast("Copie impossible", "error"));
  const icon = (what: string) => (copied === what ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />);
  return (
    <Sheet title="Relier Muse" subtitle="Deux copier-coller, une seule fois" onClose={onClose} footer={<Button size="lg" className="w-full" variant={done ? "primary" : "secondary"} onClick={onClose}>{done ? "Terminé" : "Fermer"}</Button>}>
      {done ? (
        <div className="space-y-4"><Alert kind="success">Muse est relié à Veanio.</Alert>
          <p className="text-sm">Quand une publication est prête, dites-lui «&nbsp;{MUSE_ASK}&nbsp;». Il vous demande votre accord, la met en ligne, puis l&apos;indique ici.</p>
          <p className="text-sm">Vous pouvez aussi lui demander de le faire chaque jour à la même heure.</p></div>
      ) : (
        <ol className="space-y-7">
          <li className="space-y-3"><h3 className="font-semibold">1. Envoyez ce message à Muse</h3>
            <p className="whitespace-pre-line break-words rounded-control bg-sunken px-3 py-2 text-sm">{message}</p>
            <div className="grid grid-cols-2 gap-2"><Button icon={icon("message")} onClick={() => copy("message", message)}>Copier</Button><ButtonLink variant="secondary" href={SITE} target="_blank" rel="noreferrer">Ouvrir Muse<ExternalLink aria-hidden className="h-4 w-4" /></ButtonLink></div>
            <p className="text-sm text-ink-muted">Connectez-vous à Muse avec le compte Meta de votre Instagram. Il est réservé aux adultes.</p></li>
          <li className="space-y-3"><h3 className="font-semibold">2. Donnez-lui votre clé</h3>
            <p className="text-sm">Muse ouvre une fenêtre sécurisée. Collez la clé dans cette fenêtre, jamais dans la conversation.</p>
            <Button className="w-full" variant="secondary" icon={icon("cle")} onClick={() => copy("cle", link.key)}>Copier la clé</Button>
            <p className="text-sm text-ink-muted">Elle n&apos;est donnée qu&apos;une fois. Elle ouvre seulement vos publications validées, ni vos clients ni votre agenda.</p></li>
          <li className="space-y-2"><h3 className="font-semibold">3. Revenez ici</h3><p role="status" className="text-sm text-ink-muted">En attente de Muse. Cette page change toute seule dès qu&apos;il est connecté.</p></li>
        </ol>)}
    </Sheet>
  );
}
