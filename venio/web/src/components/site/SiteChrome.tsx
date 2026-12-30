import { Search } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Logo, buttonClass, cx } from "@/components/ui";
import { OpenSearch } from "@/components/motion/gestes";
import { SOCIALS } from "@/content/veanio";
import { HeaderBar, HeaderNav } from "./HeaderBar";
import { LanguageSwitch } from "./LanguageSwitch";
import { MobileMenu } from "./MobileMenu";
import { Decor } from "./studio/Decor";
import { Reveal } from "./Motion";
import { ANNUAIRE, COMPARER, LEGAL, METIERS_LIENS, NAV, PLUS, USAGES } from "./nav";

export { NAV };

export function SiteHeader() {
  return (
    <HeaderBar>
        <Link href="/" aria-label="Veanio, accueil" className="press"><Logo className="text-lg" /></Link>
        <HeaderNav items={NAV.slice(0, 5)} more={NAV.slice(5)} />
        <div className="hidden shrink-0 items-center gap-1 xl:flex">
          <LanguageSwitch />
          {ANNUAIRE && <OpenSearch label="Trouver un pro" />}
          <Link href="/connexion" className={cx(buttonClass("ghost"), "whitespace-nowrap")}>Se connecter</Link>
          <Link href="/inscription" className={cx(buttonClass("primary"), "ml-1 whitespace-nowrap")}>Essai gratuit</Link>
        </div>
        <div className="flex shrink-0 items-center gap-1 xl:hidden">
        <LanguageSwitch compact className="max-[359px]:hidden" />
        <Link href="/inscription" className={cx(buttonClass("primary"), "!px-3.5 whitespace-nowrap")}>Essai gratuit</Link>
        <MobileMenu>
          <div className="mb-2 grid grid-cols-2 gap-2 border-b border-line pb-2">
            <Link href="/connexion" className={cx(buttonClass("secondary"), "!px-2 whitespace-nowrap")}>Se connecter</Link>
            <Link href="/inscription" className={cx(buttonClass("primary"), "!px-2 whitespace-nowrap")}>Essai gratuit</Link>
          </div>
          {NAV.map((n) => <Link key={n.href} href={n.href} className="block rounded-control px-3 py-2.5 text-ink hover:bg-sunken">{n.label}</Link>)}
          {ANNUAIRE && <Link href="/trouver" className="mt-2 flex items-center gap-2 rounded-control bg-sunken px-3 py-2.5 font-medium text-ink"><Search aria-hidden className="h-4 w-4" />Trouver un pro</Link>}
          <div className="mt-2 flex items-center justify-between px-3 py-1 text-ink-muted">Langue<LanguageSwitch /></div>
        </MobileMenu>
        </div>
    </HeaderBar>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-10 px-5 py-14 md:grid-cols-[1.4fr_1fr_1fr_1fr] md:gap-10">
        <div className="max-md:col-span-2">
          <Logo className="text-lg" />
          <p className="mt-3 max-w-xs text-sm text-ink-muted">Le secrétariat de vos rendez-vous, sans embaucher de secrétaire.</p>
          <p className="mt-3 text-xs text-ink-subtle">Données hébergées dans l&apos;Union européenne.</p>
          {ANNUAIRE && <>
          <p className="mt-4 text-sm"><Link className="font-medium text-ink underline underline-offset-2" href="/trouver">Particulier ? Trouvez un professionnel et réservez</Link></p>
          <p className="mt-2 text-sm"><Link className="font-medium text-ink underline underline-offset-2" href="/devenir-vendeur">Devenir vendeur indépendant Veanio</Link></p></>}
          <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {SOCIALS.map((s) => <a key={s.href} href={s.href} target="_blank" rel="noreferrer me" className="text-ink-muted hover:text-ink"><span className="font-medium text-ink">{s.label}</span> {s.handle}</a>)}
          </p>
        </div>
        <nav aria-label="Produit" className="text-sm">
          <p className="mb-3 font-semibold text-ink">Produit</p>
          <ul className="space-y-2">{[...NAV, ...PLUS].map((n) => <li key={n.href}><Link className="text-ink-muted hover:text-ink" href={n.href}>{n.label}</Link></li>)}</ul>
        </nav>
        <nav aria-label="Par métier" className="text-sm">
          <p className="mb-3 font-semibold text-ink">Par métier</p>
          <ul className="space-y-2">
            {METIERS_LIENS.map((n) => <li key={n.href}><Link className="text-ink-muted hover:text-ink" href={n.href}>{n.label}</Link></li>)}
          </ul>
        </nav>
        <nav aria-label="Usages et informations légales" className="text-sm">
          {([["Usages", USAGES], ["Comparer", COMPARER]] as const).map(([title, list]) => list.length > 0 && (
            <div key={title}><p className="mb-3 font-semibold text-ink">{title}</p>
              <ul className="mb-8 space-y-2">{list.map((n) => <li key={n.href}><Link className="text-ink-muted hover:text-ink" href={n.href}>{n.label}</Link></li>)}</ul></div>))}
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
        <Reveal>{eyebrow && <p className={cx("mb-3 text-sm font-semibold", tone === "ink" || tone === "night" ? "text-signal" : "text-signal-strong")}>{eyebrow}</p>}
        <h2 className={tone === "night" ? "caps max-w-3xl text-[2rem] md:text-5xl" : cx("max-w-3xl font-display text-4xl font-semibold leading-tight md:text-5xl", tone === "ink" ? "text-white" : "text-ink")}>{title}</h2>
        {intro && <p className={cx("mt-5 max-w-2xl text-lg", tone === "ink" || tone === "night" ? "text-white/80" : "text-ink-muted")}>{intro}</p>}</Reveal>
        {children && <div className="mt-12">{children}</div>}
      </div>
    </section>
  );
}

