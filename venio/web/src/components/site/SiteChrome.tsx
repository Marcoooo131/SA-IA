import { Menu, Search } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Logo, buttonClass, cx } from "@/components/ui";

export const NAV = [
  { href: "/fonctionnalites", label: "Fonctionnalités" },
  { href: "/secteurs", label: "Secteurs" },
  { href: "/tarifs", label: "Tarifs" },
  { href: "/demo", label: "Démo" },
  { href: "/ressources", label: "Ressources" },
  { href: "/faq", label: "FAQ" },
  { href: "/aide", label: "Aide" },
  { href: "/application", label: "Appli" },
  { href: "/contact", label: "Rendez-vous" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-paper">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-5">
        <Link href="/" aria-label="Veanio, accueil"><Logo className="text-lg" /></Link>
        <nav aria-label="Navigation principale" className="hidden items-center text-sm xl:flex">
          {NAV.map((n) => <Link key={n.href} href={n.href} className="whitespace-nowrap rounded-control px-2.5 py-2 text-ink-muted transition-colors hover:text-ink">{n.label}</Link>)}
        </nav>
        <div className="hidden shrink-0 items-center gap-1 xl:flex">
          <Link href="/trouver" className={cx(buttonClass("ghost"), "gap-1.5 whitespace-nowrap")}><Search aria-hidden className="h-4 w-4" />Trouver un pro</Link>
          <Link href="/connexion" className={cx(buttonClass("ghost"), "whitespace-nowrap")}>Se connecter</Link>
          <Link href="/inscription" className={cx(buttonClass("primary"), "whitespace-nowrap")}>Essai gratuit</Link>
        </div>
        {/* Menu mobile sans JavaScript : <details> natif, accessible au clavier. */}
        <details className="group relative xl:hidden">
          <summary className={cx(buttonClass("ghost"), "list-none [&::-webkit-details-marker]:hidden")} aria-label="Ouvrir le menu">
            <Menu aria-hidden className="h-5 w-5" />
          </summary>
          <nav aria-label="Navigation mobile" className="absolute right-0 top-12 w-64 rounded-card border border-line bg-surface p-2 shadow-float">
            <Link href="/trouver" className="mb-2 flex items-center gap-2 rounded-control bg-sunken px-3 py-2.5 font-medium text-ink"><Search aria-hidden className="h-4 w-4" />Particulier ? Trouver un pro</Link>
            {NAV.map((n) => <Link key={n.href} href={n.href} className="block rounded-control px-3 py-2.5 text-ink hover:bg-sunken">{n.label}</Link>)}
            <div className="mt-2 grid gap-2 border-t border-line pt-2">
              <Link href="/connexion" className={buttonClass("secondary")}>Se connecter</Link>
              <Link href="/inscription" className={buttonClass("primary")}>Essai gratuit</Link>
            </div>
          </nav>
        </details>
      </div>
    </header>
  );
}

const LEGAL = [
  { href: "/legal/mentions-legales", label: "Mentions légales" },
  { href: "/legal/cgv", label: "CGV" },
  { href: "/legal/cgu", label: "CGU" },
  { href: "/legal/confidentialite", label: "Confidentialité" },
  { href: "/legal/sous-traitance", label: "Sous-traitance des données" },
  { href: "/legal/cookies", label: "Cookies" },
];

