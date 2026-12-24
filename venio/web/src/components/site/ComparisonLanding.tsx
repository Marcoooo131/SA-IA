import { Cta } from "@/components/site/Cta";
import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { JsonLd } from "@/components/seo/JsonLd";
import { Section } from "@/components/site/SiteChrome";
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
      <div className="mx-auto max-w-6xl px-5 pb-12 pt-14 md:pt-20">
        <nav aria-label="Fil d'Ariane" className="mb-4 text-sm text-ink-muted"><Link href="/" className="hover:text-ink">Accueil</Link> › Comparatif</nav>
        <h1 className="max-w-4xl font-display text-4xl font-semibold leading-tight text-ink md:text-6xl">{c.h1}</h1>
        <p className="mt-6 max-w-3xl text-lg text-ink-muted">{c.intro}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Cta href="/inscription" tone="ink">Essai gratuit 14 jours</Cta>
          <Link href="/demo" className={buttonClass("secondary", "lg")}>Voir la démo</Link>
        </div>
      </div>
      <Section title={`Veanio et ${c.other}, point par point`} tone="surface">
        <div tabIndex={0} role="region" aria-label="Tableau comparatif" className="overflow-x-auto rounded-frame border border-line bg-paper">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead><tr className="border-b border-line">
              <th scope="col" className="p-4 font-semibold text-ink-muted"> </th>
              <th scope="col" className="p-4 font-semibold text-ink">Veanio</th>
              <th scope="col" className="p-4 font-semibold text-ink">{c.other}</th>
            </tr></thead>
            <tbody>
              {c.rows.map((r) => (
                <tr key={r.label} className="border-b border-line last:border-0">
                  <th scope="row" className="p-4 font-medium text-ink">{r.label}</th>
                  <td className="p-4 text-ink">{r.veanio}</td>
                  <td className="p-4 text-ink-muted">{r.other}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-xs text-ink-muted">Informations publiques consultées en {c.checkedOn}. Les offres évoluent : vérifiez auprès de chaque éditeur. {c.other} est une marque de son propriétaire, sans lien avec Veanio.</p>
      </Section>
      <Section title="Lequel choisir ?">
        <div className="grid gap-6 md:grid-cols-2">
          {[["Veanio vous conviendra si…", c.chooseVeanio], [`${c.other} vous conviendra si…`, c.chooseOther]].map(([t, items]) => (
            <div key={t as string} className="rounded-frame border border-line bg-surface p-6">
              <h3 className="font-semibold text-ink">{t as string}</h3>
              <ul className="mt-4 space-y-3">
                {(items as string[]).map((i) => <li key={i} className="flex gap-3 text-ink-muted"><Check aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-signal-strong" />{i}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Questions fréquentes" tone="surface">
        <dl className="max-w-3xl space-y-6">
          {c.faq.map((f) => (<div key={f.q}><dt className="font-semibold text-ink">{f.q}</dt><dd className="mt-2 text-ink-muted">{f.a}</dd></div>))}
        </dl>
        <Cta href="/inscription" tone="ink" className="mt-10">Créer ma page de réservation</Cta>
      </Section>
    </>
  );
}
