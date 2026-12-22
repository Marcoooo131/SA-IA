"use client";
import { Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { buttonClass, cx } from "@/components/ui";
import type { PublicPlans } from "@/lib/server";
import { PRICE, VAT_REGISTERED, htCents } from "@/lib/pricing";

const euros = (cents: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

/** Uniquement ce que le produit fait réellement aujourd'hui (vérifié dans le code). */
function included(e: Record<string, unknown>): string[] {
  const sms = Number(e["limit.sms_credits_per_month"] ?? 0);
  const lines = Number(e["limit.phone_lines"] ?? 1);
  return [
    "Page de réservation à votre nom, avec un parcours de questions adapté à votre métier",
    "Créneaux réellement libres, calculés sur vos horaires, vos absences et vos trajets",
    "Confirmation, rappel la veille et lien pour reporter ou annuler, par email ou SMS",
    "Dossier complet pour chaque demande : réponses, photos, adresse, historique",
    `Récupération des appels manqués : ${lines} ligne suivie et ${sms} SMS inclus par mois`,
    "Rendez-vous illimités, un accès pour chaque salarié",
    "Carte de fidélité dans Google Wallet et relances des clients qui ne reviennent pas",
    "Avis vérifiés, acomptes en ligne et fiche dans l'annuaire Veanio",
    "Application Android avec une notification à chaque rendez-vous",
  ];
}

export function PricingTable({ data }: { data: PublicPlans }) {
  const [interval, setInterval_] = useState<"month" | "year">("month");
  const p = data.plans[0];
  if (!p) return null;
  const monthly = interval === "month" ? p.monthly_cents : Math.round(p.yearly_cents / 12);
  return (
    <>
      <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div>
          <div role="radiogroup" aria-label="Période de facturation" className="grid max-w-sm grid-cols-2 rounded-control bg-sunken p-1">
            {([["month", "Au mois"], ["year", "À l'année, −15 %"]] as const).map(([v, l]) => (
              <button key={v} type="button" role="radio" aria-checked={interval === v} onClick={() => setInterval_(v)}
                className={cx("h-11 rounded-[6px] px-3 text-[15px] font-medium transition-colors", interval === v ? "bg-surface text-ink ring-1 ring-line-strong" : "text-ink-muted hover:text-ink")}>{l}</button>
            ))}
          </div>
          <p className="mt-8 font-display text-ink" aria-live="polite">
            <span className="tabular text-[4.5rem] font-bold leading-[0.9] tracking-[-0.05em] md:text-[5.5rem]">{euros(monthly)}</span>
            <span className="mt-3 block font-sans text-lg tracking-normal">par mois et par entreprise</span>
          </p>
          <p className="mt-2 text-ink-muted">{interval === "year" ? `${euros(p.yearly_cents)} payés une fois par an, engagement de 12 mois.` : "Sans engagement, vous arrêtez quand vous voulez."}</p>
          {VAT_REGISTERED && <p className="mt-1 text-ink-muted">Soit {euros(htCents(monthly))} HT par mois.</p>}
          <p className="mt-1 text-sm text-ink-muted">{PRICE.note}</p>
          <Link href={`/inscription?periode=${interval}`} className={cx(buttonClass("primary", "lg"), "mt-7 w-full max-w-sm")}>Commencer les {data.trial_days} jours gratuits</Link>
          <p className="mt-3 text-[15px] text-ink-muted">Aucune carte bancaire demandée pour l&apos;essai.</p>
        </div>
        <div>
          <h2 className="t-h3">Tout est compris</h2>
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {included(p.entitlements).map((t) => <li key={t} className="flex gap-3 py-3.5 text-ink"><Check aria-hidden className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={2.25} />{t}</li>)}
          </ul>
        </div>
      </div>
      <div className="mt-14 grid gap-x-16 gap-y-6 rounded-frame bg-paper p-6 md:mt-20 md:p-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div>
          <h2 className="t-h3">Besoin de plus de SMS ?</h2>
          <p className="mt-2 text-ink-muted">Des packs prépayés, sans date d&apos;expiration. Sans crédit, vos appels restent enregistrés mais aucun SMS ne part : jamais de facture surprise.</p>
        </div>
        <div>
          <ul className="divide-y divide-line-strong border-y border-line-strong">{data.packs.map((k) => <li key={k.code} className="tabular flex items-baseline justify-between gap-4 py-3.5 text-ink"><span className="text-lg font-medium">{k.credits} SMS</span><span><span className="text-lg font-semibold">{euros(k.cents)}</span>{VAT_REGISTERED && <span className="text-sm text-ink-muted"> TTC ({euros(htCents(k.cents))} HT)</span>}</span></li>)}</ul>
          <p className="mt-3 text-sm text-ink-muted">1 crédit = 1 SMS de 160 caractères. Nos modèles de message tiennent en un seul SMS.</p>
        </div>
      </div>
    </>
  );
}
