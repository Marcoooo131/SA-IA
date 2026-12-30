import { PLAYS } from "@/content/journees";
import { Cta } from "@/components/site/Cta";
import Link from "next/link";
import { Check } from "lucide-react";
import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { Capture, PageHero, Section } from "@/components/site/SiteChrome";
import { buttonClass } from "@/components/ui/actions";
import { METIERS, signupHref, type Metier } from "@/content/metiers";
import { RelatedGuides } from "@/components/site/RelatedGuides";
import { breadcrumbs, graph, webPage } from "@/lib/schema";
import { SITE } from "@/lib/site";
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
  "logiciel-rendez-vous-massage": "Logiciel de rendez-vous massage et bien-être",
  "logiciel-rendez-vous-coach-sportif": "Logiciel de rendez-vous pour coach sportif",
  "logiciel-rendez-vous-garage": "Logiciel de rendez-vous pour garage",
  "logiciel-rendez-vous-demenageur": "Logiciel de rendez-vous pour déménageur",
  "logiciel-rendez-vous-agence-immobiliere": "Logiciel de rendez-vous pour agence immobilière",
  "logiciel-prise-de-rendez-vous": "Logiciel de prise de rendez-vous en ligne",
  "sms-appel-manque": "SMS automatique après un appel manqué",
  "logiciel-planning-equipe": "Planning d'équipe",
  "logiciel-gestion-clients": "Gestion de clients",
  "carte-de-fidelite-digitale": "Carte de fidélité digitale",
};

const ORDERS = ["Mets Rose jeudi à 14 h", "Décale Karim à mardi, même heure", "Qui vient demain ?"];
const adresse = (m: Metier) => m.path ?? `/${m.slug}`;

export function metierMetadata(m: Metier): Metadata {
  return {
    title: { absolute: `${m.title} · Veanio` },
    description: m.description,
    alternates: { canonical: adresse(m) },
    openGraph: { title: m.title, description: m.description, url: `${SITE}${adresse(m)}`, type: "website" },
  };
}

