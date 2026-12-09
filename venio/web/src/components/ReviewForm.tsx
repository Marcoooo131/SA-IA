"use client";
import { Star } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, Button, Field, Logo, Spinner, Textarea } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

type Form = { tenant_name: string; service: string | null; visit_at: string; author: string; done: boolean; rating: number | null; comment: string | null };
const LABELS = ["", "Très décevant", "Décevant", "Correct", "Bien", "Excellent"];

export function ReviewForm({ slug, token }: { slug: string; token: string }) {
  const [f, setF] = useState<Form | null>(null);
  const [error, setError] = useState("");
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    api<Form>(`/public/${slug}/reviews/token/${token}`).then(setF).catch((e) => setError(errorMessage(e)));
  }, [slug, token]);
  const submit = async () => {
    setBusy(true); setError("");
    try { await api(`/public/${slug}/reviews/token/${token}`, { method: "POST", body: { rating, comment: comment || null } }); setSent(true); }
    catch (e) { setError(errorMessage(e)); }
    setBusy(false);
  };
  const shown = hover || rating;
  return (
    <main className="mx-auto max-w-lg px-5 py-10">
      <Logo className="mb-8" />
      {error && <Alert>{error}</Alert>}
      {!f && !error && <Spinner />}
      {f && (sent || f.done ? (
        <div className="space-y-3 rounded-frame border border-line bg-surface p-6 shadow-float">
          <h1 className="text-xl font-semibold">Merci {f.author} !</h1>
          <p className="text-ink-muted">Votre avis sur {f.tenant_name} est publié. Il aide les autres clients à choisir.</p>
          <a className="text-sm font-medium underline" href={`/r/${slug}`}>Voir la page de {f.tenant_name}</a>
        </div>
      ) : (
        <div className="space-y-5 rounded-frame border border-line bg-surface p-6 shadow-float">
          <div>
            <h1 className="text-xl font-semibold">Votre avis sur {f.tenant_name}</h1>
            <p className="mt-1 text-sm text-ink-muted">
              {f.service ? `« ${f.service} », ` : ""}rendez-vous du {new Date(f.visit_at).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}
            </p>
          </div>
          <div>
            <div className="flex gap-1" role="radiogroup" aria-label="Note sur 5" onMouseLeave={() => setHover(0)}>
              {[1, 2, 3, 4, 5].map((i) => (
                <button key={i} type="button" role="radio" aria-checked={rating === i} aria-label={`${i} sur 5 : ${LABELS[i]}`}
                  onClick={() => setRating(i)} onMouseEnter={() => setHover(i)} className="rounded p-1 focus-visible:outline focus-visible:outline-2">
                  <Star className={`h-9 w-9 ${shown >= i ? "fill-amber-400 text-amber-400" : "text-line-strong"}`} />
                </button>
              ))}
            </div>
            <p className="mt-1 h-5 text-sm font-medium text-ink-muted">{LABELS[shown]}</p>
          </div>
          <Field label="Votre commentaire" optional hint="Il sera publié avec votre prénom et l'initiale de votre nom.">
            <Textarea rows={4} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)}
              placeholder="Accueil, ponctualité, qualité du travail…" />
          </Field>
          <Button onClick={submit} disabled={!rating} loading={busy} variant="primary" className="w-full">Publier mon avis</Button>
          <p className="text-xs text-ink-subtle">Un seul avis par rendez-vous. Restez courtois et factuel : les avis injurieux ou sans rapport avec la prestation peuvent être retirés.</p>
        </div>
      ))}
    </main>
  );
}
