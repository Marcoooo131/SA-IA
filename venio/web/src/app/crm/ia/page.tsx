"use client";
// Coût de l'IA : crédit restant, dépense du jour et du mois, par jour et par modèle. Tout est compté par Veanio, rien n'est inventé.
import { Coins } from "lucide-react";
import { BarChart, Meter } from "@/components/crm/BarChart";
import { PageTitle, useStaff } from "@/components/crm/CrmShell";
import { PageSkeleton } from "@/components/motion";
import { CreditCard } from "@/components/pilot/AiCredit";
import { Figure, useLoad } from "@/components/pilot/common";
import { Alert, Card, CardHeader, EmptyState, useToast } from "@/components/ui";
import { type AiCosts, type AiModel, modelName, plural, usd } from "@/lib/ia";

const TITLE = <PageTitle title="Coût de l'IA" sub="Ce que Veanio dépense en intelligence artificielle, et le crédit qu'il reste." />;

export default function AiCostsPage() {
  const staff = useStaff(), toast = useToast();
  const { data: d, error, load } = useLoad<AiCosts>("/crm/ia");
  if (error) return <Alert>{error}</Alert>;
  if (!d) return <PageSkeleton />;
  if (!d.ready) return <>{TITLE}<Alert kind="warning" title="Encore une étape">Le compteur se met en place : cette page s&apos;ouvrira dans quelques minutes.</Alert></>;
  if (!d.configured && !d.credits.length && !d.models.length) return <>{TITLE}<EmptyState icon={<Coins className="h-8 w-8" />} title="Aucune IA branchée">Veanio répond avec ses propres règles, sans rien dépenser. Le coût s&apos;affichera ici dès qu&apos;une clé sera ajoutée.</EmptyState></>;
  const spent = d.days.some((x) => x.cost_usd > 0), top = Math.max(...d.models.map((m) => m.cost_usd), 0);
  return (
    <div className="space-y-6">
      {TITLE}
      {d.credits.map((c) => <CreditCard key={c.provider} c={c} admin={staff.can.manage_access} onChange={() => { toast("Solde mis à jour"); load(); }} />)}
      <section aria-label="Dépense" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure label="Aujourd'hui" value={usd(d.cost_today_usd)}>{plural(d.questions_today, "question")}</Figure>
        <Figure label="Ce mois-ci" value={usd(d.cost_month_usd)}>{d.cost_previous_usd ? `${usd(d.cost_previous_usd)} le mois dernier` : "Rien le mois dernier"}</Figure>
        <Figure label="Questions ce mois-ci" value={d.questions_month.toLocaleString("fr-FR")}>{d.failed_month ? `et ${plural(d.failed_month, "essai")} sans réponse` : "posées à une IA"}</Figure>
        <Figure label="Prix d'une question" value={d.per_question_usd === null ? "—" : usd(d.per_question_usd)}>en moyenne ce mois-ci</Figure>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>{spent ? <BarChart title="Dépense par jour, sur 30 jours" unit="Jour" floor={0.001} rows={d.days} label={(r) => `${r.day.slice(8, 10)}/${r.day.slice(5, 7)}`} value={(r) => r.cost_usd} format={(n) => usd(n, true)} series={[{ key: "cost", label: "Dépense" }]} />
          : <><CardHeader title="Dépense par jour, sur 30 jours" /><p className="text-sm text-ink-muted">Aucune dépense pour le moment. Le graphique se remplira dès la première question posée à une IA.</p></>}</Card>
        <Card><CardHeader title="Par modèle, ce mois-ci" />
          {d.models.length === 0 ? <p className="text-sm text-ink-muted">Aucun modèle utilisé ce mois-ci.</p> : <ul className="space-y-4">{d.models.map((m) => <ModelRow key={m.key} m={m} top={top} />)}</ul>}
          {d.unpriced_month > 0 && <p className="mt-4 text-sm text-warning">{plural(d.unpriced_month, "question")} à un modèle dont le tarif n&apos;est pas connu : {d.unpriced_month > 1 ? "leur" : "son"} coût n&apos;est pas compté ici.</p>}
        </Card>
      </div>
      <Card><CardHeader title="Comment c'est calculé" />
        <ul className="max-w-prose list-disc space-y-2 pl-5 text-sm text-ink-muted">
          <li>Veanio compte les jetons de chaque question et applique les tarifs publics du {new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${d.prices_on}T12:00:00Z`))}. Les prix sont en dollars, hors taxes.</li>
          <li>Le crédit restant est une estimation : le solde que vous avez noté, moins ce que Veanio a dépensé depuis. Si la même clé sert ailleurs, Veanio ne le voit pas. Notez votre solde de temps en temps pour repartir juste.</li>
          <li>Les boutons tout prêts, les tâches, les rappels et les automatisations n&apos;utilisent pas d&apos;IA : ils ne coûtent rien et ne sont pas comptés.</li>
          <li>Chaque entreprise est limitée à {usd(d.limit_usd)} et {plural(d.limit_questions, "question")} par mois.</li>
          <li>Ces chiffres ne contiennent ni nom, ni entreprise, ni question.</li>
        </ul>
      </Card>
    </div>
  );
}

function ModelRow({ m, top }: { m: AiModel; top: number }) {
  const used = m.questions + m.failed > 0;
  return (
    <li>
      <div className="mb-1.5 flex justify-between gap-3 text-sm"><span className="min-w-0 break-words font-medium">{modelName(m.name)}</span><span className="tabular shrink-0">{m.free ? "Gratuit" : usd(m.cost_usd)}</span></div>
      {!m.free && <Meter value={m.cost_usd} max={top} />}
      <p className="mt-1 text-xs text-ink-muted">{used ? `${plural(m.questions, "question")}, ${plural(m.tokens_in + m.tokens_out, "jeton")}` : "Pas encore utilisé"}{m.free ? ", sur votre ordinateur" : m.usd_in !== null && m.usd_out !== null ? `. Tarif : ${usd(m.usd_in)} le million de jetons lus, ${usd(m.usd_out)} écrits` : ""}</p>
    </li>
  );
}
