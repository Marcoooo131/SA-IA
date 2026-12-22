import type { Metadata } from "next";
import { Download } from "lucide-react";
import { Capture, Section } from "@/components/site/SiteChrome";
import { buttonClass, cx } from "@/components/ui";

export const metadata: Metadata = {
  title: "Application Android Veanio",
  description: "Téléchargez l'application Android Veanio : votre agenda, vos demandes et vos rendez-vous en un geste.",
  alternates: { canonical: "/application" },
};

const APK_URL = "https://github.com/Marcoooo131/SA-IA/releases/download/veanio-android/veanio.apk";

const STEPS = [
  "Appuyez sur « Télécharger l'application » depuis votre téléphone Android.",
  "Ouvrez le fichier veanio.apk une fois téléchargé (notification ou dossier Téléchargements).",
  "Si Android le demande, autorisez l'installation depuis votre navigateur (Paramètres › Installer des applis inconnues), puis revenez en arrière.",
  "Appuyez sur « Installer », puis ouvrez Veanio et connectez-vous avec votre compte habituel.",
];

export default function ApplicationPage() {
  return (
    <>
      <div className="grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="flex items-center px-5 pb-12 pt-10 md:px-8 md:py-20 lg:pl-[max(2rem,calc((100vw-1240px)/2+2rem))] lg:pr-14">
          <div>
            <h1 className="t-h1">Votre agenda dans votre poche.</h1>
            <p className="t-lead mt-5 max-w-xl">Rendez-vous, demandes et clients, avec une notification à chaque réservation. Appelez ou écrivez en un geste, scannez les cartes de fidélité.</p>
            <a href={APK_URL} className={cx(buttonClass("primary", "lg"), "mt-8 w-full sm:w-auto")}><Download aria-hidden className="h-5 w-5" />Télécharger l&apos;application</a>
            <p className="mt-4 text-[15px] text-ink-muted">Gratuite avec votre compte Veanio. Sur iPhone, <a href="#iphone" className="link">suivez ces deux étapes</a>.</p>
          </div>
        </div>
        <div className="flex items-end justify-center overflow-hidden bg-signal px-8 pt-10 lg:pt-16">
          <div className="max-h-[440px] w-full max-w-[310px] overflow-hidden rounded-t-[2rem] border-x-8 border-t-8 border-ink bg-surface lg:max-h-[560px]"><Capture src="mobile-app" alt="Agenda du jour dans la version mobile de Veanio (données de démonstration)" width={390} height={844} eager /></div>
        </div>
      </div>
      <Section title="Installer sur Android" side tone="mist" intro="L'application se télécharge directement depuis Veanio : Android vous demandera donc votre accord une fois.">
        <ol className="divide-y divide-line-strong border-y border-line-strong">{STEPS.map((s, i) => <li key={s} className="grid grid-cols-[2rem_1fr] gap-3 py-4 text-ink"><span className="tabular font-display text-xl font-bold leading-6">{i + 1}</span>{s}</li>)}</ol>
        <p className="mt-6 text-ink-muted"><span className="font-medium text-ink">Est-ce sûr ? </span>L&apos;application est publiée et signée numériquement par Veanio, et ses échanges sont chiffrés comme sur le site.</p>
      </Section>
      <Section id="iphone" title="Sur iPhone" side intro="Pas d'application à télécharger : la version mobile s'ajoute à votre écran d'accueil.">
        <ol className="divide-y divide-line border-y border-line">
          <li className="grid grid-cols-[2rem_1fr] gap-3 py-4 text-ink"><span className="tabular font-display text-xl font-bold leading-6">1</span><span>Ouvrez <strong>veanio.fr/m</strong> dans Safari et connectez-vous.</span></li>
          <li className="grid grid-cols-[2rem_1fr] gap-3 py-4 text-ink"><span className="tabular font-display text-xl font-bold leading-6">2</span><span>Appuyez sur Partager, puis « Sur l&apos;écran d&apos;accueil ».</span></li>
        </ol>
      </Section>
    </>
  );
}
