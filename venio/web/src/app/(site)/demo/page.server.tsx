import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { AdPlayer } from "@/components/site/AdPlayer";
import { PageHero } from "@/components/site/SiteChrome";
import { DayPlay } from "@/components/site/DayPlay";
import { InteractiveDemo } from "@/components/site/InteractiveDemo";
import { TryPhone } from "@/components/site/home/TryPhone";
import { breadcrumbs, graph } from "@/lib/schema";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Démo gratuite de Veanio, sans inscription",
  description: "Jouez une journée complète selon votre métier, puis simulez un appel manqué et réservez comme un client. Données fictives, aucun envoi, sans inscription.",
};

const LD = graph(
  { "@type": "VideoObject", name: "Veanio : un appel manqué ne doit plus devenir un client perdu", inLanguage: "fr-FR",
    description: "En 45 secondes : l'appel manqué, le SMS automatique, la réservation en ligne et l'agenda qui se remplit.", uploadDate: "2026-12-22T15:00:00+01:00", duration: "PT45S",
    thumbnailUrl: `${SITE}/video/veanio-pub.jpg`, contentUrl: `${SITE}/video/veanio-pub.mp4` },
  breadcrumbs(["Démonstration", "/demo"]),
);

export default function DemoPage() {
  return (
    <>
      <JsonLd data={LD} />
      <PageHero eyebrow="Démonstration" title="Jouez une journée avec Veanio."
        intro="Choisissez votre métier et touchez l'écran à chaque moment, de l'ouverture au bilan du soir. Trois minutes, sans inscription." />
      <div className="mx-auto max-w-6xl px-5 pb-16"><DayPlay /></div>
      <TryPhone />
      <div className="mx-auto max-w-6xl px-5 pb-24">
        <section id="vrai" className="mt-16 scroll-mt-24"><h2 className="font-display text-3xl font-semibold text-ink md:text-4xl">Et maintenant, le vrai produit</h2><p className="mb-6 mt-3 max-w-2xl text-ink-muted">Une entreprise fictive est créée pour vous : vous simulez un appel manqué, vous ouvrez le SMS et vous réservez. Aucun SMS ni e-mail n'est envoyé, tout est effacé automatiquement.</p><InteractiveDemo /></section>
        <section className="night mt-16 rounded-frame p-5 text-white md:p-10"><h2 className="mb-6 font-display text-3xl font-semibold">Le film, et un exemple pour votre métier.</h2><AdPlayer /></section>
        </div>
    </>
  );
}
