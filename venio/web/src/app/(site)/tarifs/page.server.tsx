import type { Metadata } from "next";
import { CallToAction, Faq, PageHero, Section } from "@/components/site/SiteChrome";
import { PricingTable } from "@/components/site/PricingTable";
import { Alert } from "@/components/ui";
import { getPublicPlans } from "@/lib/server";
import { PRICING_FAQ } from "@/content/tarifs";
import { PRICE } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "Tarifs : 39 € par mois, essai gratuit 14 jours",
  description: "Une seule offre, par entreprise, sans engagement : prise de rendez-vous qualifiés, récupération des appels manqués et SMS inclus. Annuel à 33,15 € par mois.",
};
export const revalidate = 600;

export default async function PricingPage() {
  const data = await getPublicPlans();
  return (
    <>
      <PageHero title="Un seul prix, tout compris."
        intro="Pas d'option cachée ni de prix par utilisateur. Vous essayez 14 jours, et vous décidez ensuite." />
      <div className="wrap py-12 md:py-20">
        {data ? <PricingTable data={data} /> : <Alert kind="warning">Les tarifs sont momentanément indisponibles. L&apos;abonnement est à {PRICE.month}. Rechargez la page dans un instant pour voir le détail.</Alert>}
      </div>
      <Section title="Questions sur les tarifs" tone="mist" side><Faq items={PRICING_FAQ} /></Section>
      <CallToAction />
    </>
  );
}
