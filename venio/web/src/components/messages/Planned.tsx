"use client";
// Ce qu'un client va recevoir, et ce qu'il a déjà reçu : le texte exact, l'heure, et un interrupteur par message.
import { Mail, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, Badge, Card, Modal, Spinner, Switch, Toggle, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";

export type Planned = { id: string; label: string; channel: string; at: string; status: string; switch: boolean };
type Full = { subject: string | null; text: string; to: string; status: string; kept: boolean };
const PAST: Record<string, string> = { sent: "Envoyé", logged: "Préparé, pas envoyé", failed: "Pas parti", skipped: "Pas envoyé", sending: "Envoi en cours" };

/** Le texte d'un message, tel que le client le lit. */
export function MessageText({ id, title, onClose }: { id: string | null; title?: string; onClose: () => void }) {
  const [m, setM] = useState<Full | null>(null), [error, setError] = useState("");
  useEffect(() => { if (!id) return; setM(null); setError(""); api<Full>(`/notifications/${id}`).then(setM).catch((e) => setError(errorMessage(e))); }, [id]);
  return (
    <Modal open={!!id} onClose={onClose} title={title ?? "Message"}>
      {error ? <Alert>{error}</Alert> : !m ? <Spinner label="Ouverture du message…" /> : <div className="space-y-3">
        <p className="break-all text-ink-muted">À {m.to}</p>
        {m.subject && <p className="font-semibold">{m.subject}</p>}
        <p className="max-h-[50dvh] overflow-y-auto whitespace-pre-line break-words rounded-card bg-sunken px-4 py-3">{m.text}</p>
        {!m.kept && m.status !== "scheduled" && <p className="text-xs text-ink-muted">Texte réécrit d&apos;après vos modèles et sa fiche d&apos;aujourd&apos;hui.</p>}
      </div>}
    </Modal>
  );
}

export function PlannedMessages({ list, name, tz, onChanged }: { list: Planned[]; name: string; tz: string; onChanged: () => void }) {
  const toast = useToast(), [open, setOpen] = useState<Planned | null>(null), [busy, setBusy] = useState("");
  const flip = async (m: Planned, on: boolean) => {
    setBusy(m.id);
    try { await api(`/notifications/${m.id}/${on ? "resume" : "stop"}`, { method: "POST" }); toast(on ? "Ce message partira" : "Ce message ne partira pas"); onChanged(); } catch (e) { toast(errorMessage(e), "error"); }
    setBusy("");
  };
  if (!list.length) return null;
  return (
    <section className="space-y-1">
      <h3 className="text-sm font-semibold">{list.some((m) => m.switch) ? `Ce que ${name} va recevoir` : `Ce que ${name} a reçu`}</h3>
      <ul className="divide-y divide-line">{list.map((m) => { const Icon = m.channel === "email" ? Mail : Smartphone, on = m.status === "scheduled"; return (
        <li key={m.id} className="flex items-center gap-3 py-1.5"><Icon aria-hidden className="h-4 w-4 shrink-0 text-ink-muted" />
          <button type="button" onClick={() => setOpen(m)} className="min-h-11 min-w-0 flex-1 text-left text-sm"><span className="block font-medium underline decoration-line-strong underline-offset-4">{m.label}</span>
            <span className="block text-ink-muted first-letter:uppercase">{m.switch && !on ? "Coupé" : on ? fmtDateTime(m.at, tz) : `${PAST[m.status] ?? "Envoyé"}, ${fmtDateTime(m.at, tz)}`}</span></button>
          {m.switch && <Toggle checked={on} disabled={busy === m.id} label={`${m.label} : ${on ? "couper" : "envoyer"}`} onChange={(v) => flip(m, v)} />}</li>); })}</ul>
      <MessageText id={open?.id ?? null} title={open?.label} onClose={() => setOpen(null)} />
    </section>
  );
}

type Auto = { reminder: boolean; review: boolean; sms: boolean; can_set: boolean };
/** Les deux envois automatiques que l'on peut couper pour tous. */
export function AutoMessages({ only }: { only?: "review" }) {
  const toast = useToast(), [a, setA] = useState<Auto | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { api<Auto>("/outbox/settings").then(setA).catch(() => {}); }, []);
  if (!a) return null;
  const set = async (k: "reminder" | "review", v: boolean) => {
    setBusy(true);
    try { const r = await api<{ stopped: number }>("/outbox/settings", { method: "PUT", body: { [k]: v } }); setA({ ...a, [k]: v }); toast(v ? "Remis pour vos prochains rendez-vous" : r.stopped ? (r.stopped > 1 ? `Coupé. ${r.stopped} messages prévus ne partiront pas.` : "Coupé. Un message prévu ne partira pas.") : "Coupé"); }
    catch (e) { toast(errorMessage(e), "error"); }
    setBusy(false);
  };
  return (
    <Card className="space-y-4">
      {!only && <div><h2 className="font-semibold">Ce qui part tout seul</h2><p className="mt-1 text-sm text-ink-muted">La confirmation part toujours : votre client sait que c&apos;est noté.</p></div>}
      {!only && <Switch checked={a.reminder} disabled={busy || !a.can_set} onChange={(v) => set("reminder", v)} label="Rappel la veille" description={a.sms ? "Par e-mail et par SMS." : "Par e-mail."} />}
      <Switch checked={a.review} disabled={busy || !a.can_set} onChange={(v) => set("review", v)} label="Demande d'avis" description="Par e-mail, 2 heures après le rendez-vous." />
      {!a.can_set && <p className="text-sm text-ink-muted">Seul un responsable peut changer ces envois.</p>}
      {!only && <p className="text-sm text-ink-muted">Pour une seule personne : ouvrez sa fiche ou son rendez-vous.</p>}
    </Card>
  );
}
