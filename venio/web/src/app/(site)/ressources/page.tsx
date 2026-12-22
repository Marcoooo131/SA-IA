import type { Metadata } from "next";
import Link from "next/link";
import { CallToAction, PageHero } from "@/components/site/SiteChrome";
import { GUIDES } from "@/content/guides";

export const metadata: Metadata = {
  title: "Ressources",
  description: "Guides pratiques : réduire les appels manqués, préparer une visite technique, réduire les absences aux rendez-vous.",
};

export default function ResourcesPage() {
  return (
    <>
      <PageHero title="Perdre moins de rendez-vous." intro="Des conseils courts, à appliquer avec ou sans Veanio." />
      <ul className="wrap divide-y divide-line py-6 md:py-10">
        {GUIDES.map((g) => (
          <li key={g.slug}><Link href={`/ressources/${g.slug}`} className="group grid gap-x-16 gap-y-2 py-7 lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)] md:py-9">
            <h2 className="t-h3 underline decoration-transparent decoration-2 underline-offset-4 transition-colors group-hover:decoration-signal">{g.title}</h2>
            <span><span className="block text-ink-muted">{g.summary}</span><span className="mt-2 block text-sm text-ink-subtle">{g.minutes} min de lecture</span></span>
          </Link></li>
        ))}
      </ul>
      <CallToAction />
    </>
  );
}
