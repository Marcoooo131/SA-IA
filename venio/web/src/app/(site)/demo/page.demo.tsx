import { DayPlay } from "@/components/site/DayPlay";
import { PageHero } from "@/components/site/SiteChrome";
import { PresentationVideo } from "@/components/site/PresentationVideo";
import { Alert } from "@/components/ui";

// Version statique (GitHub Pages) : la démonstration interactive a besoin de l'API en ligne.
export default function DemoPage() {
  return (
    <>
      <PageHero eyebrow="Démonstration" title="Jouez une journée avec Veanio." />
      <div className="mx-auto max-w-6xl px-5 pb-16"><DayPlay /></div>
      <div className="mx-auto max-w-3xl px-5 pb-24">
        <Alert kind="info">La démonstration avec le vrai produit est disponible sur la version en ligne : <a href="https://veanio.fr/demo">veanio.fr/demo</a>.</Alert>
        <PresentationVideo />
      </div>
    </>
  );
}
