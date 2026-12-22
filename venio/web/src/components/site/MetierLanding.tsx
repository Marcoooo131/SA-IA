import Link from "next/link";
import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { CallToAction, Capture, Faq, Section } from "@/components/site/SiteChrome";
import { buttonClass } from "@/components/ui/actions";
import { METIERS, type Metier } from "@/content/metiers";
import { SITE } from "@/lib/site";
import { SECTORS } from "@/content/secteurs";
import { PRICE } from "@/lib/pricing";

const LABELS: Record<string, string> = {
  "logiciel-rendez-vous-coiffeur": "Logiciel de rendez-vous pour coiffeur",
  "logiciel-rendez-vous-prothesiste-ongulaire": "Logiciel de rendez-vous pour prothésiste ongulaire",
  "logiciel-rendez-vous-artisan": "Logiciel de rendez-vous pour artisan",
  "logiciel-rendez-vous-plombier": "Logiciel de rendez-vous pour plombier",
  "logiciel-rendez-vous-electricien": "Logiciel de rendez-vous pour électricien",
  "logiciel-rendez-vous-cuisiniste": "Logiciel de rendez-vous pour cuisiniste",
  "logiciel-rendez-vous-menuisier": "Logiciel de rendez-vous pour menuisier",
  "logiciel-rendez-vous-barbier": "Logiciel de rendez-vous pour barbier",
  "logiciel-reservation-menage-domicile": "Logiciel de réservation pour femme de ménage",
  "logiciel-reservation-baby-sitter": "Logiciel de réservation pour baby-sitter",
  "logiciel-reservation-creche": "Logiciel de rendez-vous pour crèche et micro-crèche",
  "logiciel-reservation-pet-sitting": "Logiciel de réservation pour pet sitter",
  "logiciel-rendez-vous-garage": "Logiciel de rendez-vous pour garage",
  "logiciel-rendez-vous-demenageur": "Logiciel de rendez-vous pour déménageur",
  "logiciel-rendez-vous-agence-immobiliere": "Logiciel de rendez-vous pour agence immobilière",
  "logiciel-prise-de-rendez-vous": "Logiciel de prise de rendez-vous en ligne",
  "sms-appel-manque": "SMS automatique après un appel manqué",
};

const SIGNUP: Record<string, string> = Object.fromEntries(SECTORS.filter((x) => x.metier !== "generique").map((x) => [x.id, x.metier]));

export function metierMetadata(m: Metier): Metadata {
  return {
    title: { absolute: `${m.title} · Veanio` },
    description: m.description,
    keywords: m.keywords,
    alternates: { canonical: `/${m.slug}` },
    openGraph: { title: m.title, description: m.description, url: `${SITE}/${m.slug}`, type: "website" },
  };
}

export function MetierLanding({ m }: { m: Metier }) {
  const ld = [
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Accueil", item: SITE },
      { "@type": "ListItem", position: 2, name: m.h1, item: `${SITE}/${m.slug}` }] },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: m.faq.map((f) => ({
      "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
    { "@context": "https://schema.org", "@type": "SoftwareApplication", name: "Veanio", applicationCategory: "BusinessApplication",
      operatingSystem: "Web", url: `${SITE}/${m.slug}`, description: m.description, inLanguage: "fr-FR",
      offers: { "@type": "Offer", price: "39.00", priceCurrency: "EUR", category: "subscription" } },
  ];
  const others = METIERS.filter((x) => x.slug !== m.slug);
  const signup = `/inscription${SIGNUP[m.sector] ? `?metier=${SIGNUP[m.sector]}` : ""}`;
  return (
    <>
      <JsonLd data={ld} />
      <div className="grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="flex items-center px-5 pb-12 pt-8 md:px-8 md:py-20 lg:pl-[max(2rem,calc((100vw-1240px)/2+2rem))] lg:pr-14">
          <div>
            <nav aria-label="Fil d'Ariane" className="mb-5 text-sm text-ink-muted">
              <Link href="/" className="hover:text-ink">Accueil</Link> <span aria-hidden>/</span> <Link href={`/secteurs#${m.sector}`} className="hover:text-ink">Métiers</Link>
            </nav>
            <h1 className="t-h1">{m.h1}</h1>
            <p className="t-lead mt-5 max-w-xl">{m.intro}</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href={signup} className={buttonClass("primary", "lg")}>Créer ma page gratuitement</Link>
              <Link href="/demo" className={buttonClass("secondary", "lg")}>Tester la démo en 2 minutes</Link>
            </div>
            <p className="mt-5 text-[15px] text-ink-muted">14 jours d&apos;essai sans carte bancaire, puis {PRICE.month}, sans engagement.</p>
          </div>
        </div>
        <div className="flex items-end justify-center overflow-hidden bg-signal px-8 pt-10 lg:pt-16">
          <div className="max-h-[440px] w-full max-w-[310px] overflow-hidden rounded-t-[2rem] border-x-8 border-t-8 border-ink bg-surface lg:max-h-[600px]">
            <Capture src={m.capture.src} alt={m.capture.alt} width={390} height={844} eager />
          </div>
        </div>
      </div>
      <Section title="Ce que Veanio change pour vous." side>
        <dl className="divide-y divide-line border-y border-line">
          {m.benefits.map((b) => (
            <div key={b.title} className="grid gap-x-8 gap-y-1.5 py-5 sm:grid-cols-[12rem_1fr]"><dt className="font-display text-lg font-semibold leading-snug tracking-tight text-ink">{b.title}</dt><dd className="text-ink-muted">{b.text}</dd></div>
          ))}
        </dl>
      </Section>
      <Section title="En place en trois étapes." tone="mist">
        <ol className="grid gap-x-10 gap-y-8 md:grid-cols-3">
          {m.steps.map((s, i) => (
            <li key={s} className="border-t-[2.5px] border-ink pt-5">
              <span className="tabular font-display text-3xl font-bold text-ink">{i + 1}</span>
              <span className="mt-2 block text-lg text-ink">{s}</span>
            </li>
          ))}
        </ol>
      </Section>
      <Section title="Vos questions." side intro={<>Il en manque une ? <Link href="/contact" className="link">Demandez à être rappelé</Link></>}>
        <Faq items={m.faq.map((f) => [f.q, f.a] as const)} />
      </Section>
      <CallToAction href={signup} />
      <nav aria-label="Autres métiers" className="wrap py-12">
        <p className="font-semibold text-ink">Veanio pour d&apos;autres métiers</p>
        <ul className="mt-3 gap-x-8 text-[15px] sm:columns-2 lg:columns-3">
          {others.map((o) => <li key={o.slug}><Link href={`/${o.slug}`} className="inline-block py-1.5 text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink">{LABELS[o.slug]}</Link></li>)}
        </ul>
      </nav>
    </>
  );
}