export function PageHero({ eyebrow, title, intro, children }: { eyebrow?: string; title: ReactNode; intro?: ReactNode; children?: ReactNode }) {
  return (
    <div className="entete">
      <Decor vue="bureau" photos={["tout"]} relief={false} position="58% 70%" reglage={{ ville: 1, lampe: 1, ecran: 1, appel: 1 }} />
      <div className="stagger mx-auto max-w-6xl px-5 pb-12 pt-14 md:pb-16 md:pt-20">
      {eyebrow && <p className="mb-4 text-sm font-semibold text-signal-strong">{eyebrow}</p>}
      <h1 className="max-w-4xl font-display text-5xl font-semibold leading-[1.05] text-ink md:text-6xl">{title}</h1>
      {intro && <p className="mt-6 max-w-2xl text-lg text-ink-muted md:text-xl">{intro}</p>}
      {children && <div className="mt-8">{children}</div>}
      </div>
    </div>
  );
}

/** Capture réelle du produit (générée depuis l'espace de démonstration). */
export function Capture({ src, alt, width, height, priority, className, sizes }: { src: string; alt: string; width: number; height: number; priority?: boolean; className?: string; sizes?: string }) {
  // Fichiers WebP préparés par scripts/images.mjs à partir des JPEG d'origine : une petite, une grande, et une très grande pour les captures d'ordinateur.
  // `sizes` : la largeur affichée, si elle n'est pas celle d'une demi-page ; sans elle, le navigateur prendrait une image trop petite, donc floue.
  const file = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/captures/${src.replace(/\.jpg$/, "")}`, mobile = height > width;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`${file}.webp`} srcSet={mobile ? `${file}-s.webp 420w, ${file}.webp 780w` : `${file}-s.webp 640w, ${file}.webp 1280w${width >= 2560 ? `, ${file}-l.webp 2560w` : ""}`}
    sizes={sizes ?? (mobile ? "300px" : "(min-width: 1024px) 600px, 92vw")} alt={alt} width={width} height={height}
    loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined} decoding="async" className={cx("h-auto w-full", className)} />;
}
