import type { Metadata } from "next";
import Link from "next/link";
import { Cta, LineButton } from "@/components/site/Cta";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";

export const metadata: Metadata = { title: { absolute: "Page introuvable · Veanio" }, robots: { index: false, follow: true } };

const LINKS = [["Fonctionnalités", "/fonctionnalites"], ["Tarifs", "/tarifs"], ["Trouver un professionnel", "/trouver"], ["Aide", "/aide"], ["Contact", "/contact"]] as const;
/** Mêmes couleurs que le site public. Posées ici, sans sa feuille de style : Next la chargerait sinon sur toutes les pages, réservation comprise. */
const NUIT = { "--color-ink": "#f4f1ea", "--color-ink-muted": "#b9b4ab", "--color-ink-subtle": "#969189", "--color-paper": "#0a0a0b", "--color-surface": "#131315", "--color-sunken": "#1d1d20", "--color-line": "#29292d", "--color-line-strong": "#4a4a50", "--color-signal-strong": "#ffb05c", colorScheme: "dark" } as React.CSSProperties;

export default function NotFound() {
  return (
    <div style={NUIT} className="min-h-dvh bg-paper text-ink [&_:is(.bg-ink,.cta)]:text-[#14120f]">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-5 py-20 md:py-32">
        <p className="text-sm font-semibold text-signal-strong">Erreur 404</p>
        <h1 className="mt-4 max-w-3xl text-balance font-display text-5xl font-semibold leading-[1.05] text-ink md:text-6xl">Cette page n&apos;existe pas ou n&apos;existe plus.</h1>
        <p className="mt-6 max-w-xl text-lg text-ink-muted">L&apos;adresse a peut-être changé. Si vous veniez réserver chez un professionnel, demandez-lui son lien à jour ou cherchez-le dans l&apos;annuaire.</p>
        <div className="mt-8 flex flex-wrap gap-3"><Cta href="/">Aller à l&apos;accueil</Cta><LineButton href="/trouver">Trouver un professionnel</LineButton></div>
        <nav aria-label="Pages utiles" className="mt-12"><ul className="flex flex-wrap gap-x-6 gap-y-2">{LINKS.map(([l, h]) => <li key={h}><Link href={h} className="text-ink underline underline-offset-4">{l}</Link></li>)}</ul></nav>
      </main>
      <SiteFooter />
    </div>
  );
}
