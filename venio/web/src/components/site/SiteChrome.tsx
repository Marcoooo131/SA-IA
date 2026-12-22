import Link from "next/link";
import type { ReactNode } from "react";
import { Logo, buttonClass, cx } from "@/components/ui";
import { fr } from "@/lib/typo";
import { CONTACT_EMAIL, FOOTER, LEGAL, SOCIALS } from "@/content/nav";

export { SiteHeader } from "./SiteHeader";

export function SiteFooter() {
  return (
    <footer className="bg-ink text-white">
      <div className="wrap grid gap-x-8 gap-y-12 pb-12 pt-16 lg:grid-cols-[1.1fr_3fr]">
        <div>
          <Logo inverted className="text-xl" />
          <p className="mt-4 max-w-xs text-white/75">Le secrétariat de vos rendez-vous, sans embaucher de secrétaire.</p>
          <p className="mt-6 text-sm text-white/75">Une question ? Écrivez-nous :<br />
            <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-white underline decoration-signal decoration-2 underline-offset-4">{CONTACT_EMAIL}</a></p>
          <ul className="mt-5 text-sm">
            {SOCIALS.map((s) => (
              <li key={s.href}><a href={s.href} target="_blank" rel="noreferrer me" className="group inline-flex gap-2 py-1.5"><span className="font-medium text-white underline decoration-transparent decoration-2 underline-offset-4 transition-colors group-hover:decoration-signal">{s.label}</span><span className="text-white/75">{s.handle}</span></a></li>
            ))}
          </ul>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 text-[15px] md:grid-cols-[1.1fr_1.9fr_1fr_1.1fr]">
          {FOOTER.map((c) => (
            <nav key={c.title} aria-label={c.title} className={cx(c.items.length > 8 && "col-span-2 md:col-span-1")}>
              <p className="mb-3 font-semibold">{c.title}</p>
              <ul className={cx("text-white/75", c.items.length > 8 && "columns-2 gap-6", c.items.length < 11 && "md:columns-1")}>
                {c.items.map((n) => <li key={n.href} className="break-inside-avoid"><Link className="inline-block py-1.5 leading-snug transition-colors hover:text-white" href={n.href}>{n.label}</Link></li>)}
              </ul>
            </nav>
          ))}
        </div>
      </div>
      <div className="border-t border-white/15">
        <div className="wrap flex flex-col gap-x-8 gap-y-3 py-6 text-sm text-white/70 md:flex-row md:items-center md:justify-between">
          <ul className="flex flex-wrap gap-x-5">{LEGAL.map((n) => <li key={n.href}><Link className="inline-block py-1.5 hover:text-white" href={n.href}>{n.label}</Link></li>)}</ul>
          <p>Données hébergées dans l&apos;Union européenne.</p>
        </div>
      </div>
    </footer>
  );
}

type Tone = "white" | "mist" | "ink";
const TONES: Record<Tone, string> = { white: "bg-surface", mist: "bg-paper", ink: "bg-ink text-white" };

/** Bloc de la vitrine. `side` place le titre à gauche et le contenu à droite sur grand écran. */
export function Section({ id, title, intro, children, tone = "white", side, className }:
  { id?: string; title: ReactNode; intro?: ReactNode; children?: ReactNode; tone?: Tone; side?: boolean; className?: string }) {
  const ink = tone === "ink";
  return (
    <section id={id} className={cx("scroll-mt-16", TONES[tone], className)}>
      <div className={cx("wrap py-16 md:py-24", side && "grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16")}>
        <div>
          <h2 className={cx("t-h2 max-w-2xl", ink && "text-white")}>{title}</h2>
          {intro && <div className={cx("t-lead mt-4 max-w-xl", ink && "text-white/75")}>{intro}</div>}
        </div>
        {children && <div className={cx(!side && "mt-10 md:mt-12", side && "lg:pt-2")}>{children}</div>}
      </div>
    </section>
  );
}

