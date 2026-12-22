"use client";
import { useEffect, useState } from "react";
import { RatingBadge, Stars } from "@/components/Stars";
import { api } from "@/lib/api";

type Review = { id: string; author: string; rating: number; comment: string | null; service: string | null; visit_at: string;
  submitted_at: string; reply: string | null };
type Data = { summary: { average: number; count: number } | null; reviews: Review[] };

const day = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

export function PublicReviews({ slug, tenantName, title = "Avis clients" }: { slug: string; tenantName: string; title?: string }) {
  const [d, setD] = useState<Data | null>(null);
  useEffect(() => { api<Data>(`/public/${slug}/reviews`).then(setD).catch(() => setD(null)); }, [slug]);
  if (!d?.summary) return null;
  return (
    <section className="rounded-frame border border-line bg-surface p-5 shadow-float md:p-8" aria-labelledby="avis">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="avis" className="text-lg font-semibold">{title}</h2>
        <RatingBadge rating={d.summary} className="text-sm" />
      </div>
      <ul className="mt-4 divide-y divide-line">
        {d.reviews.map((r) => (
          <li key={r.id} className="py-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Stars value={r.rating} />
              <span className="font-medium">{r.author}</span>
              <span className="text-ink-subtle">· {r.service ? `${r.service}, ` : ""}rendez-vous du {day(r.visit_at)}</span>
            </div>
            {r.comment && <p className="mt-1.5 whitespace-pre-line text-ink">{r.comment}</p>}
            {r.reply && <p className="mt-2 rounded-card bg-sunken px-3 py-2 text-ink-muted"><span className="font-medium text-ink">Réponse de {tenantName} :</span> {r.reply}</p>}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-subtle">
        Avis vérifiés : seuls les clients ayant eu un rendez-vous réservé via Veanio peuvent noter, une fois par rendez-vous, sur invitation par e-mail.
        Avis publiés sans contrepartie, du plus récent au plus ancien ; l&apos;entreprise peut y répondre mais ne peut ni les modifier ni les supprimer.
        Un avis n&apos;est retiré que s&apos;il enfreint nos <a className="underline" href="/legal/cgu">règles</a> (propos injurieux, hors sujet, faux).
      </p>
    </section>
  );
}
