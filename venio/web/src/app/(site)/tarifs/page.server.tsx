import type { Metadata } from "next";
import { PageHero } from "@/components/site/SiteChrome";
import { PricingTable } from "@/components/site/PricingTable";
import { Alert } from "@/components/ui";
import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbs, graph, organization, software, webPage } from "@/lib/schema";
import { getPublicPlans } from "@/lib/server";
import { PRICE } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "Tarifs : 39 € par mois, essai gratuit 14 jours",
  description: "Une seule offre par entreprise, sans engagement ni commission : réservation, SMS après appel manqué et 100 SMS inclus. 33,15 € par mois à l'année.",
};
export const revalidate = 600;

const FAQ = [
  ["Le prix est-il par utilisateur ?", "Non : par entreprise, quelle que soit la taille de l'équipe. Chaque salarié peut avoir son propre accès à son agenda, sans supplément."],
  ["Faut-il une carte bancaire pour l'essai ?", "Non. Si vous vous abonnez pendant l'essai, la carte est enregistrée et le premier prélèvement a lieu à la fin de l'essai."],
  ["Que se passe-t-il si je ne m'abonne pas à la fin de l'essai ?", "Votre page cesse d'accepter de nouvelles réservations et votre espace est mis en pause. Les rendez-vous confirmés sont maintenus, vos données sont conservées et vous pouvez les exporter. Tout revient dès que vous vous abonnez. Un email vous prévient deux jours avant."],
  ["Puis-je passer à l'annuel ou résilier ?", "Oui, depuis votre espace. L'annuel vous engage 12 mois avec 15 % de remise ; la formule mensuelle se résilie à tout moment. La résiliation prend effet à la fin de la période déjà payée, sans frais."],
  ["Combien coûtent les SMS ?", "100 SMS sont inclus chaque mois. Au-delà, des packs prépayés (100 SMS pour 10 €, 500 pour 40 €) : jamais de facturation surprise."],
  ["Les prix sont-ils TTC ?", PRICE.faqTtc],
  ["Combien coûte l'annuel ?", `${PRICE.annual} : 15 % de remise en échange d'un engagement de 12 mois.`],
];

export default async function PricingPage() {
  const data = await getPublicPlans();
  return (
    <>
      <JsonLd data={graph(organization, software, webPage("/tarifs", "Tarifs de Veanio", metadata.description!), breadcrumbs(["Tarifs", "/tarifs"]))} />
      <PageHero eyebrow="Tarifs de Veanio" title="Un prix simple, par entreprise."
        intro="Un rendez-vous de plus par mois rembourse largement l'abonnement d'une entreprise à devis. Sans engagement, avec un essai gratuit." />
      <div className="mx-auto max-w-6xl px-5 pb-20">
        {data ? <PricingTable data={data} /> : <Alert kind="info" title="Une seule offre">{PRICE.month}, sans engagement, après 14 jours d'essai gratuit sans carte bancaire. À l'année : {PRICE.annual}. 100 SMS inclus chaque mois.</Alert>}
      </div>
      <section className="border-t border-line bg-surface">
        <div className="mx-auto max-w-3xl px-5 py-20">
          <h2 className="font-display text-4xl font-semibold text-ink">Questions sur les tarifs</h2>
          <dl className="mt-10 divide-y divide-line">
            {FAQ.map(([q, a]) => (
              <div key={q} className="py-5">
                <dt className="font-semibold text-ink">{q}</dt>
                <dd className="mt-2 text-ink-muted">{a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </>
  );
}