export function MetierLanding({ m }: { m: Metier }) {
  const parent: [string, string] = m.usage ? ["Fonctionnalités", "/fonctionnalites"] : ["Secteurs", "/secteurs"];
  const ld = graph(webPage(adresse(m), m.title, m.description), breadcrumbs(parent, [LABELS[m.slug], adresse(m)]));
  const others = METIERS.filter((x) => x.slug !== m.slug);
  return (
    <>
      <JsonLd data={ld} />
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-14 md:pt-20 lg:grid-cols-[minmax(0,21fr)_minmax(0,13fr)]">
        <div>
          <nav aria-label="Fil d'Ariane" className="mb-4 text-sm text-ink-muted">
            <Link href="/" className="hover:text-ink">Accueil</Link> › <Link href={m.usage ? `/fonctionnalites#${m.usage}` : `/secteurs#${m.sector}`} className="hover:text-ink">{parent[0]}</Link>
          </nav>
          <h1 className="font-display text-4xl font-semibold leading-tight text-ink md:text-6xl">{m.h1}</h1>
          <p className="mt-6 max-w-xl text-lg text-ink-muted md:text-xl">{m.intro}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Cta href={signupHref(m)} tone="ink">Essai gratuit</Cta>
            <Link href={PLAYS.some((x) => x.id === m.sector) ? `/demo?metier=${m.sector}` : "/demo"} className={buttonClass("secondary", "lg")}>Voir la démo</Link>
          </div>
          <p className="mt-3 text-sm text-ink-subtle"><Link href="/tarifs" className="underline underline-offset-2 hover:text-ink">{PRICE.month}</Link> ensuite, sans engagement. 14 jours d&apos;essai, sans carte bancaire.</p>
        </div>
        <div className="mx-auto w-full max-w-[320px] overflow-hidden rounded-[2.2rem] border-[10px] border-ink shadow-float">
          <Capture src={m.capture.src} alt={m.capture.alt} width={390} height={844} priority />
        </div>
      </div>
      <Section tone="surface" eyebrow="Ce que Veanio fait pour vous" title={m.heading ?? "Tout ce qu'il faut, rien de plus."}>
        <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {m.benefits.map((b) => (
            <li key={b.title} className="rounded-frame border border-line bg-paper p-6">
              <h3 className="font-display text-xl font-semibold text-ink">{b.title}</h3>
              <p className="mt-2 text-ink-muted">{b.text}</p>
            </li>
          ))}
        </ul>
      </Section>
      <Section eyebrow="Votre assistant" title="Vous le dites, Veanio le prépare.">
        <ul className="grid gap-4 md:grid-cols-3">
          {ORDERS.map((x) => <li key={x} className="rounded-frame border border-line bg-surface p-5 text-lg text-ink">« {x} »</li>)}
        </ul>
        <p className="mt-6 max-w-2xl text-lg text-ink-muted">À la voix ou au clavier. Une carte s&apos;affiche, vous confirmez d&apos;un appui. Rien ne change et rien ne part sans vous. <Link href="/assistant" className="underline underline-offset-2 hover:text-ink">Voir ce qu&apos;il sait faire</Link></p>
      </Section>
      <Section eyebrow="Démarrer" title="Prêt en trois étapes.">
        <ol className="grid gap-6 md:grid-cols-3">
          {m.steps.map((s, i) => (
            <li key={s} className="flex gap-4">
              <span className="tabular grid h-9 w-9 shrink-0 place-items-center rounded-full bg-signal font-semibold text-ink">{i + 1}</span>
              <span className="pt-1.5 text-ink">{s}</span>
            </li>
          ))}
        </ol>
      </Section>
      {m.sections && (
        <div className="mx-auto max-w-3xl space-y-12 px-5 pb-20 md:pb-28">
          {m.sections.map((s) => (
            <section key={s.title}>
              <h2 className="font-display text-3xl font-semibold leading-tight text-ink">{s.title}</h2>
              {s.paragraphs.map((p) => <p key={p.slice(0, 40)} className="mt-4 text-lg text-ink-muted">{p}</p>)}
              {s.list && <ul className="mt-4 list-disc space-y-2 pl-6 text-lg text-ink-muted marker:text-signal-strong">{s.list.map((l) => <li key={l}>{l}</li>)}</ul>}
            </section>
          ))}
        </div>
      )}
      <Section tone="surface" eyebrow="Questions fréquentes" title="Vos questions, nos réponses.">
        <div className="max-w-3xl divide-y divide-line rounded-frame border border-line bg-paper">
          {m.faq.map((f) => (
            <details key={f.q} className="group p-5">
              <summary className="cursor-pointer list-none font-semibold text-ink marker:hidden">{f.q}</summary>
              <p className="mt-3 text-ink-muted">{f.a}</p>
            </details>
          ))}
        </div>
      </Section>
      <RelatedGuides page={m.slug} />
      <div className="mx-auto max-w-6xl px-5 py-20 text-center">
        <h2 className="font-display text-4xl font-semibold text-ink">Essayez Veanio gratuitement pendant 14 jours.</h2>
        <ul className="mx-auto mt-6 flex max-w-2xl flex-wrap justify-center gap-x-6 gap-y-2 text-ink-muted">
          {["Sans carte bancaire", "Sans engagement", "Données hébergées en Europe"].map((t) => (
            <li key={t} className="flex items-center gap-1.5"><Check aria-hidden className="h-4 w-4 text-signal-strong" />{t}</li>
          ))}
        </ul>
        <Cta href={signupHref(m)} tone="ink" className="mt-8">Essai gratuit</Cta>
        {([["Ce que fait Veanio", others.filter((o) => o.usage)], ["Veanio par métier", others.filter((o) => !o.usage)]] as const).map(([title, list]) => (
          <nav key={title} aria-label={title} className="mt-12 text-sm text-ink-muted">
            <p className="mb-2 font-semibold text-ink">{title}</p>
            <ul className="flex flex-wrap justify-center gap-x-5 gap-y-2">
              {list.map((o) => <li key={o.slug}><Link href={adresse(o)} className="underline underline-offset-2 hover:text-ink">{LABELS[o.slug]}</Link></li>)}
            </ul>
          </nav>
        ))}
      </div>
    </>
  );
}
