import { ArrowRight, Baby, Dog, BellRing, CalendarCheck, Car, Gem, Hammer, KeyRound, MapPin, MessageSquareText, PhoneMissed, QrCode, School, Scissors, Search, Sparkles, SprayCan, Store, Truck } from "lucide-react";
import Link from "next/link";
import { JsonLd } from "@/components/seo/JsonLd";
import { AdPlayer } from "@/components/site/AdPlayer";
import { SITE, SITE_DESCRIPTION } from "@/lib/site";
import { Reveal, RotatingWord } from "@/components/site/Motion";
import { Capture, Section } from "@/components/site/SiteChrome";
import { Badge, BrowserFrame, PhoneFrame, buttonClass } from "@/components/ui";

const PILLARS: { Icon: typeof PhoneMissed; title: string; text: string; tag?: string }[] = [
  { Icon: PhoneMissed, title: "Ne plus perdre de prospects", text: "Un appel sans réponse devient une demande de rendez-vous : l'appelant reçoit un SMS avec le lien de votre parcours." },
  { Icon: CalendarCheck, title: "Simplifier la prise de rendez-vous", text: "Votre client décrit son besoin en deux minutes, une question à la fois, et choisit un créneau réellement libre." },
  { Icon: BellRing, title: "Automatiser le suivi", text: "Confirmation, rappel la veille, lien pour reporter ou annuler : sans que vous ayez à relancer qui que ce soit." },
];

