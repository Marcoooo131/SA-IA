import { Check, Minus } from "lucide-react";
import Link from "next/link";
import { JsonLd } from "@/components/seo/JsonLd";
import { AdPlayer } from "@/components/site/AdPlayer";
import { CallToAction, Faq, PhoneScreen, Screen, Section } from "@/components/site/SiteChrome";
import { LoyaltyCard } from "@/components/site/LoyaltyCard";
import { DayMoments } from "@/components/site/home/DayMoments";
import { HeroDay } from "@/components/site/home/HeroDay";
import { MetierPicker } from "@/components/site/home/MetierPicker";
import { Reveal } from "@/components/site/Motion";
import { buttonClass } from "@/components/ui";
import { SOCIALS } from "@/content/nav";
import { FAQ } from "@/content/faq";
import { PRICE } from "@/lib/pricing";
import { SITE, SITE_DESCRIPTION } from "@/lib/site";

const STEPS = [
  ["Créez votre page", "Choisissez votre métier : les questions et les prestations sont déjà là. Ajoutez vos horaires, vos prix et vos photos."],
  ["Renvoyez vos appels sans réponse", "Un code à composer sur votre téléphone, une seule fois. Vous gardez votre numéro et il n'y a rien à installer."],
  ["Continuez à travailler", "Les rendez-vous arrivent dans votre agenda, avec une notification. Veanio les confirme et les rappelle."],
] as const;

const ALSO: [string, string, string][] = [
  ["Carte de fidélité", "Tampons ou cagnotte, dans Google Wallet. Vous scannez la carte à la caisse, Veanio relance ceux qui ne reviennent pas.", "/fonctionnalites#fidelite"],
  ["Acomptes en ligne", "Un paiement par carte à la réservation, versé sur votre compte. Veanio ne prend aucune commission.", "/fonctionnalites#acomptes"],
  ["Avis vérifiés", "Seuls les clients venus peuvent noter. La note s'affiche sur votre page et dans l'annuaire.", "/fonctionnalites#avis"],
  ["Équipe", "Un accès pour chaque salarié, et chaque rendez-vous attribué à la bonne personne.", "/fonctionnalites#equipe"],
  ["Avec Planity", "Gardez Planity pour vos réservations. Veanio ajoute la fidélité, les SMS et les avis.", "/fonctionnalites#planity"],
];

const DOES = [
  "Recontacter par SMS l'appelant que vous n'avez pas pu prendre",
  "Poser les questions du métier, récupérer les photos et l'adresse",
  "Proposer uniquement les créneaux libres de votre agenda",
  "Confirmer le rendez-vous et le rappeler la veille",
  "Gérer les reports et les annulations sans vous déranger",
];
const DOES_NOT = [
  "Il ne répond pas de vive voix : il recontacte par SMS",
  "Il ne rédige ni vos devis ni vos factures",
  "Il ne décide pas à votre place : vous gardez la main sur tout",
];

const HOME_FAQ = ["Mes clients doivent-ils créer un compte ?", "Comment Veanio sait-il qu'un appel n'a pas été pris ?", "Un prospect peut-il recevoir plusieurs SMS ?",
  "J'utilise déjà Planity : Veanio sert à quoi ?", "Y a-t-il un engagement ?", "Où sont hébergées les données ?"];
const QUESTIONS = FAQ.flatMap((g) => g.items).filter(([q]) => HOME_FAQ.includes(q)).sort((a, b) => HOME_FAQ.indexOf(a[0]) - HOME_FAQ.indexOf(b[0]));

