import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { AdPlayer } from "@/components/site/AdPlayer";
import { PageHero } from "@/components/site/SiteChrome";
import { InteractiveDemo } from "@/components/site/InteractiveDemo";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Démonstration gratuite : testez la prise de rendez-vous en ligne",
  description: "Simulez un appel manqué, recevez le SMS, réservez comme un prospect et voyez la demande arriver dans l'espace entreprise. Données fictives, aucun envoi.",
};

const LD = [
  { "@context": "https://schema.org", "@type": "VideoObject", name: "Veanio : un appel manqué ne doit plus devenir un client perdu", inLanguage: "fr-FR",
    description: "En 45 secondes : l'appel manqué, le SMS automatique, la réservation en ligne et l'agenda qui se remplit.", uploadDate: "2026-12-22T15:00:00+01:00", duration: "PT45S",
    thumbnailUrl: `${SITE}/video/veanio-pub.jpg`, contentUrl: `${SITE}/video/veanio-pub.mp4` },
];

export default function DemoPage() {
  return (
    <>
      <JsonLd data={LD} />
      <PageHero eyebrow="Démonstration" title="De l'appel manqué au rendez-vous, en deux minutes."
        intro="Le vrai produit, sur une entreprise fictive créée pour vous. Aucun SMS ni email n'est envoyé ; tout est effacé automatiquement." />
      <div className="mx-auto max-w-6xl px-5 pb-24"><InteractiveDemo />
        <section className="night mt-16 rounded-frame p-5 text-white md:p-10"><h2 className="mb-6 font-display text-3xl font-semibold">Le film, et un exemple pour votre métier.</h2><AdPlayer /></section>
        </div>
    </>
  );
}
