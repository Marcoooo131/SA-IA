import { Brain } from "@/components/site/assistant/Brain";
import { ArrowRight, Baby, Car, Compass, Dog, Dumbbell, Gem, Hammer, KeyRound, Leaf, School, Scissors, Sparkles, SprayCan, Truck } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { JsonLd } from "@/components/seo/JsonLd";
import { graph, organization, software, website } from "@/lib/schema";
import { Cta, LineButton } from "@/components/site/Cta";
import { DayArc } from "@/components/site/home/DayArc";
import { FaqTabs, Marquee } from "@/components/site/home/Extras";
import { HeroThread } from "@/components/site/home/HeroThread";
import { HeroVideo } from "@/components/site/home/HeroVideo";
import { Clip } from "@/components/site/home/Stage";
import { MissedCallsSimulator } from "@/components/site/home/MissedCallsSimulator";
import { Plates } from "@/components/site/home/Plates";
import { OpenSearch } from "@/components/motion/gestes";
import { TryPhone } from "@/components/site/home/TryPhone";
import { RotatingWord } from "@/components/site/Motion";
import { FAQ } from "@/content/faq";
import { DEFINITION, FACTS } from "@/content/veanio";
import { Section } from "@/components/site/SiteChrome";

const STEPS = [
  ["Créez votre page", "Vos prestations, vos horaires, vos photos. Comptez dix minutes, avec un aperçu en direct."],
  ["Installez l'application", "Vous ne décrochez pas ? Elle envoie le SMS à votre place, depuis votre numéro (Android). Sur iPhone, vos appels sont renvoyés vers Veanio."],
  ["Recevez vos rendez-vous", "Dans l'appli et par notification, avec confirmation et rappel envoyés pour vous."],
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
  { Icon: Leaf, label: "Bien-être", href: "/secteurs#bien-etre" },
  { Icon: Dumbbell, label: "Coachs sportifs", href: "/secteurs#sport" },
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
      <Link href="/assistant" className="group block bg-ink px-5 py-2.5 text-center text-sm text-white/85 transition-colors hover:text-white">
        <span className="mr-2 rounded-full bg-signal px-2 py-0.5 text-xs font-semibold text-ink">Nouveau</span>
        Parlez à Veanio, il s'en occupe
        <ArrowRight aria-hidden className="ml-1.5 inline h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
      </Link>

      <div data-tilt-zone className="night overflow-hidden text-white">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-x-12 gap-y-10 px-5 pb-14 pt-12 md:pb-16 md:pt-16 lg:grid-cols-[minmax(0,21fr)_minmax(0,13fr)]">
          <div className="stagger">
            <p className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-sm text-white/80">
              <span aria-hidden className="pulse-ring h-1.5 w-1.5 rounded-full bg-signal" />Pour les{" "}
              <RotatingWord words={["artisans", "coiffeurs", "prothésistes ongulaires", "garages", "déménageurs", "indépendants"]} className="font-semibold text-white" />
            </p>
            <h1 className="caps text-[2.375rem] md:text-6xl">
              Veanio, le secrétariat de vos <span className="whitespace-nowrap">rendez-vous,</span> <span className="text-signal">sans embaucher de secrétaire.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-white/80 md:text-xl">
              Un appel que vous n&apos;avez pas pu prendre ? Votre client reçoit un SMS avec votre lien et choisit son créneau tout seul.
              Vous retrouvez le rendez-vous dans l&apos;appli, confirmé, puis rappelé la veille.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Cta href="/inscription" className="max-sm:w-full">Essai gratuit</Cta>
              <LineButton href="/demo" night className="max-sm:w-full">Voir la démo</LineButton>
            </div>
            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-white/70">
              {["14\u00a0jours sans carte bancaire", "Sans engagement", "39\u00a0€ par mois, 100\u00a0SMS inclus", "Fait en France"].map((t) => (
                <li key={t} className="flex items-center gap-1.5"><span aria-hidden className="h-1 w-1 rounded-full bg-signal" />{t}</li>
              ))}
            </ul>
          </div>
          <div className="max-lg:order-last lg:[--video:276px]"><Suspense><HeroVideo /></Suspense></div>
          <div className="min-w-0 lg:col-span-2 lg:mt-2"><Suspense><HeroThread /></Suspense></div>
        </div>
      </div>

      <Marquee className="border-y border-line bg-surface py-4">
        {SECTORS.map(({ Icon, label, href }) => (
          <Link key={href} href={href} className="flex shrink-0 items-center gap-2 rounded-full border border-line bg-paper px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-ink/40">
            <Icon aria-hidden className="h-4 w-4 text-signal-strong" strokeWidth={1.75} />{label}
          </Link>
        ))}
      </Marquee>

      {/* Suspense : chaque bloc animé devient interactif à son tour, au lieu de figer la page d'un seul tenant au chargement. */}
      <Suspense><TryPhone /></Suspense>

      <Section tone="night" className="border-t border-white/12" title={<>Vous parlez. <span className="text-signal">Veanio s&apos;en occupe.</span></>} intro="Votre secrétaire digitale prépare vos rendez-vous et vos messages, et vous signale ce qui vous échappe. Touchez une phrase pour essayer.">
        <Suspense><Brain /></Suspense>
        <LineButton href="/assistant" night className="mt-8 max-sm:w-full">Découvrir l&apos;assistant</LineButton>
      </Section>

      <Suspense><DayArc /></Suspense>

      <Section tone="night" title={<>Combien de clients <span className="text-signal">vous passent sous le nez&nbsp;?</span></>}
        intro="Déplacez les curseurs avec vos propres chiffres : les dominos tombent.">
        <Suspense><MissedCallsSimulator /></Suspense>
      </Section>

      <Section eyebrow="Mise en route" title="Prêt en dix minutes.">
        <div className="grid items-center gap-10 lg:grid-cols-[1fr_1fr] lg:gap-16">
          <ol>
            {STEPS.map(([t, d], i) => (
              <li key={t} className="relative grid grid-cols-[2.75rem_1fr] gap-4 pb-9 last:pb-0">
                {i < STEPS.length - 1 && <span aria-hidden className="absolute bottom-0 left-[21px] top-11 w-0.5 bg-signal" />}
                <span className="tabular grid h-11 w-11 place-items-center rounded-full bg-signal font-bold text-ink">{i + 1}</span>
                <div className="pt-1.5"><p className="text-xl font-semibold text-ink">{t}</p><p className="mt-1.5 text-ink-muted">{d}</p></div>
              </li>
            ))}
          </ol>
          <div className="overflow-hidden rounded-frame bg-[#140d08]"><Clip name="agenda" ratio="900 / 1030" label="Un agenda en relief se remplit de rendez-vous, un par un" /></div>
        </div>
      </Section>

      <Section tone="night" title={<>Moins d&apos;opportunités perdues. <span className="text-signal">Plus de suivi.</span></>}
        intro="Les appels, les demandes, l'agenda, les clients et leur suivi : tout est dans le même outil.">
        <Suspense><Plates /></Suspense>
      </Section>

      <Section eyebrow="En bref" title="Qu'est-ce que Veanio ?" intro={DEFINITION}>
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
      </Section>

      <Section tone="surface" eyebrow="Questions fréquentes" title="Vous vous demandez sûrement…">
        <Suspense><FaqTabs groups={FAQ.filter((g) => ["Fonctionnement", "Appels manqués et SMS", "Avec Planity", "Abonnement"].includes(g.group))} /></Suspense>
        <Link href="/faq" className="link-grow mt-6 inline-block font-medium text-ink">Toutes les questions</Link>
        <div className="mt-10 flex flex-col gap-4 rounded-card border border-line bg-paper p-6 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-semibold text-ink">Vous êtes un particulier ?</p>
            <p className="mt-1 text-ink-muted">Trouvez un coiffeur, une prothésiste ongulaire, un artisan ou un garage disponible près de chez vous.</p>
          </div>
          <OpenSearch label="Trouver un professionnel" size="lg" className="md:w-[300px]" />
        </div>
      </Section>

      <section className="night overflow-hidden text-white">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-24">
          <h2 className="caps max-w-4xl text-[2.25rem] md:text-6xl">Un appel manqué ne doit plus devenir un client perdu.</h2>
          <p className="mt-5 max-w-xl text-lg text-white/80">Essayez sans carte bancaire. La démonstration, elle, rejoue tout le parcours avec des données fictives.</p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Cta href="/inscription" className="max-sm:w-full">Essai gratuit</Cta>
            <Link href="/demo" className="inline-flex min-h-11 items-center font-semibold underline decoration-white/40 underline-offset-4 hover:decoration-white">Lancer la démonstration</Link>
            <Link href="/contact" className="inline-flex min-h-11 items-center font-semibold underline decoration-white/40 underline-offset-4 hover:decoration-white">Nous contacter</Link>
          </div>
        </div>
      </section>
    </>
  );
}
