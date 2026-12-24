import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageHero } from "@/components/site/SiteChrome";
import { FAQ } from "@/content/faq";
import { breadcrumbs, graph, webPage } from "@/lib/schema";

const DESCRIPTION = "Appels manqués, SMS, Planity, agenda d'équipe, données personnelles, abonnement et résiliation : les réponses claires aux questions sur Veanio.";
export const metadata: Metadata = { title: "FAQ : toutes les questions sur Veanio", description: DESCRIPTION };

export default function FaqPage() {
  return (
    <>
      <JsonLd data={graph(webPage("/faq", "Questions fréquentes sur Veanio", DESCRIPTION), breadcrumbs(["Questions fréquentes", "/faq"]))} />
      <PageHero eyebrow="FAQ" title="Vos questions sur Veanio" />
      <div className="mx-auto max-w-3xl px-5 pb-24">
        {FAQ.map((g) => (
          <section key={g.group} className="mb-12">
            <h2 className="text-xl font-semibold text-ink">{g.group}</h2>
            <div className="mt-4 divide-y divide-line rounded-frame border border-line bg-surface">
              {g.items.map(([q, a]) => (
                <details key={q} className="group px-5 py-4">
                  <summary className="cursor-pointer list-none font-medium text-ink [&::-webkit-details-marker]:hidden">
                    <span className="flex items-start justify-between gap-4">{q}<span aria-hidden className="text-ink-subtle transition-transform group-open:rotate-45">+</span></span>
                  </summary>
                  <p className="mt-3 text-ink-muted">{a}</p>
                </details>
              ))}
            </div>
          </section>
        ))}
        <p className="text-ink-muted">Une autre question ? <Link className="font-medium text-signal-strong underline" href="/demo">Essayez la démonstration</Link>, lisez <Link className="font-medium text-signal-strong underline" href="/a-propos">qui est Veanio</Link>, comparez <Link className="font-medium text-signal-strong underline" href="/alternative-planity">avec Planity</Link> ou <Link className="font-medium text-signal-strong underline" href="/veanio-vs-calendly">avec Calendly</Link>.</p>
      </div>
    </>
  );
}
