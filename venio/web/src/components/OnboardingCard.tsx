"use client";
import { ArrowRight, CheckCircle2, ChevronDown, ChevronRight, Circle, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, IconButton, buttonClass } from "@/components/ui";
import { api } from "@/lib/api";
import { DEMO } from "@/lib/routes";

type Step = { key: string; label: string; done: boolean; href: string; optional?: boolean };
type Onboarding = { steps: Step[]; done: number; total: number; dismissed: boolean; flow?: string | null };

/** Assistant de configuration : la prochaine chose à faire, et le reste sur demande. Étapes calculées à partir de l'état réel de l'espace. */
export function OnboardingCard() {
  const [o, setO] = useState<Onboarding | null>(null);
  useEffect(() => { if (!DEMO) api<Onboarding>("/onboarding").then(setO).catch(() => {}); }, []);
  if (!o || o.dismissed || o.done === o.total) return null;
  const update = async (body: object) => setO(await api<Onboarding>("/onboarding", { method: "POST", body }));
  const pct = Math.round((100 * o.done) / o.total);
  const next = o.steps.find((s) => !s.done)!, resume = o.flow === "en_cours";
  return (
    <Card>
      <div className="flex items-center gap-4">
        <span className="relative grid h-16 w-16 shrink-0 place-items-center" role="progressbar" aria-label="Configuration de l'espace" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <svg viewBox="0 0 64 64" aria-hidden className="absolute inset-0 -rotate-90" fill="none" strokeWidth="5" strokeLinecap="round"><circle cx="32" cy="32" r="28" stroke="var(--color-sunken)" /><circle cx="32" cy="32" r="28" stroke="var(--color-signal)" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - pct / 100} style={{ transition: "stroke-dashoffset 900ms var(--ease-out-soft)" }} /></svg>
          <span className="tabular text-sm font-semibold">{o.done}/{o.total}</span></span>
        <div className="min-w-0 flex-1"><p className="text-sm text-ink-muted">{resume ? "Votre installation vous attend" : "Prochaine étape"}</p><h2 className="mt-0.5 font-semibold leading-snug">{resume ? "Reprenez là où vous en étiez" : next.label}</h2></div>
        <IconButton label="Masquer l'assistant" className="self-start" onClick={() => update({ dismiss: true })}><X className="h-4 w-4" /></IconButton>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1">
        <Link href={resume ? "/app/demarrage" : next.href} className={buttonClass("primary", "md", "gap-2 max-sm:w-full")}>{resume ? "Reprendre" : "Le faire maintenant"}<ArrowRight aria-hidden className="h-4 w-4" /></Link>
        {!resume && next.optional && <button type="button" className="press min-h-11 text-sm text-ink-muted underline underline-offset-2" onClick={() => update({ skip: next.key })}>Plus tard</button>}
      </div>
      <details className="group mt-3">
        <summary className="press flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm text-ink-muted hover:text-ink [&::-webkit-details-marker]:hidden">Voir toutes les étapes<ChevronDown aria-hidden className="h-4 w-4 transition-transform group-open:rotate-180" /></summary>
        <ol className="divide-y divide-line">
          {o.steps.map((s) => (
            <li key={s.key} className="flex items-center gap-3 py-2.5">
              {s.done ? <CheckCircle2 aria-hidden className="h-5 w-5 shrink-0 text-success" /> : <Circle aria-hidden className="h-5 w-5 shrink-0 text-line-strong" />}
              <span className={s.done ? "flex-1 text-ink-muted line-through decoration-ink-subtle/50" : "flex-1 font-medium"}>
                {s.label}<span className="sr-only">{s.done ? " : fait" : " : à faire"}</span>
              </span>
              {!s.done && s.optional && <button type="button" className="press min-h-11 px-1 text-sm text-ink-muted underline" onClick={() => update({ skip: s.key })}>Plus tard</button>}
              {!s.done && <Link href={s.href} aria-label={`${s.label} : faire`} className="press inline-flex min-h-11 items-center gap-0.5 pl-2 text-sm font-medium text-signal-strong">Faire<ChevronRight aria-hidden className="h-4 w-4" /></Link>}
            </li>
          ))}
        </ol>
      </details>
    </Card>
  );
}
