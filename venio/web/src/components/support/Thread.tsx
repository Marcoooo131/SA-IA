"use client";
// Échange entre une entreprise et Veanio : le même fil des deux côtés.
import { Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, Textarea, cx } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";

export const TOPICS: Record<string, string> = { question: "Question", bug: "Problème technique", billing: "Abonnement et facture", idea: "Idée d'amélioration", other: "Autre demande" };
export type Ticket = { id: string; topic: string; subject: string; status: "open" | "answered" | "closed"; unread_by_client?: boolean; created_at: string; updated_at: string };
export type ThreadData = Ticket & { messages: { id: string; author: "client" | "veanio"; body: string; created_at: string; name: string | null }[] };

/** Même état, dit du point de vue de celui qui lit. */
export function TicketBadge({ t, team }: { t: Ticket; team?: boolean }) {
  if (t.status === "closed") return <Badge>Terminée</Badge>;
  if (t.status === "answered") return <Badge tone={!team && t.unread_by_client ? "accent" : "good"}>{!team && t.unread_by_client ? "Nouvelle réponse" : "Répondue"}</Badge>;
  return <Badge tone={team ? "warning" : "info"}>{team ? "À répondre" : "Envoyée"}</Badge>;
}

export function Thread({ data, path, team, onSent }: { data: ThreadData; path: string; team?: boolean; onSent: () => Promise<unknown> | void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [data.messages.length]);
  const mine = team ? "veanio" : "client";
  const send = async () => {
    setBusy(true); setError("");
    try { await api(`${path}/messages`, { method: "POST", body: { body: text } }); setText(""); await onSent(); } catch (e) { setError(errorMessage(e)); }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <ol className="space-y-3">{data.messages.map((m) => (
        <li key={m.id} className={cx("flex flex-col", m.author === mine ? "items-end" : "items-start")}>
          <div className={cx("max-w-[85%] whitespace-pre-line break-words rounded-card px-4 py-2.5 text-sm", m.author === mine ? "bg-ink text-white" : "border border-line bg-surface")}>{m.body}</div>
          <p className="mt-1 text-xs text-ink-muted">{m.author === "veanio" ? (team ? m.name ?? "Veanio" : "Veanio") : team ? m.name ?? "Client" : "Vous"}, {fmtDateTime(m.created_at)}</p>
        </li>))}</ol>
      <div ref={end} />
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
        {error && <Alert>{error}</Alert>}
        <Textarea aria-label="Votre message" required rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder={team ? "Votre réponse" : data.status === "closed" ? "Écrire rouvre la demande" : "Ajouter une précision"} />
        <Button type="submit" loading={busy} disabled={!text.trim()} icon={<Send className="h-4 w-4" />}>{team ? "Répondre" : "Envoyer"}</Button>
      </form>
    </div>
  );
}
