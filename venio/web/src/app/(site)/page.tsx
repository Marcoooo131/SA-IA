import { ArrowRight, Baby, CalendarCheck, Car, CreditCard, Dog, Gem, Gift, Hammer, KeyRound, Link2, School, Scissors, Search, Smartphone, Sparkles, SprayCan, Star, Truck, Users } from "lucide-react";
import Link from "next/link";
import { JsonLd } from "@/components/seo/JsonLd";
import { AdPlayer } from "@/components/site/AdPlayer";
import { SITE, SITE_DESCRIPTION } from "@/lib/site";
import { FaqTabs, Marquee, SpotlightGrid } from "@/components/site/home/Extras";
import { DayPreview } from "@/components/site/home/DayPreview";
import { HeroVideo } from "@/components/site/home/HeroVideo";
import { Clip } from "@/components/site/home/Stage";
import { MetierExplorer } from "@/components/site/home/MetierExplorer";
import { MissedCallsSimulator } from "@/components/site/home/MissedCallsSimulator";
import { TryPhone } from "@/components/site/home/TryPhone";
import { Scenes } from "@/components/site/home/Scenes";
import { Reveal, RotatingWord } from "@/components/site/Motion";
import { FAQ } from "@/content/faq";
import { SOCIALS, Section } from "@/components/site/SiteChrome";
import { buttonClass, cx } from "@/components/ui";

const STEPS = [
  ["Créez votre page", "Vos prestations, vos horaires, vos photos. Comptez dix minutes, avec un aperçu en direct."],
  ["Branchez votre téléphone", "Les appels sans réponse sont renvoyés vers Veanio. Vous gardez votre numéro, rien à installer."],
  ["Recevez vos rendez-vous", "Dans l'appli et par notification, avec confirmation et rappel envoyés pour vous."],
] as const;

const BENTO: { Icon: typeof Star; title: string; text: string; href: string; wide?: boolean }[] = [
  { Icon: Gift, title: "Fidélité dans Google Wallet", text: "Tampons ou cagnotte, scan à la caisse, relance SMS des clients qui ne reviennent pas.", href: "/fonctionnalites", wide: true },
  { Icon: CreditCard, title: "Acomptes en ligne", text: "Un acompte par carte à la réservation. Fini les absences gratuites.", href: "/fonctionnalites#acomptes" },
  { Icon: Star, title: "Avis vérifiés", text: "Seuls les clients venus peuvent noter. Votre note s'affiche sur votre page.", href: "/fonctionnalites#avis" },
  { Icon: Users, title: "Fiches clients", text: "Historique, notes privées, liste d'attente qui remplit les créneaux annulés.", href: "/fonctionnalites#clients" },
  { Icon: Smartphone, title: "Appli Android", text: "Agenda, demandes, appel ou SMS en un geste, scanner de cartes.", href: "/application" },
  { Icon: Link2, title: "Déjà sur Planity ?", text: "Gardez Planity pour vos réservations : Veanio ajoute la fidélité, les SMS et les avis.", href: "/faq", wide: true },
  { Icon: Search, title: "Annuaire Veanio", text: "Les particuliers vous trouvent par métier et par ville, et réservent.", href: "/trouver" },
];

const SECTORS = [
  { Icon: Hammer, label: "Artisans du bâtiment", href: "/secteurs#artisans" },
  { Icon: Car, label: "Garages", href: "/secteurs#garages" },
  { Icon: Scissors, label: "Coiffeurs", href: "/secteurs#coiffure" },
  { Icon: Gem, label: "Prothésistes ongulaires", href: "/secteurs#ongles" },
  { Icon: SprayCan, label: "Ménage à domicile", href: "/secteurs#menage" },
  { Icon: Baby, label: "Baby-sitters", href: "/secteurs#garde-enfants" },
  { Icon: School, label: "Crèches", href: "/secteurs#creche" },
  { Icon: Dog, label: "Pet sitters", href: "/secteurs#pet-sitting" },
  { Icon: KeyRound, label: "Immobilier", href: "/secteurs#immobilier" },
  { Icon: Truck, label: "Déménagement", href: "/secteurs#demenagement" },
  { Icon: Sparkles, label: "Indépendants et services", href: "/secteurs#independants" },
];