const NEWS = [
  ["/fonctionnalites#avis", "Avis vérifiés", "Une demande d'avis après chaque rendez-vous, votre note affichée sur votre page et dans l'annuaire."],
  ["/fonctionnalites#acomptes", "Acomptes en ligne", "Un acompte par carte à la réservation, versé sur votre compte. Fini les absences gratuites."],
  ["/fonctionnalites#clients", "Fiches clients et liste d'attente", "Historique, notes privées, clients fidèles ; les créneaux annulés se remplissent seuls."],
  ["/fonctionnalites#application", "Application et rappels SMS", "Appli Android, notification à chaque rendez-vous, SMS la veille, bilan mensuel."],
] as const;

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
  { "@context": "https://schema.org", "@type": "Organization", name: "Veanio", url: SITE, logo: `${SITE}/icons/icon-512.png` },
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
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-14 md:pt-20 lg:grid-cols-[1fr_1.15fr]">
        <div>
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-sm text-ink-muted">
            <span aria-hidden className="pulse-ring h-1.5 w-1.5 rounded-full bg-signal" />Pour les{" "}
            <RotatingWord words={["artisans", "coiffeurs", "prothésistes ongulaires", "garages", "déménageurs", "indépendants"]} className="font-semibold text-ink" />
          </p>
          <h1 className="font-display text-5xl font-semibold leading-[1.04] text-ink md:text-6xl">
            Le secrétariat de vos rendez-vous, sans embaucher de secrétaire.
          </h1>
          <p className="mt-6 max-w-xl text-lg text-ink-muted md:text-xl">
            Vous êtes sur un chantier ou en pleine coupe, et le téléphone sonne. Veanio envoie le lien de réservation à l&apos;appelant,
            prend le rendez-vous, le confirme et le rappelle la veille. Votre page reste ouverte jour et nuit.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link href="/demo" className={buttonClass("primary", "lg")}>Essayer la démo<ArrowRight aria-hidden className="h-4 w-4" /></Link>
            <Link href="/inscription" className={buttonClass("secondary", "lg")}>Essai gratuit 14 jours</Link>
          </div>
          <p className="mt-5 text-sm text-ink-subtle">Sans carte bancaire pour l&apos;essai. Sans engagement ensuite.</p>
        </div>
        <div className="relative md:pb-24 md:pr-24">
          <BrowserFrame url="venio — appels manqués" className="hidden md:block">
            <Capture src="app-appels.jpg" alt="Espace entreprise Veanio : appels manqués, SMS envoyés et rendez-vous récupérés (données de démonstration)" width={1280} height={800} />
          </BrowserFrame>
          <ol aria-label="Ce qui se passe après un appel manqué" className="pointer-events-none absolute -left-4 top-6 z-10 hidden w-64 space-y-2 md:block">
            {[
              [PhoneMissed, "Appel manqué", "06 39 •• •• 27 · 10:42", "text-danger"],
              [MessageSquareText, "SMS envoyé", "Lien de réservation · 10:43", "text-signal-strong"],
              [CalendarCheck, "Rendez-vous confirmé", "Mardi 14:00 · rappel la veille", "text-success"],
            ].map(([Icon, t, d, tone], i) => {
              const I = Icon as typeof PhoneMissed;
              return (
                <li key={t as string} className="notif flex items-center gap-3 rounded-card border border-line bg-surface/95 p-3 shadow-float backdrop-blur" style={{ animationDelay: `${600 + i * 900}ms` }}>
                  <I aria-hidden className={`h-5 w-5 shrink-0 ${tone}`} strokeWidth={1.75} />
                  <span><span className="block text-sm font-semibold text-ink">{t as string}</span><span className="block text-xs text-ink-muted">{d as string}</span></span>
                </li>
              );
            })}
          </ol>
          <div className="md:absolute md:bottom-0 md:right-0">
            <PhoneFrame size="sm" label="Parcours de réservation sur mobile">
              <Capture src="mobile-parcours.jpg" alt="Parcours de réservation Veanio sur téléphone : une question à la fois (données de démonstration)" width={390} height={844} />
            </PhoneFrame>
          </div>
        </div>
      </div>

      <Section tone="surface" eyebrow="Trois promesses" title="Moins d'appels perdus, moins de relances, des rendez-vous mieux préparés.">
        <ol className="relative grid gap-10 md:grid-cols-3">
          <span aria-hidden className="absolute left-6 right-[calc(33%-1.5rem)] top-6 hidden h-px bg-line-strong md:block" />
          {PILLARS.map(({ Icon, title, text, tag }, i) => (
            <Reveal as="li" key={title} className="relative" delay={i * 120}>
              <span className={`relative grid h-12 w-12 place-items-center rounded-full border-2 bg-surface ${i === 0 ? "border-signal text-signal-strong" : "border-ink text-ink"}`}>
                <Icon aria-hidden className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <h3 className="mt-6 text-xl font-semibold text-ink">{title}</h3>
              <p className="mt-2 text-ink-muted">{text}</p>
              {tag && <p className="mt-3"><Badge tone="accent">{tag}</Badge></p>}
            </Reveal>
          ))}
        </ol>
      </Section>

      <Section tone="ink" eyebrow="Le film" title="Une minute pour comprendre Veanio."
        intro="Le téléphone sonne pendant que vous travaillez. Voici ce qui se passe ensuite, pour un artisan, un salon de coiffure ou une prothésiste ongulaire.">
        <Reveal><AdPlayer /></Reveal>
      </Section>

      <Section eyebrow="Votre secrétaire pour les rendez-vous" title="Ce qu'une secrétaire ferait pour vos rendez-vous, Veanio le fait seul."
        intro="Pour un artisan, les rendez-vous se perdent surtout quand personne ne peut décrocher. Veanio s'occupe de cette partie pour 39 € par mois, et votre page de réservation reste ouverte jour et nuit.">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-card border border-line bg-surface p-6">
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
            <p className="font-semibold text-ink">Ce qu&apos;il ne fait pas, pour être clair</p>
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

      <Section eyebrow="Récupération des appels manqués" title="Vous êtes sur un chantier, le téléphone sonne. Le prospect, lui, ne rappellera peut-être pas."
        intro="Veanio repère l'appel sans réponse, attend quelques instants pour être sûr qu'il n'a pas été pris, puis envoie un SMS court avec le lien de votre parcours. Le prospect décrit son besoin et réserve ; vous voyez le rendez-vous apparaître, rattaché à l'appel.">
        <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.2fr]">
          <ol className="space-y-6">
            {[
              ["Un appel n'est pas pris", "Votre ligne renvoie les appels sans réponse vers Veanio : aucune application à installer, vous gardez votre numéro."],
              ["Un SMS part, au bon moment", "Jamais la nuit, jamais deux fois pour des appels rapprochés, jamais vers un numéro masqué ou exclu."],
              ["Le prospect réserve seul", "Il décrit son besoin, ajoute des photos et choisit un créneau libre dans votre agenda."],
              ["Vous mesurez ce qui est récupéré", "Appels manqués, SMS, liens ouverts, rendez-vous obtenus : des chiffres réels, pas des estimations."],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-4">
                <span className="tabular grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink text-sm font-semibold text-white">{i + 1}</span>
                <div><p className="font-semibold text-ink">{t}</p><p className="mt-1 text-ink-muted">{d}</p></div>
              </li>
            ))}
          </ol>
          <BrowserFrame url="venio — réglages des SMS">
            <Capture src="app-reglages-sms.jpg" alt="Réglages de la récupération des appels manqués : modèle de SMS, nombre de SMS facturés, horaires (données de démonstration)" width={1280} height={800} />
          </BrowserFrame>
        </div>
        <p className="mt-8 text-sm text-ink-subtle">
          Votre numéro Veanio est attribué à l&apos;activation ; sur Android, une option gratuite envoie le SMS depuis votre propre téléphone.
        </p>
      </Section>

      <Section eyebrow="Nouveau" title="Encore plus de rendez-vous honorés." tone="surface">
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {NEWS.map(([href, title, text]) => (
            <li key={href}><Link href={href} className="block h-full rounded-frame border border-line bg-paper p-5 transition-colors hover:border-ink/40">
              <span className="font-semibold text-ink">{title}</span><span className="mt-2 block text-sm text-ink-muted">{text}</span>
            </Link></li>
          ))}
        </ul>
        <p className="mt-8"><Link href="/guide" className="font-medium text-signal-strong underline underline-offset-2">Voir le guide illustré, écran par écran</Link></p>
      </Section>

      <Section tone="surface" eyebrow="Des parcours par métier" title="Les bonnes questions, posées avant le rendez-vous."
        intro="Chaque métier part d'un modèle prêt à l'emploi, entièrement modifiable : questions, conditions, prestations proposées selon les réponses.">
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {SECTORS.map(({ Icon, label, href }, i) => (
            <Reveal as="li" key={href} delay={i * 60}>
              <Link href={href} className="flex h-full flex-col gap-4 rounded-card border border-line bg-paper p-5 transition-colors hover:border-ink/40">
                <Icon aria-hidden className="h-6 w-6 text-ink" strokeWidth={1.5} />
                <span className="font-medium text-ink">{label}</span>
              </Link>
            </Reveal>
          ))}
        </ul>
      </Section>

      <Section eyebrow="Dans l'espace entreprise" title="Un dossier complet à chaque demande.">
        <div className="grid gap-10 lg:grid-cols-[1.3fr_1fr] lg:items-center">
          <BrowserFrame url="venio — dossier client">
            <Capture src="app-dossier.jpg" alt="Dossier d'une demande dans Veanio : réponses, photos, rendez-vous et historique (données de démonstration)" width={1280} height={800} />
          </BrowserFrame>
          <ul className="space-y-5">
            {[
              [MessageSquareText, "Le besoin, structuré", "Les réponses du client, un résumé, ses photos et son adresse vérifiée."],
              [CalendarCheck, "Le bon rendez-vous", "Visite, appel ou visio selon les réponses ; des créneaux calculés sur vos horaires et vos trajets."],
              [BellRing, "Le suivi sans effort", "Confirmation et rappel automatiques, report et annulation en un clic pour le client."],
            ].map(([Icon, t, d]) => {
              const I = Icon as typeof CalendarCheck;
              return <li key={t as string} className="flex gap-4"><I aria-hidden className="mt-1 h-5 w-5 shrink-0 text-signal-strong" strokeWidth={1.75} /><div><p className="font-semibold text-ink">{t as string}</p><p className="mt-1 text-ink-muted">{d as string}</p></div></li>;
            })}
          </ul>
        </div>
      </Section>

      <Section tone="surface" eyebrow="Votre page et l'annuaire" title="Vos clients réservent en ligne, et de nouveaux clients vous trouvent."
        intro="Créez votre page de réservation en quelques minutes depuis « Ma page » : photos, prestations, prix. Partagez-la partout, et apparaissez si vous le souhaitez dans l'annuaire Veanio.">
        <ul className="grid gap-5 md:grid-cols-3">
          {[
            [Store, "Votre page en 4 étapes", "Vitrine, infos pratiques, prestations et prix, partage. Un aperçu en direct pendant que vous la créez."],
            [QrCode, "Un lien et un QR code", "Sur Instagram, votre fiche Google, vos SMS ; le QR code en vitrine, sur vos cartes ou votre véhicule."],
            [MapPin, "L'annuaire, si vous le voulez", "Les particuliers cherchent par métier et code postal, voient votre prochain créneau libre et réservent."],
          ].map(([Icon, t, d], i) => {
            const I = Icon as typeof Store;
            return (
              <Reveal as="li" key={t as string} delay={i * 120} className="rounded-card border border-line bg-paper p-6">
                <I aria-hidden className="h-6 w-6 text-signal-strong" strokeWidth={1.75} />
                <p className="mt-4 font-semibold text-ink">{t as string}</p>
                <p className="mt-2 text-ink-muted">{d as string}</p>
              </Reveal>
            );
          })}
        </ul>
        <div className="mt-10 flex flex-col gap-4 rounded-card border border-line bg-paper p-6 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-semibold text-ink">Vous êtes un particulier ?</p>
            <p className="mt-1 text-ink-muted">Trouvez un coiffeur, une prothésiste ongulaire, un artisan ou un garage disponible près de chez vous.</p>
          </div>
          <Link href="/trouver" className={buttonClass("secondary", "lg")}><Search aria-hidden className="h-4 w-4" />Trouver un professionnel</Link>
        </div>
      </Section>

      <Section tone="ink" eyebrow="Essayer" title="Voyez le parcours complet en deux minutes."
        intro="La démonstration simule un appel manqué, le SMS, la réservation par le prospect et son arrivée dans l'espace entreprise. Données fictives, rien n'est envoyé.">
        <div className="flex flex-wrap gap-3">
          <Link href="/demo" className={buttonClass("accent", "lg")}>Lancer la démonstration<ArrowRight aria-hidden className="h-4 w-4" /></Link>
          <Link href="/tarifs" className="inline-flex h-12 items-center rounded-control border border-white/30 px-5 font-medium text-white transition-colors hover:bg-white/10">Voir les tarifs</Link>
          <Link href="/contact" className="inline-flex h-12 items-center rounded-control border border-white/30 px-5 font-medium text-white transition-colors hover:bg-white/10">Prendre rendez-vous avec un conseiller</Link>
        </div>
      </Section>
    </>
  );
}
