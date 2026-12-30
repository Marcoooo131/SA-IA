import { Brain } from "@/components/site/assistant/Brain";
import { ArrowRight, Baby, Car, Compass, Dog, Dumbbell, Gem, Hammer, KeyRound, Leaf, School, Scissors, Sparkles, SprayCan, Truck } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { JsonLd } from "@/components/seo/JsonLd";
import { graph, organization, software, website } from "@/lib/schema";
import { FaqTabs, Marquee } from "@/components/site/home/Extras";
import { HeroVideo } from "@/components/site/home/HeroVideo";
import { OpenSearch } from "@/components/motion/gestes";
import { FAQ } from "@/content/faq";
import { DEFINITION, FACTS } from "@/content/veanio";
import { Cta, LineButton } from "@/components/site/Cta";
import { Section } from "@/components/site/SiteChrome";
import { Appels } from "@/components/site/studio/Appels";
import { Automatisations } from "@/components/site/studio/Automatisations";
import { Clients } from "@/components/site/studio/Clients";
import { Offre } from "@/components/site/studio/Offre";
import { Ouverture } from "@/components/site/studio/Ouverture";
import { Planning } from "@/components/site/studio/Planning";
import { Promesse } from "@/components/site/studio/Promesse";

const STEPS = [
  ["Créez votre page", "Vos prestations, vos horaires, vos photos. Comptez dix minutes, avec un aperçu en direct.", "/inscription"],
  ["Installez l'application", "Vous ne décrochez pas ? Elle envoie le SMS à votre place, depuis votre numéro (Android). Sur iPhone, vos appels sont renvoyés vers Veanio, avec l'abonnement.", "/application"],
  ["Recevez vos rendez-vous", "Dans l'appli et par notification, avec confirmation et rappel envoyés pour vous.", "/fonctionnalites#rappels"],
] as const;

const SECTORS = [
  { Icon: Hammer, label: "Artisans du bâtiment", href: "/logiciel-rendez-vous-artisan" },
  { Icon: Car, label: "Garages", href: "/logiciel-rendez-vous-garage" },
  { Icon: Scissors, label: "Coiffeurs", href: "/logiciel-rendez-vous-coiffeur" },
  { Icon: Gem, label: "Prothésistes ongulaires", href: "/logiciel-rendez-vous-prothesiste-ongulaire" },
  { Icon: SprayCan, label: "Ménage à domicile", href: "/logiciel-reservation-menage-domicile" },
  { Icon: Baby, label: "Baby-sitters", href: "/logiciel-reservation-baby-sitter" },
  { Icon: School, label: "Crèches", href: "/logiciel-reservation-creche" },
  { Icon: Dog, label: "Pet sitters", href: "/logiciel-reservation-pet-sitting" },
  { Icon: Leaf, label: "Bien-être", href: "/logiciel-rendez-vous-massage" },
  { Icon: Dumbbell, label: "Coachs sportifs", href: "/logiciel-rendez-vous-coach-sportif" },
  { Icon: Compass, label: "Coachs", href: "/secteurs#coaching" },
  { Icon: KeyRound, label: "Immobilier", href: "/logiciel-rendez-vous-agence-immobiliere" },
  { Icon: Truck, label: "Déménagement", href: "/logiciel-rendez-vous-demenageur" },
  { Icon: Sparkles, label: "Indépendants et services", href: "/secteurs#independants" },
];

/** Pages clés, liées depuis l'accueil (visiteurs et moteurs de recherche). */
const EXPLORE = [
  ["À propos de Veanio", "/a-propos"],
  ["Le SMS après un appel manqué", "/sms-appel-manque"],
  ["La prise de rendez-vous en ligne", "/logiciel-prise-de-rendez-vous"],
  ["L'assistant vocal", "/assistant"],
  ["Le planning de l'équipe", "/logiciel-planning-equipe"],
  ["Le fichier clients", "/logiciel-gestion-clients"],
  ["La carte de fidélité digitale", "/carte-de-fidelite-digitale"],
  ["Veanio ou Planity ?", "/alternative-planity"],
  ["Tous les tarifs", "/tarifs"],
] as const;

