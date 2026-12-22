import { CallToAction, Faq, PageHero, Section } from "@/components/site/SiteChrome";
import { PricingTable } from "@/components/site/PricingTable";
import { PRICING_FAQ } from "@/content/tarifs";

// Version de démonstration : l'offre est figée ici ; en ligne, elle vient de l'API.
const DATA = {
  plans: [{ code: "veanio", name: "Veanio", monthly_cents: 3900, yearly_cents: 39780, entitlements: { "limit.sms_credits_per_month": 100, "limit.phone_lines": 1 } }],
  packs: [{ code: "sms100", credits: 100, cents: 1000, name: "100 SMS" }, { code: "sms500", credits: 500, cents: 4000, name: "500 SMS" }],
  trial_days: 14, currency: "eur", taxes: "",
};

export default function PricingPage() {
  return (
    <>
      <PageHero title="Un seul prix, tout compris."
        intro="Pas d'option cachée ni de prix par utilisateur. Vous essayez 14 jours, et vous décidez ensuite." />
      <div className="wrap py-12 md:py-20"><PricingTable data={DATA} /></div>
      <Section title="Questions sur les tarifs" tone="mist" side><Faq items={PRICING_FAQ} /></Section>
      <CallToAction />
    </>
  );
}