/** Ouverture des pages intérieures : titre à gauche, explication à droite sur grand écran. */
export function PageHero({ title, intro, children }: { title: ReactNode; intro?: ReactNode; children?: ReactNode }) {
  return (
    <div className="border-b border-line bg-surface">
      <div className="wrap pb-10 pt-10 md:pb-14 md:pt-20">
        <div className="grid items-end gap-x-16 gap-y-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <h1 className="t-h1">{title}</h1>
          {intro && <div className="t-lead max-w-xl lg:pb-1.5">{intro}</div>}
        </div>
        {children && <div className="mt-8">{children}</div>}
      </div>
    </div>
  );
}

/** Fin de page : une action principale, et une personne à qui parler. */
export function CallToAction({ title = "Le prochain rendez-vous peut se prendre sans vous.", text = "14 jours gratuits, sans carte bancaire. Votre page est prête en une dizaine de minutes.", href = "/inscription", label = "Créer ma page de réservation" }:
  { title?: string; text?: string; href?: string; label?: string }) {
  return (
    <section className="bg-signal text-ink">
      <div className="wrap grid items-end gap-8 py-14 md:py-20 lg:grid-cols-[minmax(0,7fr)_auto]">
        <div>
          <h2 className="t-h2 max-w-2xl">{title}</h2>
          <p className="mt-4 max-w-xl text-lg text-ink">{text}</p>
        </div>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center lg:flex-col lg:items-start">
          <Link href={href} className={buttonClass("primary", "lg")}>{label}</Link>
          <Link href="/contact" className="py-1 font-medium text-ink underline decoration-ink/40 decoration-2 underline-offset-4 hover:decoration-ink">Je préfère qu&apos;on me rappelle</Link>
        </div>
      </div>
    </section>
  );
}

/** Questions et réponses, en accordéon natif. */
export function Faq({ items, className }: { items: readonly (readonly [string, string])[]; className?: string }) {
  return (
    <div className={cx("divide-y divide-line border-y border-line", className)}>
      {items.map(([q, a]) => (
        <details key={q}>
          <summary className="flex items-start justify-between gap-6 py-4 font-medium text-ink md:py-5 md:text-lg">{fr(q)}<span aria-hidden className="plus mt-1.5 text-ink-muted" /></summary>
          <p className="answer max-w-2xl pb-5 pr-8 text-ink-muted">{fr(a)}</p>
        </details>
      ))}
    </div>
  );
}

/** Capture réelle du produit (générée depuis l'espace de démonstration), en WebP et en deux tailles. */
export function Capture({ src, alt, width, height, className, eager }: { src: string; alt: string; width: number; height: number; className?: string; eager?: boolean }) {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const mobile = width < height;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`${base}/captures/${src}.webp`} srcSet={mobile ? undefined : `${base}/captures/${src}-s.webp 960w, ${base}/captures/${src}.webp 1920w`}
      sizes={mobile ? undefined : "(min-width: 1024px) 720px, 100vw"} alt={alt} width={width} height={height}
      loading={eager ? "eager" : "lazy"} decoding="async" className={cx("h-auto w-full", className)} />
  );
}

/** Écran d'ordinateur, sans fausse barre de navigateur. Sur téléphone, recadré sur le contenu (sans le menu) pour rester lisible. */
export const Screen = ({ src, alt, className }: { src: string; alt: string; className?: string }) => (
  <figure className={cx("overflow-hidden rounded-frame border border-line-strong bg-surface max-md:aspect-[5/4]", className)}><Capture src={src} alt={alt} width={1280} height={800} className="max-md:-ml-[30%] max-md:w-[165%] max-md:max-w-none" /></figure>
);

/** Écran de téléphone, coupé en bas par le panneau qui le porte. */
export const PhoneScreen = ({ src, alt, className, tone = "mist" }: { src: string; alt: string; className?: string; tone?: "mist" | "signal" | "ink" }) => (
  <figure className={cx("overflow-hidden rounded-frame px-6 pt-8 md:px-10 md:pt-12", tone === "signal" ? "bg-signal" : tone === "ink" ? "bg-ink" : "bg-sunken", className)}>
    <div className="mx-auto max-h-[460px] max-w-[290px] overflow-hidden rounded-t-[1.75rem] border-x-[7px] border-t-[7px] border-ink bg-surface ring-1 ring-white/20">
      <Capture src={src} alt={alt} width={390} height={844} />
    </div>
  </figure>
);