const LD = [
  { "@context": "https://schema.org", "@type": "Organization", name: "Veanio", url: SITE, logo: `${SITE}/icons/icon-512.png`, sameAs: SOCIALS.map((s) => s.href) },
  { "@context": "https://schema.org", "@type": "WebSite", name: "Veanio", url: SITE, inLanguage: "fr-FR",
    potentialAction: { "@type": "SearchAction", target: `${SITE}/trouver?nom={search_term_string}`, "query-input": "required name=search_term_string" } },
  { "@context": "https://schema.org", "@type": "SoftwareApplication", name: "Veanio", applicationCategory: "BusinessApplication",
    operatingSystem: "Web", url: SITE, description: SITE_DESCRIPTION, inLanguage: "fr-FR",
    offers: { "@type": "Offer", price: "39.00", priceCurrency: "EUR", category: "subscription" } },
  { "@context": "https://schema.org", "@type": "VideoObject", name: "Veanio : un appel manqué ne doit plus devenir un client perdu", inLanguage: "fr-FR",
    description: "En 45 secondes : l'appel manqué, le SMS automatique, la réservation en ligne et l'agenda qui se remplit.", uploadDate: "2026-12-22T15:00:00+01:00", duration: "PT45S",
    thumbnailUrl: `${SITE}/video/veanio-pub.jpg`, contentUrl: `${SITE}/video/veanio-pub.mp4` },
];

