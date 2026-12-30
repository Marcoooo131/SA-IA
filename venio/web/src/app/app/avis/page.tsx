"use client";
import { Flag, MessageSquareReply } from "lucide-react";
import { useEffect, useState } from "react";
import { RatingBadge, Stars } from "@/components/Stars";
import { Alert, Badge, Button, Card, Textarea, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useVeanio } from "@/lib/veanio";
import { PageSkeleton } from "@/components/motion";
import { AutoMessages } from "@/components/messages/Planned";
import { DEMO } from "@/lib/routes";

type R = { id: string; author: string; rating: number; comment: string | null; service: string | null; visit_at: string; submitted_at: string;
  reply: string | null; status: string; reported: boolean };
type Data = { summary: { average: number; count: number } | null; reviews: R[] };

export default function ReviewsPage() {
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState("");
  const load = () => api<Data>("/reviews").then(setD).catch((e) => setError(errorMessage(e)));
  useEffect(() => { load(); }, []);
  useVeanio(load);
  const save = async (id: string) => {
    try { await api(`/reviews/${id}/reply`, { method: "PUT", body: { reply: text } }); toast("Réponse publiée"); setOpen(null); await load(); }
    catch (e) { toast(errorMessage(e), "error"); }
  };
  const report = async (id: string) => {
    const reason = window.prompt("Pourquoi signaler cet avis ? (propos injurieux, faux client, hors sujet…)");
    if (!reason || reason.trim().length < 5) return;
    try { await api(`/reviews/${id}/report`, { method: "POST", body: { reason } }); toast("Avis signalé à l'équipe Veanio"); await load(); }
    catch (e) { toast(errorMessage(e), "error"); }
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Avis clients</h1>
        {d?.summary && <RatingBadge rating={d.summary} />}
      </div>
      <p className="text-sm text-ink-muted">Après chaque rendez-vous honoré, votre client reçoit un e-mail pour vous noter. Les avis s&apos;affichent sur votre page de réservation et dans l&apos;annuaire. Vous pouvez répondre publiquement ; un avis abusif se signale à l&apos;équipe Veanio.</p>
      {!DEMO && <AutoMessages only="review" />}
      {error && <Alert>{error}</Alert>}
      {!d ? <PageSkeleton rows={3} /> : d.reviews.length === 0 ? <Card><p className="text-sm text-ink-muted">Pas encore d&apos;avis : les premières demandes partent 2 heures après vos prochains rendez-vous.</p></Card> : (
        <div className="space-y-3">
          {d.reviews.map((r) => (
            <Card key={r.id}>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Stars value={r.rating} />
                <span className="font-medium">{r.author}</span>
                <span className="text-ink-subtle">· {r.service} · {new Date(r.submitted_at).toLocaleDateString("fr-FR")}</span>
                {r.status === "hidden" && <Badge tone="bad">Retiré par Veanio</Badge>}
                {r.reported && <Badge tone="neutral">Signalé</Badge>}
              </div>
              {r.comment && <p className="mt-2 whitespace-pre-line text-sm">{r.comment}</p>}
              {r.reply && open !== r.id && <p className="mt-2 rounded-card bg-sunken px-3 py-2 text-sm text-ink-muted"><span className="font-medium text-ink">Votre réponse :</span> {r.reply}</p>}
              {open === r.id ? (
                <div className="mt-3 space-y-2">
                  <Textarea rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Merci pour votre retour…" />
                  <div className="flex gap-2"><Button size="sm" onClick={() => save(r.id)}>Publier</Button><Button size="sm" variant="ghost" onClick={() => setOpen(null)}>Annuler</Button></div>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" icon={<MessageSquareReply aria-hidden className="h-4 w-4" />} onClick={() => { setOpen(r.id); setText(r.reply ?? ""); }}>{r.reply ? "Modifier ma réponse" : "Répondre"}</Button>
                  {!r.reported && r.status === "published" && <Button size="sm" variant="ghost" icon={<Flag aria-hidden className="h-4 w-4" />} onClick={() => report(r.id)}>Signaler</Button>}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