const LD = [
  { "@context": "https://schema.org", "@type": "Organization", name: "Veanio", url: SITE, logo: `${SITE}/icons/icon-512.png`, sameAs: SOCIALS.map((s) => s.href) },
  { "@context": "https://schema.org", "@type": "WebSite", name: "Veanio", url: SITE, inLanguage: "fr-FR",
    potentialAction: { "@type": "SearchAction", target: `${SITE}/trouver?nom={search_term_string}`, "query-input": "required name=search_term_string" } },
  { "@context": "https://schema.org", "@type": "SoftwareApplication", name: "Veanio", applicationCategory: "BusinessApplication",
    operatingSystem: "Web", url: SITE, description: SITE_DESCRIPTION, inLanguage: "fr-FR",
    offers: { "@type": "Offer", price: "39.00", priceCurrency: "EUR", category: "subscription" } },
];

export default function Home() {
  return (
    <>
      <JsonLd data={LD} />
      {/* Texte à gauche, aligné sur la grille ; la scène va jusqu'au bord droit de l'écran. */}
      <div className="grid lg:min-h-[min(720px,calc(100dvh-4rem))] lg:grid-cols-2">
        <div className="flex items-center px-5 pb-10 pt-8 md:px-8 md:py-16 lg:pl-[max(2rem,calc((100vw-1240px)/2+2rem))] lg:pr-14">
          <div>
            <h1 className="t-h1">Vous travaillez. Veanio prend vos rendez-vous.</h1>
            <p className="t-lead mt-5 max-w-lg">
              Vous ne pouvez pas décrocher&nbsp;? L&apos;appelant reçoit un SMS avec votre lien, choisit un créneau libre et réserve seul.
              Le secrétariat de vos rendez-vous, sans embaucher de secrétaire.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/inscription" className={buttonClass("primary", "lg")}>Créer ma page gratuitement</Link>
              <Link href="/demo" className={buttonClass("secondary", "lg")}>Tester la démo en 2 minutes</Link>
            </div>
            <p className="mt-5 text-[15px] text-ink-muted">14 jours d&apos;essai sans carte bancaire, puis 39&nbsp;€ par mois sans engagement.</p>
          </div>
        </div>
        <HeroDay />
      </div>

      <Section title="Ce qui se passe pendant que vous travaillez."
        intro="Une journée ordinaire dans un salon. La même chose vaut pour un plombier sur un chantier ou un garage en plein service.">
        <DayMoments />
      </Section>

      <Section id="metiers" tone="mist" title="Quel est votre métier ?"
        intro="Un plombier et une prothésiste ongulaire n'ont pas besoin des mêmes informations. Chaque métier a son modèle, que vous modifiez comme vous voulez.">
        <MetierPicker />
        <p className="mt-10 text-ink-muted">Vous êtes un particulier et vous cherchez un professionnel ? <Link href="/trouver" className="link">Trouvez un pro disponible près de chez vous</Link></p>
      </Section>

      <section className="overflow-hidden bg-ink text-white">
        <div className="wrap grid items-center gap-10 py-16 md:py-24 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-14">
          <div>
            <h2 className="t-h2 text-white">Toute votre journée sur un seul écran.</h2>
            <p className="t-lead mt-4 text-white/75">Les rendez-vous de chacun, les demandes à traiter, les appels récupérés. Sur ordinateur, sur le téléphone ou dans l&apos;application Android.</p>
            <Link href="/fonctionnalites" className="mt-6 inline-block font-medium text-white underline decoration-signal decoration-2 underline-offset-4 hover:decoration-4">Parcourir les fonctionnalités</Link>
          </div>
          <Reveal className="lg:-mr-24 xl:-mr-32">
            <Screen src="app-agenda" alt="Agenda de la semaine dans l'espace professionnel Veanio (données de démonstration)" className="border-white/20 max-md:hidden" />
            <PhoneScreen src="mobile-app" alt="Agenda du jour dans la version mobile de Veanio (données de démonstration)" tone="signal" className="md:hidden" />
          </Reveal>
        </div>
      </section>

      <Section title="En place en une dizaine de minutes." side>
        <ol className="relative">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="relative grid grid-cols-[40px_1fr] gap-5 pb-9 last:pb-0">
              {i < STEPS.length - 1 && <span aria-hidden className="absolute bottom-0 left-[19px] top-10 w-[2.5px] bg-ink" />}
              <span className={`tabular grid h-10 w-10 place-items-center rounded-full border-[2.5px] border-ink font-semibold text-ink ${i === 0 ? "bg-signal" : "bg-surface"}`}>{i + 1}</span>
              <div className="pt-1.5"><h3 className="t-h3">{t}</h3><p className="mt-2 max-w-lg text-ink-muted">{d}</p></div>
            </li>
          ))}
        </ol>
      </Section>

      <Section tone="mist" title="Tout le reste est déjà compris.">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <LoyaltyCard />
          <ul className="divide-y divide-line-strong border-y border-line-strong">
            {ALSO.map(([t, d, href]) => (
              <li key={t}><Link href={href} className="group grid gap-x-8 gap-y-1 py-5 sm:grid-cols-[11rem_1fr]">
                <span className="font-display text-lg font-semibold tracking-tight text-ink underline decoration-transparent decoration-2 underline-offset-4 transition-colors group-hover:decoration-signal">{t}</span>
                <span className="text-ink-muted">{d}</span>
              </Link></li>
            ))}
          </ul>
        </div>
      </Section>

      <Section title="Ce que Veanio fait, et ce qu'il ne fait pas.">
        <div className="grid gap-x-16 gap-y-10 md:grid-cols-2">
          <div>
            <h3 className="border-b-[2.5px] border-ink pb-3 font-semibold text-ink">À votre place</h3>
            <ul className="divide-y divide-line">{DOES.map((t) => <li key={t} className="flex gap-3 py-3.5 text-ink"><Check aria-hidden className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={2.25} />{t}</li>)}</ul>
          </div>
          <div>
            <h3 className="border-b-[2.5px] border-line-strong pb-3 font-semibold text-ink">Pas à votre place</h3>
            <ul className="divide-y divide-line">{DOES_NOT.map((t) => <li key={t} className="flex gap-3 py-3.5 text-ink-muted"><Minus aria-hidden className="mt-0.5 h-5 w-5 shrink-0" />{t}</li>)}</ul>
          </div>
        </div>
      </Section>

      <section id="prix" className="border-y border-line">
        <div className="wrap grid gap-10 py-16 md:py-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-16">
          <div>
            <h2 className="t-h2">Un seul prix, tout compris.</h2>
            <p className="t-lead mt-4">À titre de repère, une secrétaire à mi-temps payée au SMIC coûte près de 1&nbsp;000&nbsp;€ par mois à l&apos;employeur.</p>
          </div>
          <div className="grid items-end gap-6 sm:grid-cols-[auto_1fr] sm:gap-10">
            <p className="font-display text-ink"><span className="tabular text-[5.5rem] font-bold leading-[0.85] tracking-[-0.05em] md:text-[7rem]">39 €</span><span className="mt-3 block font-sans text-base tracking-normal text-ink-muted">par mois et par entreprise</span></p>
            <div>
              <p className="max-w-sm text-ink">Toutes les fonctions, toute l&apos;équipe, 100&nbsp;SMS chaque mois. Sans engagement, ou 33,15&nbsp;€ par mois en payant à l&apos;année.</p>
              <p className="mt-2 text-sm text-ink-muted">{PRICE.note}</p>
              <Link href="/tarifs" className="link mt-4 inline-block">Voir ce qui est compris</Link>
            </div>
          </div>
        </div>
      </section>

      <Section title="Veanio en vidéo." side intro="La présentation complète, écran par écran, ou un film d'une minute pour votre métier.">
        <AdPlayer />
      </Section>

      <Section tone="mist" title="Vos questions." side intro={<>Il en manque une ? <Link href="/contact" className="link">Demandez à être rappelé</Link></>}>
        <Faq items={QUESTIONS} />
        <Link href="/faq" className="link mt-7 inline-block">Voir toutes les questions</Link>
      </Section>

      <CallToAction />
    </>
  );
}