export default function Home() {
  return (
    <>
      <JsonLd data={graph(organization, website, software)} />
      <Ouverture />
      {/* Suspense : chaque scène devient interactive à son tour, au lieu de figer la page d'un seul tenant au chargement. */}
      <Suspense><Appels /></Suspense>
      <Suspense><Planning /></Suspense>
      <Suspense><Clients /></Suspense>
      <Suspense><Automatisations /></Suspense>

      <Section tone="night" title={<>Vous parlez. <span className="text-signal">Veanio s&apos;en occupe.</span></>} intro="Votre secrétaire digitale prépare vos rendez-vous et vos messages, et vous signale ce qui vous échappe. Touchez une phrase pour essayer.">
        <Suspense><Brain /></Suspense>
        <LineButton href="/assistant" night className="mt-8 max-sm:w-full">Découvrir l&apos;assistant</LineButton>
      </Section>

      <Suspense><Promesse /></Suspense>
      <Offre />

      <section className="cadre grid items-center gap-12 pb-20 md:pb-28 lg:grid-cols-[minmax(0,21fr)_minmax(0,13fr)]" aria-labelledby="titre-demarrer">
        <div>
          <h2 id="titre-demarrer" className="titre text-[2.3rem] md:text-6xl">Prêt en dix minutes.</h2>
          <ol className="mt-10 max-w-xl">
            {STEPS.map(([t, d, href], i) => (
              <li key={t} className="relative grid grid-cols-[2.75rem_1fr] gap-4 pb-9 last:pb-0">
                {i < STEPS.length - 1 && <span aria-hidden className="absolute bottom-0 left-[21px] top-11 w-0.5 bg-signal" />}
                <span className="tabular grid h-11 w-11 place-items-center rounded-full bg-signal font-bold">{i + 1}</span>
                <div className="pt-1.5"><p className="text-xl font-semibold text-ink"><Link href={href} prefetch={false} data-zoom="^li" className="lien-carte">{t}</Link></p><p className="mt-1.5 text-ink-muted">{d}</p></div>
              </li>
            ))}
          </ol>
        </div>
        <div><Suspense><HeroVideo /></Suspense><p className="mt-4 text-center text-sm text-ink-muted">Veanio en 45 secondes</p></div>
      </section>

      <nav aria-label="Par métier">
        <Marquee className="border-y border-line py-5">
          {SECTORS.map(({ Icon, label, href }) => (
            <Link key={href} href={href} className="flex shrink-0 items-center gap-2.5 rounded-full bg-surface px-5 py-3 font-medium text-ink transition-colors hover:bg-sunken">
              <Icon aria-hidden className="h-4 w-4 text-signal" strokeWidth={1.75} />{label}
            </Link>
          ))}
        </Marquee>
      </nav>

      <Section title="Vous vous demandez sûrement…">
        <Suspense><FaqTabs groups={FAQ.filter((g) => ["Fonctionnement", "Appels manqués et SMS", "Avec Planity", "Abonnement"].includes(g.group))} /></Suspense>
        <Link href="/faq" className="link-grow mt-6 inline-block font-medium text-ink">Toutes les questions</Link>
      </Section>

      <Section title="Qu'est-ce que Veanio ?" intro={DEFINITION} className="border-t border-line">
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,21fr)_minmax(0,13fr)] lg:gap-16">
          <dl className="divide-y divide-line border-y border-line">
            {FACTS.filter(([k]) => ["Pour qui", "Prix", "Essai gratuit", "Commission", "Données"].includes(k)).map(([k, v]) => (
              <div key={k} className="grid gap-1 py-4 sm:grid-cols-[144px_1fr] sm:gap-6"><dt className="font-semibold text-ink">{k}</dt><dd className="text-ink-muted">{v}</dd></div>
            ))}
          </dl>
          <nav aria-label="Découvrir Veanio">
            <p className="font-semibold text-ink">Pour aller plus loin</p>
            <ul className="mt-3">
              {EXPLORE.map(([label, href]) => (
                <li key={href} className="border-b border-line">
                  <Link href={href} className="group flex min-h-12 items-center justify-between gap-4 py-2 text-ink">{label}<ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-signal-strong transition-transform group-hover:translate-x-1" /></Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="mt-16 flex flex-col gap-4 rounded-card border border-line bg-surface p-6 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-semibold text-ink">Vous êtes un particulier ?</p>
            <p className="mt-1 text-ink-muted">Trouvez un coiffeur, une prothésiste ongulaire, un artisan ou un garage disponible près de chez vous.</p>
          </div>
          <OpenSearch label="Trouver un professionnel" size="lg" className="md:w-[300px]" />
        </div>
      </Section>

      <section className="night border-t border-line">
        <div className="cadre py-20 md:py-28">
          <h2 className="titre max-w-4xl text-[2.5rem] md:text-7xl">Le prochain appel manqué ne sera pas perdu.</h2>
          <div className="actions items-center">
            <Cta href="/inscription" className="max-sm:w-full">Essayer gratuitement</Cta>
            <LineButton href="/demo" night className="max-sm:w-full">Lancer la démonstration</LineButton>
            <Link href="/contact" className="inline-flex min-h-11 items-center px-3 font-medium text-ink underline decoration-white/40 underline-offset-4 hover:decoration-white">Nous contacter</Link>
          </div>
        </div>
      </section>
    </>
  );
}