/** Comptes officiels (pied de page et données structurées de l'accueil). */
export const SOCIALS = [
  { href: "https://www.instagram.com/veanio35/", label: "Instagram", handle: "@veanio35" },
  { href: "https://www.tiktok.com/@veanio588", label: "TikTok", handle: "@veanio588" },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo className="text-lg" />
          <p className="mt-3 max-w-xs text-sm text-ink-muted">Le secrétariat de vos rendez-vous, sans embaucher de secrétaire.</p>
          <p className="mt-3 text-xs text-ink-subtle">Données hébergées dans l&apos;Union européenne.</p>
          <p className="mt-4 text-sm"><Link className="font-medium text-ink underline underline-offset-2" href="/trouver">Particulier ? Trouvez un professionnel et réservez</Link></p>
          <p className="mt-2 text-sm"><Link className="font-medium text-ink underline underline-offset-2" href="/devenir-vendeur">Devenir vendeur indépendant Veanio</Link></p>
          <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {SOCIALS.map((s) => <a key={s.href} href={s.href} target="_blank" rel="noreferrer me" className="text-ink-muted hover:text-ink"><span className="font-medium text-ink">{s.label}</span> {s.handle}</a>)}
          </p>
        </div>
        <nav aria-label="Produit" className="text-sm">
          <p className="mb-3 font-semibold text-ink">Produit</p>
          <ul className="space-y-2">{NAV.map((n) => <li key={n.href}><Link className="text-ink-muted hover:text-ink" href={n.href}>{n.label}</Link></li>)}</ul>
        </nav>
        <nav aria-label="Par métier" className="text-sm">
          <p className="mb-3 font-semibold text-ink">Par métier</p>
          <ul className="space-y-2">
            {[["logiciel-rendez-vous-coiffeur", "Coiffeurs"], ["logiciel-rendez-vous-prothesiste-ongulaire", "Prothésistes ongulaires"],
              ["logiciel-rendez-vous-artisan", "Artisans du bâtiment"], ["logiciel-rendez-vous-plombier", "Plombiers"], ["logiciel-rendez-vous-electricien", "Électriciens"], ["logiciel-reservation-menage-domicile", "Ménage à domicile"],
              ["logiciel-reservation-baby-sitter", "Baby-sitters"], ["logiciel-reservation-creche", "Crèches et micro-crèches"],
              ["logiciel-reservation-pet-sitting", "Pet sitters"], ["logiciel-rendez-vous-garage", "Garages"], ["logiciel-rendez-vous-demenageur", "Déménageurs"],
              ["logiciel-rendez-vous-agence-immobiliere", "Agences immobilières"], ["sms-appel-manque", "SMS après appel manqué"]].map(([slug, label]) => (
              <li key={slug}><Link className="text-ink-muted hover:text-ink" href={`/${slug}`}>{label}</Link></li>))}
          </ul>
        </nav>
        <nav aria-label="Informations légales" className="text-sm">
          <p className="mb-3 font-semibold text-ink">Comparer</p>
          <ul className="mb-8 space-y-2">
            {[["logiciel-prise-de-rendez-vous", "Logiciel de prise de rendez-vous"], ["alternative-planity", "Alternative à Planity"], ["veanio-vs-calendly", "Veanio ou Calendly"]].map(([slug, label]) => (
              <li key={slug}><Link className="text-ink-muted hover:text-ink" href={`/${slug}`}>{label}</Link></li>))}
          </ul>
          <p className="mb-3 font-semibold text-ink">Légal</p>
          <ul className="space-y-2">{LEGAL.map((n) => <li key={n.href}><Link className="text-ink-muted hover:text-ink" href={n.href}>{n.label}</Link></li>)}</ul>
        </nav>
      </div>
    </footer>
  );
}

/** Bloc de section de la vitrine : espaces généreux, une idée par section. */
export function Section({ id, eyebrow, title, intro, children, tone = "paper", className }:
  { id?: string; eyebrow?: string; title: ReactNode; intro?: ReactNode; children?: ReactNode; tone?: "paper" | "surface" | "ink" | "night"; className?: string }) {
  return (
    <section id={id} className={cx(tone === "surface" && "border-y border-line bg-surface", tone === "ink" && "bg-ink text-white", tone === "night" && "night relative overflow-hidden text-white", className)}>
      <div className="mx-auto max-w-6xl px-5 py-20 md:py-28">
        {eyebrow && <p className={cx("mb-3 text-sm font-semibold", tone === "ink" || tone === "night" ? "text-signal" : "text-signal-strong")}>{eyebrow}</p>}
        <h2 className={tone === "night" ? "caps max-w-3xl text-[2rem] md:text-5xl" : cx("max-w-3xl font-display text-4xl font-semibold leading-tight md:text-5xl", tone === "ink" ? "text-white" : "text-ink")}>{title}</h2>
        {intro && <p className={cx("mt-5 max-w-2xl text-lg", tone === "ink" || tone === "night" ? "text-white/80" : "text-ink-muted")}>{intro}</p>}
        {children && <div className="mt-12">{children}</div>}
      </div>
    </section>
  );
}

export function PageHero({ eyebrow, title, intro, children }: { eyebrow?: string; title: ReactNode; intro?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-12 pt-16 md:pb-16 md:pt-24">
      {eyebrow && <p className="mb-4 text-sm font-semibold text-signal-strong">{eyebrow}</p>}
      <h1 className="max-w-4xl font-display text-5xl font-semibold leading-[1.05] text-ink md:text-6xl">{title}</h1>
      {intro && <p className="mt-6 max-w-2xl text-lg text-ink-muted md:text-xl">{intro}</p>}
      {children && <div className="mt-8">{children}</div>}
    </div>
  );
}

/** Capture réelle du produit (générée depuis l'espace de démonstration). */
export function Capture({ src, alt, width, height, className }: { src: string; alt: string; width: number; height: number; className?: string }) {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`${base}/captures/${src}`} alt={alt} width={width} height={height} loading="lazy" decoding="async" className={cx("h-auto w-full", className)} />;
}
