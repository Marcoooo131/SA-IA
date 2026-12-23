import { PageTransition } from "@/components/motion";
import { PassageCounter } from "@/components/site/PassageCounter";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-ink focus:px-4 focus:py-2 focus:text-white">Aller au contenu</a>
      <SiteHeader />
      <main id="contenu"><PageTransition quiet>{children}</PageTransition></main>
      <SiteFooter />
      <PassageCounter />
    </>
  );
}
