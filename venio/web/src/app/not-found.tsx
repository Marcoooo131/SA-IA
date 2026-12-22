import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { buttonClass } from "@/components/ui";

export const metadata: Metadata = { title: "Page introuvable", robots: { index: false } };

export default function NotFound() {
  return (
    <div className="bg-surface">
      <SiteHeader />
      <main className="wrap min-h-[60vh] py-16 md:py-28">
        <h1 className="t-h1">Cette page n&apos;existe pas.</h1>
        <p className="t-lead mt-5 max-w-lg">Le lien est peut-être incomplet, ou la page a changé d&apos;adresse. Si vous cherchiez un professionnel, son nom suffit pour le retrouver.</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link href="/trouver" className={buttonClass("primary", "lg")}>Trouver un professionnel</Link>
          <Link href="/" className={buttonClass("secondary", "lg")}>Aller à l&apos;accueil de Veanio</Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
