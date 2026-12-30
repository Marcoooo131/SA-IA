import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck, Smartphone } from "lucide-react";
import { AppDownload } from "@/components/site/AppDownload";
import { Capture, PageHero } from "@/components/site/SiteChrome";

export const metadata: Metadata = {
  title: "Application Veanio pour Android et iPhone",
  description: "Installez l'application Veanio : agenda, demandes, fiches clients, appels manqués et scanner de fidélité. Gratuite, sur Android, et sur iPhone sans store.",
  alternates: { canonical: "/application" },
};

const APK_URL = "https://github.com/Marcoooo131/SA-IA/releases/download/veanio-android/veanio.apk";

const SCREENS = [
  { src: "mobile-application.jpg", alt: "Accueil de l'application : la journée sur un fil, le prochain rendez-vous", label: "Votre journée sur un fil" },
  { src: "mobile-app-agenda.jpg", alt: "Agenda de l'application", label: "L'agenda, jour par jour" },
  { src: "mobile-app-rendez-vous.jpg", alt: "Fiche d'un rendez-vous dans l'application", label: "Appeler, écrire, valider" },
];

const FEATURES = [
  "Parler à Veanio, votre assistant : il écoute, répond à voix haute et attend votre accord avant d'agir",
  "Voir la journée et l'agenda, jour par jour",
  "Ouvrir une demande, appeler ou écrire au client en un geste",
  "Recevoir une notification à chaque nouveau rendez-vous",
  "Répondre par SMS à vos appels manqués, automatiquement et depuis votre numéro",
  "Retrouver une fiche client et son historique",
  "Scanner la carte de fidélité d'un client avec l'appareil photo",
];

const STEPS = [
  "Appuyez sur « Télécharger l'application » depuis votre téléphone Android.",
  "Ouvrez le fichier veanio.apk une fois téléchargé (notification ou dossier Téléchargements).",
  "Si Android le demande, autorisez l'installation depuis votre navigateur (Paramètres › Installer des applis inconnues), puis revenez en arrière.",
  "Appuyez sur « Installer », puis ouvrez Veanio et connectez-vous avec votre compte habituel.",
];

export default function ApplicationPage() {
  return (
    <>
      <PageHero eyebrow="Application Veanio" title="Veanio dans votre poche."
        intro="Votre agenda, vos demandes et vos clients s'ouvrent en un geste, et le téléphone vous prévient à chaque nouveau rendez-vous." />
      <div className="mx-auto max-w-3xl space-y-10 px-5 pb-24">
        <div className="flex flex-wrap items-center gap-4">
          <AppDownload href={APK_URL} />
          <span className="text-sm text-ink-muted">Android 7 ou plus récent, gratuit. Déjà installée ? Téléchargez-la à nouveau pour passer à la dernière version.</span>
        </div>
        <ul tabIndex={0} aria-label="Écrans de l'application" className="-mx-5 flex snap-x snap-mandatory gap-5 overflow-x-auto px-5 pb-6 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
          {SCREENS.map((x) => (
            <li key={x.src} className="w-[64%] shrink-0 snap-center sm:w-auto">
              <Capture src={x.src} alt={`${x.alt} (données d'exemple)`} width={780} height={1688} className="rounded-[28px] border-[6px] border-[#1c1c1f] ring-1 ring-white/15 bg-surface shadow-float" />
              <p className="mt-3 text-center text-sm font-medium">{x.label}</p>
            </li>
          ))}
        </ul>
        <section>
          <h2 className="mb-4 flex items-center gap-2 text-xl font-semibold"><Smartphone aria-hidden className="h-5 w-5" />Installation en 1 minute</h2>
          <ol className="list-decimal space-y-2 pl-5 text-ink-muted">{STEPS.map((s) => <li key={s}>{s}</li>)}</ol>
        </section>
        <section>
          <h2 className="mb-4 text-xl font-semibold">Sur iPhone</h2>
          <p className="text-ink-muted">Il n&apos;y a pas encore d&apos;application dans l&apos;App Store. Ouvrez <Link href="/m" className="font-medium text-ink underline underline-offset-2" prefetch={false}>veanio.fr/m</Link> dans Safari, touchez Partager, puis « Sur l&apos;écran d&apos;accueil » : Veanio s&apos;ouvre ensuite comme une application, en plein écran.</p>
        </section>
        <section>
          <h2 className="mb-4 text-xl font-semibold">Ce que vous faites depuis le téléphone</h2>
          <ul className="list-disc space-y-2 pl-5 text-ink-muted marker:text-signal-strong">
            {FEATURES.map((f) => <li key={f}>{f}</li>)}
          </ul>
          <p className="mt-4 text-ink-muted">Vos clients, eux, n&apos;ont rien à installer : ils réservent depuis un simple lien. L&apos;application est comprise dans l&apos;<Link href="/tarifs" className="font-medium text-ink underline underline-offset-2">abonnement Veanio</Link> et fonctionne pendant l&apos;essai gratuit.</p>
        </section>
        <section className="rounded-frame border border-line bg-surface p-5 text-sm text-ink-muted">
          <p className="mb-2 flex items-center gap-2 font-semibold text-ink"><ShieldCheck aria-hidden className="h-4 w-4" />Sécurité</p>
          <p>L&apos;application est publiée par Veanio et signée numériquement. C&apos;est une vraie application Android : agenda, demandes, clients, appel ou SMS en un geste et scanner de cartes de fidélité. Les échanges avec Veanio sont chiffrés, comme sur le site.</p>
        </section>
      </div>
    </>
  );
}
