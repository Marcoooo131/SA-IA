import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { JsonLd } from "@/components/seo/JsonLd";
import { CallToAction, Faq, PageHero, Section } from "@/components/site/SiteChrome";
import { buttonClass } from "@/components/ui/actions";
import type { Comparatif } from "@/content/comparatifs";
import { SITE } from "@/lib/site";

export function comparatifMetadata(c: Comparatif): Metadata {
  return {
    title: { absolute: `${c.title} · Veanio` },
    description: c.description,
    keywords: c.keywords,
    alternates: { canonical: `/${c.slug}` },
    openGraph: { title: c.title, description: c.description, url: `${SITE}/${c.slug}`, type: "website" },
  };
}

export function ComparisonLanding({ c }: { c: Comparatif }) {
  const ld = [
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Accueil", item: SITE },
      { "@type": "ListItem", position: 2, name: c.h1, item: `${SITE}/${c.slug}` }] },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: c.faq.map((f) => ({
      "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
  ];
  return (
    <>
      <JsonLd data={ld} />
      <PageHero title={c.h1} intro={c.intro}>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link href="/inscription" className={buttonClass("primary", "lg")}>Créer ma page gratuitement</Link>
          <Link href="/demo" className={buttonClass("secondary", "lg")}>Tester la démo en 2 minutes</Link>
        </div>
      </PageHero>
      <Section title={`Veanio et ${c.other}, point par point`}>
        {/* Tableau sur grand écran, fiches empilées sur téléphone : rien ne défile de côté. */}
        <table className="w-full text-left max-md:block">
          <thead className="max-md:sr-only"><tr className="border-b-[2.5px] border-ink">
            <th scope="col" className="w-1/4 py-4 pr-6 font-medium text-ink-muted">Critère</th>
            <th scope="col" className="py-4 pr-6 font-display text-xl font-semibold text-ink">Veanio</th>
            <th scope="col" className="py-4 font-display text-xl font-semibold text-ink">{c.other}</th>
          </tr></thead>
          <tbody className="max-md:block">
            {c.rows.map((r) => (
              <tr key={r.label} className="border-b border-line align-top max-md:block max-md:py-5">
                <th scope="row" className="py-4 pr-6 font-semibold text-ink max-md:block max-md:pb-2 max-md:pt-0">{r.label}</th>
                <td className="py-4 pr-6 text-ink max-md:block max-md:border-l-[3px] max-md:border-signal max-md:py-1 max-md:pl-3 max-md:pr-0"><span className="block text-sm font-medium md:hidden">Veanio</span>{r.veanio}</td>
                <td className="py-4 text-ink-muted max-md:mt-3 max-md:block max-md:border-l-[3px] max-md:border-line-strong max-md:py-1 max-md:pl-3"><span className="block text-sm font-medium md:hidden">{c.other}</span>{r.other}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-5 max-w-3xl text-sm text-ink-muted">Informations publiques consultées en {c.checkedOn}. Les offres évoluent : vérifiez auprès de chaque éditeur. {c.other} est une marque de son propriétaire, sans lien avec Veanio.</p>
      </Section>
      <Section title="Lequel choisir ?" tone="mist">
        <div className="grid gap-x-16 gap-y-10 md:grid-cols-2">
          {([["Veanio vous conviendra si…", c.chooseVeanio, "border-signal"], [`${c.other} vous conviendra si…`, c.chooseOther, "border-line-strong"]] as const).map(([t, items, border]) => (
            <div key={t}>
              <h3 className={`t-h3 border-b-[3px] pb-3 ${border}`}>{t}</h3>
              <ul className="divide-y divide-line">{items.map((i) => <li key={i} className="flex gap-3 py-3.5 text-ink"><Check aria-hidden className="mt-0.5 h-5 w-5 shrink-0" />{i}</li>)}</ul>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Vos questions." side><Faq items={c.faq.map((f) => [f.q, f.a] as const)} /></Section>
      <CallToAction />
    </>
  );
}
