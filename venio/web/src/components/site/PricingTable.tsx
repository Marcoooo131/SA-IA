"use client";
import { Cta } from "@/components/site/Cta";
import { Check } from "lucide-react";
import { useState } from "react";
import { useGlide } from "@/components/motion";
import { Badge, cx } from "@/components/ui";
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
    "Rendez-vous et parcours illimités, statistiques de conversion",
  ];
}

export function PricingTable({ data }: { data: PublicPlans }) {
  const [interval, setInterval_] = useState<"month" | "year">("month");
  const { box, style } = useGlide<HTMLDivElement>(interval);
  const p = data.plans[0];
  if (!p) return null;
  const monthly = interval === "month" ? p.monthly_cents : Math.round(p.yearly_cents / 12);
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,21fr)_minmax(0,13fr)]">
      <div className="flex flex-col rounded-frame border border-ink bg-surface p-7 shadow-float md:p-9">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold text-ink">{p.name}</h2>
          <div ref={box} role="radiogroup" aria-label="Période de facturation" className="relative inline-flex rounded-control border border-line bg-paper p-0.5 text-sm">
            <span aria-hidden className="glide absolute rounded-[5px] bg-ink" style={style} />
            {([["month", "Mensuel"], ["year", "Annuel · −15 %"]] as const).map(([v, l]) => (
              <button key={v} type="button" role="radio" aria-checked={interval === v} data-on={interval === v || undefined} onClick={() => setInterval_(v)}
                className={cx("relative rounded-[5px] px-3 py-1.5 font-medium transition-colors", interval === v ? "text-paper" : "text-ink-muted hover:text-ink")}>{l}</button>
            ))}
          </div>
        </div>
        <p className="mt-6"><span className="tabular text-6xl font-semibold tracking-tight text-ink">{euros(monthly)}</span><span className="text-ink-muted"> / mois</span></p>
        <p className="mt-1 text-sm text-ink-muted">
          {interval === "year" ? `${euros(p.yearly_cents)} facturés une fois par an, engagement de 12 mois` : "Sans engagement, résiliable à tout moment"} · par entreprise
        </p>
        {VAT_REGISTERED && <p className="mt-1 text-sm text-ink-muted">soit {euros(htCents(monthly))} HT par mois</p>}
        {interval === "month" && (
          <button type="button" onClick={() => setInterval_("year")} className="mt-2 text-left text-sm font-medium text-signal-strong underline underline-offset-2">
            Ou {euros(Math.round(p.yearly_cents / 12))} par mois avec l&apos;annuel ({euros(p.yearly_cents)} par an, −15 %)
          </button>
        )}
        <p className="mt-1 text-xs text-ink-subtle">{PRICE.note}</p>
        <ul className="mt-7 flex-1 space-y-3">
          {included(p.entitlements).map((t) => <li key={t} className="flex gap-2.5 text-ink"><Check aria-hidden className="mt-1 h-4 w-4 shrink-0 text-success" />{t}</li>)}
        </ul>
        <Cta href={`/inscription?periode=${interval}`} tone="ink" className="mt-8 w-full">Essai gratuit</Cta>
        <p className="mt-3 text-center text-sm text-ink-muted">{data.trial_days} jours d&apos;essai, sans carte bancaire.</p>
      </div>

      <div className="space-y-6">
        <div className="rounded-frame border border-line bg-surface p-7">
          <h2 className="font-semibold text-ink">Besoin de plus de SMS ?</h2>
          <p className="mt-2 text-sm text-ink-muted">Au-delà des SMS inclus, des packs prépayés, sans date d&apos;expiration. Jamais de dépassement facturé par surprise : sans crédit, les appels restent enregistrés mais aucun SMS ne part.</p>
          <ul className="mt-3 space-y-1 text-sm">{data.packs.map((k) => <li key={k.code} className="tabular">{k.credits} SMS · <span className="font-medium">{euros(k.cents)}</span>{VAT_REGISTERED && ` TTC (${euros(htCents(k.cents))} HT)`}</li>)}</ul>
          <p className="mt-3 text-xs text-ink-subtle">{VAT_REGISTERED ? "Prix TTC." : "Prix tout compris (TVA non applicable)."} 1 crédit = 1 SMS de 160 caractères. Nos modèles de message tiennent en un seul SMS.</p>
        </div>
        <div className="rounded-frame border border-line bg-surface p-7">
          <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-ink">Inclus aussi</h2><Badge tone="good">Disponible</Badge></div>
          <ul className="mt-3 space-y-2 text-sm text-ink-muted">
            {["Votre page à votre image : dix modèles, vos couleurs, vos photos, des avant/après et des animations",
              "Votre équipe : un accès pour chaque salarié, ses prestations, ses congés, ses absences et ses heures",
              "Carte de fidélité dans Google Wallet et relances SMS des clients qui ne reviennent pas",
              "Rappel par SMS la veille, en option : il utilise les SMS inclus",
              "Application Android avec notification à chaque rendez-vous. Elle répond aux appels manqués avec votre forfait, dès l'essai",
              "Sur iPhone ou ligne fixe, un numéro Veanio répond aux appels manqués. Il s'active avec l'abonnement, pas pendant l'essai",
              "Déjà sur Planity ? Veanio s'y ajoute : fidélité, SMS et avis"].map((t) => (
              <li key={t} className="flex gap-2"><Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-success" />{t}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