export default function Home() {
  return (
    <>
      <JsonLd data={LD} />
      <Link href="/fonctionnalites" className="group block bg-ink px-5 py-2.5 text-center text-sm text-white/85 transition-colors hover:text-white">
        <span className="mr-2 rounded-full bg-signal px-2 py-0.5 text-xs font-semibold text-ink">Nouveau</span>
        Carte de fidélité dans Google Wallet et relances SMS automatiques
        <ArrowRight aria-hidden className="ml-1.5 inline h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
      </Link>

      <div data-tilt-zone className="night overflow-hidden text-white">
        <div className="dive mx-auto grid max-w-6xl items-center gap-12 px-5 pb-14 pt-12 md:py-20 lg:grid-cols-[1.25fr_1fr]">
          <div className="stagger">
            <p className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-sm text-white/80">
              <span aria-hidden className="pulse-ring h-1.5 w-1.5 rounded-full bg-signal" />Pour les{" "}
              <RotatingWord words={["artisans", "coiffeurs", "prothésistes ongulaires", "garages", "déménageurs", "indépendants"]} className="font-semibold text-white" />
            </p>
            <h1 className="caps text-[2.375rem] md:text-6xl">
              Le secrétariat de vos rendez-vous, <span className="text-signal">sans embaucher de secrétaire.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-white/80 md:text-xl">
              Vous êtes sur un chantier ou en pleine coupe, et le téléphone sonne. Veanio envoie votre lien à l&apos;appelant,
              prend le rendez-vous, le confirme et le rappelle la veille.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/inscription" className={buttonClass("secondary", "lg", "!border-signal !bg-signal font-semibold hover:!bg-[#ffa044]")}>Essai gratuit 14 jours<ArrowRight aria-hidden className="h-4 w-4" /></Link>
              <Link href="/demo" className="press inline-flex h-[52px] items-center rounded-control border border-white/30 px-5 font-medium text-white transition-colors hover:bg-white/10">Voir la démo</Link>
            </div>
            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-white/70">
              {["Sans carte bancaire", "Sans engagement", "39\u00a0€ par mois, tout compris", "Fait en France"].map((t) => (
                <li key={t} className="flex items-center gap-1.5"><span aria-hidden className="h-1 w-1 rounded-full bg-signal" />{t}</li>
              ))}
            </ul>
          </div>
          <HeroVideo />
        </div>
      </div>

      <Marquee className="border-y border-line bg-surface py-4">
        {SECTORS.map(({ Icon, label, href }) => (
          <Link key={href} href={href} className="flex shrink-0 items-center gap-2 rounded-full border border-line bg-paper px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-ink/40">
            <Icon aria-hidden className="h-4 w-4 text-signal-strong" strokeWidth={1.75} />{label}
          </Link>
        ))}
      </Marquee>

      <TryPhone />

      <Section eyebrow="Une journée avec Veanio" title="Ce qui se passe pendant que vous travaillez.">
        <Scenes />
      </Section>

      <Section tone="surface" eyebrow="De votre côté" title="Toute la journée tient sur un fil."
        intro="C'est l'accueil de votre espace. Chaque anneau est un rendez-vous, le point orange avance avec l'heure, et ce qui se passe s'annonce tout seul.">
        <DayPreview />
      </Section>

      <Section tone="night" title={<>Combien de clients <span className="text-[#ff4d68]">vous passent sous le nez&nbsp;?</span></>}
        intro="Déplacez les curseurs avec vos propres chiffres : les dominos tombent.">
        <MissedCallsSimulator />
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
          <div className="overflow-hidden rounded-frame bg-[#140d08] drift"><Clip name="agenda" ratio="900 / 1030" label="Un agenda en relief se remplit de rendez-vous, un par un" /></div>
        </div>
      </Section>

      <Section tone="night" title={<>La présentation complète, <span className="text-signal">écran par écran.</span></>}
        intro="Et trois films d'une minute pour un artisan, un salon de coiffure ou une prothésiste ongulaire.">
        <Reveal><AdPlayer /></Reveal>
      </Section>

      <Section tone="surface" eyebrow="Pour être clair" title="Ce qu'une secrétaire ferait pour vos rendez-vous, Veanio le fait seul.">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-card border border-line bg-paper p-6">
            <p className="font-semibold text-ink">Ce que Veanio fait à votre place</p>
            <ul className="mt-4 space-y-3 text-ink-muted">
              {[
                "Recontacter par SMS l'appelant que vous n'avez pas pu prendre",
                "Poser les questions du métier et récupérer photos et adresse",
                "Proposer uniquement des créneaux libres dans votre agenda",
                "Confirmer le rendez-vous et le rappeler la veille",
                "Gérer les reports et les annulations sans vous déranger",
              ].map((t) => <li key={t} className="flex gap-3"><CalendarCheck aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-signal-strong" strokeWidth={1.75} />{t}</li>)}
            </ul>
          </div>
          <div className="rounded-card border border-line p-6">
            <p className="font-semibold text-ink">Ce qu&apos;il ne fait pas</p>
            <ul className="mt-4 space-y-3 text-ink-muted">
              {[
                "Il ne répond pas au téléphone de vive voix : il recontacte par SMS",
                "Il ne rédige ni vos devis ni vos factures",
                "Il ne remplace pas votre relation avec le client : vous décidez de tout",
              ].map((t) => <li key={t} className="flex gap-3"><span aria-hidden className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-subtle" />{t}</li>)}
            </ul>
            <p className="mt-6 text-sm text-ink-subtle">
              À titre de repère, une secrétaire à mi-temps payée au SMIC coûte près de 1 000 € par mois à l&apos;employeur.
            </p>
          </div>
        </div>
      </Section>

      <Section eyebrow="Et aussi" title="Tout ce qu'il faut, rien de compliqué.">
        <div className="night mb-4 grid items-center overflow-hidden rounded-frame text-white md:grid-cols-[1fr_1.1fr]">
          <div className="p-6 pb-2 md:p-10">
            <p className="caps text-[1.75rem] md:text-4xl">Moins d&apos;opportunités perdues. <span className="text-signal">Plus de suivi.</span></p>
            <p className="mt-4 text-white/80">Les appels, les demandes, l&apos;agenda, les clients et leur suivi : tout est dans le même outil.</p>
          </div>
          <Clip name="telephone" ratio="900 / 974" className="clip-edge" label="Un téléphone s'ouvre en couches : appels, demandes, agenda, clients, suivi" />
        </div>
        <SpotlightGrid className="grid gap-4 md:grid-cols-3">
          {BENTO.map(({ Icon, title, text, href, wide }, i) => (
            <Reveal key={title} delay={i * 80} className={cx(wide && "md:col-span-2")}>
              <Link href={href} data-spot className="flex h-full flex-col rounded-frame border border-line bg-surface p-6">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-sunken"><Icon aria-hidden className="h-5 w-5 text-ink" strokeWidth={1.75} /></span>
                <span className="mt-5 text-lg font-semibold text-ink">{title}</span>
                <span className="mt-1.5 text-ink-muted">{text}</span>
              </Link>
            </Reveal>
          ))}
        </SpotlightGrid>
      </Section>

      <Section tone="surface" eyebrow="Des parcours par métier" title={"Quel est votre métier\u00a0?"}
        intro="Touchez le vôtre pour voir les questions posées à vos clients avant le rendez-vous. Tout est modifiable.">
        <MetierExplorer />
        <div className="mt-10 flex flex-col gap-4 rounded-card border border-line bg-paper p-6 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-semibold text-ink">Vous êtes un particulier ?</p>
            <p className="mt-1 text-ink-muted">Trouvez un coiffeur, une prothésiste ongulaire, un artisan ou un garage disponible près de chez vous.</p>
          </div>
          <Link href="/trouver" className={buttonClass("secondary", "lg")}><Search aria-hidden className="h-4 w-4" />Trouver un professionnel</Link>
        </div>
      </Section>

      <Section eyebrow="Questions fréquentes" title="Vous vous demandez sûrement…">
        <FaqTabs groups={FAQ.filter((g) => ["Fonctionnement", "Appels manqués et SMS", "Avec Planity", "Abonnement"].includes(g.group))} />
        <Link href="/faq" className="link-grow mt-6 inline-block font-medium text-ink">Toutes les questions</Link>
      </Section>

      <section className="overflow-hidden bg-black text-white">
        <div className="mx-auto grid max-w-6xl items-center gap-x-12 px-5 pb-16 pt-6 md:py-16 lg:grid-cols-[1fr_1.1fr]">
          <Clip name="logo" ratio="1 / 1" className="clip-fade mx-auto max-w-[460px]" label="Des éclats rouges se rassemblent et forment le logo Veanio" />
          <div>
            <h2 className="caps text-[2rem] md:text-5xl">Un appel manqué ne doit plus devenir <span className="text-signal">un client perdu.</span></h2>
            <p className="mt-5 max-w-xl text-lg text-white/80">La démonstration rejoue un appel manqué, le SMS, la réservation et son arrivée dans l&apos;espace entreprise. Données fictives, rien n&apos;est envoyé.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/inscription" className={buttonClass("secondary", "lg", "!border-signal !bg-signal font-semibold hover:!bg-[#ffa044]")}>Essai gratuit 14 jours<ArrowRight aria-hidden className="h-4 w-4" /></Link>
              <Link href="/demo" className="press inline-flex h-[52px] items-center rounded-control border border-white/30 px-5 font-medium text-white transition-colors hover:bg-white/10">Lancer la démonstration</Link>
              <Link href="/contact" className="press inline-flex h-[52px] items-center rounded-control border border-white/30 px-5 font-medium text-white transition-colors hover:bg-white/10">Nous contacter</Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
