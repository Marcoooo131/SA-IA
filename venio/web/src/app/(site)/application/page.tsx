import type { Metadata } from "next";
import { Download, ShieldCheck, Smartphone } from "lucide-react";
import { withBase } from "@/lib/routes";
import { PageHero } from "@/components/site/SiteChrome";
import { buttonClass } from "@/components/ui";

export const metadata: Metadata = {
  title: "Application Android Veanio",
  description: "Téléchargez l'application Android Veanio : votre agenda, vos demandes et vos rendez-vous en un geste.",
  alternates: { canonical: "/application" },
};

const APK_URL = "https://github.com/Marcoooo131/SA-IA/releases/download/veanio-android/veanio.apk";

const SCREENS = [
  { src: "mobile-application.jpg", alt: "Accueil de l'application : la journée sur un fil, le prochain rendez-vous", label: "Votre journée sur un fil" },
  { src: "mobile-app-agenda.jpg", alt: "Agenda de l'application", label: "L'agenda, jour par jour" },
  { src: "mobile-app-rendez-vous.jpg", alt: "Fiche d'un rendez-vous dans l'application", label: "Appeler, écrire, valider" },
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
      <PageHero eyebrow="Application" title="Veanio dans votre poche."
        intro="L'application Android ouvre directement votre espace : agenda, demandes, appels manqués et avis, en plein écran." />
      <div className="mx-auto max-w-3xl space-y-10 px-5 pb-24">
        <div className="flex flex-wrap items-center gap-4">
          <a href={APK_URL} className={buttonClass("primary", "lg")}><Download aria-hidden className="h-5 w-5" />Télécharger l&apos;application</a>
          <span className="text-sm text-ink-muted">Android 7 ou plus récent, gratuit. Déjà installée ? Téléchargez-la à nouveau pour passer à la dernière version.</span>
        </div>
        <ul className="-mx-5 flex snap-x snap-mandatory gap-5 overflow-x-auto px-5 pb-6 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
          {SCREENS.map((x) => (
            <li key={x.src} className="w-[64%] shrink-0 snap-center sm:w-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={withBase(`/captures/${x.src}`)} alt={`${x.alt} (données d'exemple)`} width={780} height={1688} className="w-full rounded-[28px] border-[6px] border-ink bg-surface shadow-float" />
              <p className="mt-3 text-center text-sm font-medium">{x.label}</p>
            </li>
          ))}
        </ul>
        <section>
          <h2 className="mb-4 flex items-center gap-2 text-xl font-semibold"><Smartphone aria-hidden className="h-5 w-5" />Installation en 1 minute</h2>
          <ol className="list-decimal space-y-2 pl-5 text-ink-muted">{STEPS.map((s) => <li key={s}>{s}</li>)}</ol>
        </section>
        <section className="rounded-frame border border-line bg-surface p-5 text-sm text-ink-muted">
          <p className="mb-2 flex items-center gap-2 font-semibold text-ink"><ShieldCheck aria-hidden className="h-4 w-4" />Sécurité</p>
          <p>L&apos;application est publiée par Veanio et signée numériquement. C&apos;est une vraie application Android : agenda, demandes, clients, appel ou SMS en un geste et scanner de cartes de fidélité. Les échanges avec Veanio sont chiffrés, comme sur le site.
          Sur iPhone, ouvrez veanio.fr/m dans Safari puis Partager › « Sur l&apos;écran d&apos;accueil ».</p>
        </section>
      </div>
    </>
  );
}
