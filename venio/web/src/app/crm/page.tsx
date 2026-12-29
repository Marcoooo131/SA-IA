"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BarChart } from "@/components/crm/BarChart";
import { PageTitle } from "@/components/crm/CrmShell";
import { AiCard } from "@/components/pilot/AiCredit";
import { TodayPanel, WeekButton } from "@/components/pilot/TodayPanel";
import { InboundSetup } from "@/components/crm/InboundSetup";
import { Alert, Badge, Card, CardHeader, Kpi } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { HEALTH, LIFECYCLE, type Overview, accountPath, eur, monthLabel, months, num, percent, shortDate } from "@/lib/crm";
import { PageSkeleton } from "@/components/motion";

export default function CrmDashboard() {
  const [d, setD] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<Overview>("/crm/overview").then(setD).catch((e) => setError(errorMessage(e))); }, []);

  if (error) return <Alert>{error}</Alert>;
  if (!d) return <PageSkeleton />;
  const k = d.kpis;
  const prev = d.series.at(-2), cur = d.series.at(-1);
  const delta = (a?: number, b?: number) => (a != null && b ? Math.round(((a - b) / b) * 100) : null);
  const totalReasons = d.cancel_reasons.reduce((s, [, n]) => s + n, 0);

  return (
    <div className="space-y-6">
      <PageTitle title="Tableau de bord" sub="Chiffre d'affaires, abonnements, résiliations et fidélité des clients Veanio (hors espaces de démonstration)." action={<WeekButton />} />
      <TodayPanel />
      <AiCard />

      <section aria-label="Revenus" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card><Kpi label="MRR (revenu mensuel récurrent)" value={eur(k.mrr_cents)} delta={delta(cur?.mrr_cents, prev?.mrr_cents)} hint={`ARR : ${eur(k.arr_cents)}`} /></Card>
        <Card><Kpi label="CA encaissé ce mois" value={eur(k.revenue_month_cents)} delta={delta(cur?.revenue_cents, prev?.revenue_cents)} hint={`Total encaissé : ${eur(k.revenue_total_cents)}`} /></Card>
        <Card><Kpi label="Clients abonnés" value={num(k.paying)} hint={`${k.trials} en essai · ${k.accounts} comptes au total`} /></Card>
        <Card><Kpi label="Revenu moyen par client" value={eur(k.arpa_cents)} hint="par mois (annuel ramené au mois)" /></Card>
      </section>

      <section aria-label="Fidélité et résiliations" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card><Kpi label="Fidélité moyenne" value={months(k.avg_tenure_months)} hint={`Médiane : ${months(k.median_tenure_months)} d'abonnement`} /></Card>
        <Card><Kpi label="Taux de résiliation (30 j)" value={percent(k.churn_rate_30d)} hint={`${k.cancellations_30d} résiliation(s) · ${eur(k.lost_mrr_30d_cents)} de MRR perdu`} /></Card>
        <Card><Kpi label="Conversion essai → abonné" value={percent(k.conversion_rate, 0)} hint="sur les essais terminés" /></Card>
        <Card><Kpi label="Valeur vie client (LTV)" value={eur(k.ltv_cents)} hint={k.expected_lifetime_months ? `Durée de vie attendue : ${months(k.expected_lifetime_months)}` : "Pas encore de résiliation pour l'estimer"} /></Card>
      </section>

      {(k.past_due > 0 || k.canceling > 0) && (
        <Alert kind="warning">
          {k.past_due > 0 && <>{k.past_due} compte(s) en impayé. </>}
          {k.canceling > 0 && <>{k.canceling} résiliation(s) programmée(s) en fin de période : à contacter avant l&apos;échéance. </>}
          <Link href="/crm/comptes?filtre=risque" className="font-semibold underline underline-offset-2">Voir les comptes</Link>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card><BarChart title="MRR en fin de mois" rows={d.series} label={(r) => monthLabel(r.month)} value={(r) => r.mrr_cents} format={eur} series={[{ key: "mrr", label: "MRR" }]} /></Card>
        <Card><BarChart title="Chiffre d'affaires encaissé par mois" rows={d.series} label={(r) => monthLabel(r.month)} value={(r) => r.revenue_cents} format={eur} series={[{ key: "ca", label: "CA" }]} /></Card>
        <Card><BarChart title="Nouveaux abonnés et résiliations" rows={d.series} label={(r) => monthLabel(r.month)}
          value={(r, key) => (key === "in" ? r.conversions : r.cancellations)} series={[{ key: "in", label: "Nouveaux abonnés" }, { key: "out", label: "Résiliations" }]} /></Card>
        <Card><BarChart title="Consommation de la plateforme : SMS et emails envoyés" rows={d.series} label={(r) => monthLabel(r.month)}
          value={(r, key) => (key === "sms" ? r.sms : r.emails)} series={[{ key: "sms", label: "SMS" }, { key: "emails", label: "Emails" }]} /></Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader title="Comptes à surveiller" description="Santé calculée sur les connexions, les rendez-vous, les paiements et les résiliations programmées." />
          {d.at_risk.length === 0 ? <p className="text-sm text-ink-muted">Aucun compte à risque.</p> : (
            <ul className="divide-y divide-line">
              {d.at_risk.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <Link href={accountPath(a.id)} className="font-medium hover:underline">{a.name}</Link>
                    <p className="truncate text-xs text-ink-muted">{a.health.reasons.join(" · ")}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={LIFECYCLE[a.lifecycle].tone}>{LIFECYCLE[a.lifecycle].label}</Badge>
                    <Badge tone={HEALTH[a.health.level].tone} dot>{a.health.score}/100</Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Motifs de résiliation" description={`${totalReasons} résiliation(s) ou résiliation(s) programmée(s)`} />
          {d.cancel_reasons.length === 0 ? <p className="text-sm text-ink-muted">Aucune résiliation pour l&apos;instant.</p> : (
            <ul className="space-y-2.5">
              {d.cancel_reasons.map(([label, n]) => (
                <li key={label}>
                  <div className="flex justify-between text-sm"><span>{label}</span><span className="tabular text-ink-muted">{n} · {Math.round((n / totalReasons) * 100)} %</span></div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sunken"><div className="h-full rounded-full bg-[#e07a12]" style={{ width: `${(n / totalReasons) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Dernières résiliations" />
          {d.recent_cancellations.length === 0 ? <p className="text-sm text-ink-muted">Aucune.</p> : (
            <ul className="divide-y divide-line text-sm">
              {d.recent_cancellations.map((a) => (
                <li key={a.id} className="flex justify-between gap-3 py-2">
                  <span><Link href={accountPath(a.id)} className="font-medium hover:underline">{a.name}</Link> <span className="text-ink-muted">· {a.cancel_reason_label ?? "motif non renseigné"}</span></span>
                  <span className="whitespace-nowrap text-ink-muted">{shortDate(a.canceled_at)} · {months(a.tenure_months)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Relances prévues" description="Prochaine action fixée sur la fiche du compte." />
          {d.follow_ups.length === 0 ? <p className="text-sm text-ink-muted">Aucune relance planifiée.</p> : (
            <ul className="divide-y divide-line text-sm">
              {d.follow_ups.map((a) => (
                <li key={a.id} className="flex justify-between gap-3 py-2">
                  <span><Link href={accountPath(a.id)} className="font-medium hover:underline">{a.name}</Link> <span className="text-ink-muted">· {a.next_action}</span></span>
                  <span className={a.next_action_at && a.next_action_at < new Date().toISOString().slice(0, 10) ? "whitespace-nowrap font-medium text-danger" : "whitespace-nowrap text-ink-muted"}>{shortDate(a.next_action_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <InboundSetup />
    </div>
  );
}
