import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/JsonLd";
import { CallToAction, Faq, PageHero } from "@/components/site/SiteChrome";
import { FAQ } from "@/content/faq";

export const metadata: Metadata = { title: "Questions fréquentes", description: "Fonctionnement, appels manqués, SMS, données personnelles, abonnement : les réponses aux questions fréquentes sur Veanio." };


export default function FaqPage() {
  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", "@type": "FAQPage",
        mainEntity: FAQ.flatMap((g) => g.items.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } }))) }} />
      <PageHero title="Questions fréquentes" intro={<>Vous ne trouvez pas votre réponse ? <Link href="/contact" className="link">Demandez à être rappelé</Link></>} />
      {FAQ.map((g, i) => (
        <section key={g.group} className={i % 2 === 1 ? "bg-paper" : undefined}>
          <div className="wrap grid gap-x-16 gap-y-5 py-10 md:py-14 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]"><h2 className="t-h3">{g.group}</h2><Faq items={g.items} /></div>
        </section>
      ))}
      <CallToAction title="Le mieux est encore de voir." text="La démonstration dure deux minutes, avec des données fictives. Rien n'est envoyé." href="/demo" label="Lancer la démonstration" />
    </>
  );
}
