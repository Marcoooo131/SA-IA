// Les en-têtes. Chacun a sa propre construction : ce ne sont pas des variantes de couleur d'un même bandeau.
import { ArrowDown, Check, Clock, MapPin, Phone } from "lucide-react";
import { Fragment } from "react";
import { RatingBadge } from "@/components/Stars";
import { TRADES } from "@/lib/directory";
import { FONTS, type PageDesign, type Photo, type Theme, breadth, fitWord, random, toneVars } from "@/lib/page-design";
import type { PublicPageData } from "@/lib/public";
import { withBase } from "@/lib/routes";
import { Artwork } from "./Artwork";
import { Slideshow } from "./Interactive";
import { Pic } from "./Pic";

export type HeroProps = { page: PublicPageData; d: PageDesign; th: Theme; covers: Photo[]; cta: string; still?: boolean };

export const tradeLabel = (page: PublicPageData) => TRADES.find((t) => t.key === page.vertical)?.label ?? "";
const where = (page: PublicPageData) => page.directory?.city ?? "";

function Name({ p, className, style, cut }: { p: HeroProps; className?: string; style?: React.CSSProperties; cut?: boolean }) {
  // Magazine : le fond de chaque ligne est une couche à part, sinon il mordrait sur la ligne du dessus.
  const Cut = cut ? "span" : Fragment, cp = cut ? { className: "pp-cut-text relative" } : {}, under = cut && <span aria-hidden className="absolute inset-x-0 top-0 block select-none text-transparent"><span className="pp-cut">{p.page.name}</span></span>;
  if (p.d.intro !== "lettres" || p.still) return <h1 className={`${cut ? "relative" : ""} ${className ?? ""}`} style={style}>{under}<Cut {...cp}>{p.page.name}</Cut></h1>;
  let i = 0;
  return (
    <h1 className={`${cut ? "relative" : ""} ${className ?? ""}`} style={style} aria-label={p.page.name}>
      {under}<Cut {...cp}>{p.page.name.split(" ").map((w, k) => <span key={k} aria-hidden>{k > 0 && " "}<span className="inline-block whitespace-nowrap">{[...w].map((c, j) => <span key={j} className="pp-letter" style={{ ["--i" as string]: i++ }}>{c}</span>)}</span></span>)}</Cut>
    </h1>
  );
}

function Cta({ p, on, className = "" }: { p: HeroProps; on?: "brand" | "photo" | "accent"; className?: string }) {
  const { page, cta } = p;
  if (page.external_booking) return <a className={`pp-cta ${className}`} data-on={on} href={page.external_booking.url} target="_blank" rel="noopener">{cta}</a>;
  if (!page.accepting_bookings) return page.profile.phone ? <a className={`pp-cta ${className}`} data-on={on} href={`tel:${page.profile.phone}`}><Phone aria-hidden className="h-4 w-4" />Appeler</a> : null;
  return <a className={`pp-cta ${className}`} data-on={on} href="#reserver">{cta}</a>;
}
const Tel = ({ p, className = "" }: { p: HeroProps; className?: string }) => p.page.profile.phone ? <a href={`tel:${p.page.profile.phone}`} className={`inline-flex min-h-11 items-center gap-2 whitespace-nowrap font-medium underline-offset-4 hover:underline ${className}`}><Phone aria-hidden className="h-4 w-4" />{p.page.profile.phone}</a> : null;
const Rate = ({ p, className = "" }: { p: HeroProps; className?: string }) => p.page.rating ? <a href="#avis" className={`inline-block text-sm hover:underline ${className}`}><RatingBadge rating={p.page.rating} /></a> : null;
const LogoImg = ({ p, className = "h-16 w-16" }: { p: HeroProps; className?: string }) => p.page.branding.logo_url
  // eslint-disable-next-line @next/next/no-img-element
  ? <img src={p.page.branding.logo_url} alt={`Logo ${p.page.name}`} className={`shrink-0 rounded-card bg-white object-contain p-1.5 ${className}`} /> : null;
const Plus = ({ p, className = "" }: { p: HeroProps; className?: string }) => p.page.profile.reassurance?.length ? (
  <ul className={`flex flex-wrap gap-x-5 gap-y-1.5 text-sm ${className}`}>{p.page.profile.reassurance.map((r) => <li key={r} className="inline-flex items-center gap-1.5"><Check aria-hidden className="h-4 w-4" />{r}</li>)}</ul>) : null;
/** Photo n° i, ou l'illustration du métier s'il n'y en a pas. */
const Visual = ({ p, i = 0, eager, tone, className = "h-full w-full object-cover", sizes }: { p: HeroProps; i?: number; eager?: boolean; tone?: "brand" | "paper"; className?: string; sizes?: string }) => {
  const all = [...p.covers, ...p.d.gallery], photo = all[i];
  return photo ? <Pic slug={p.page.slug} photo={photo} eager={eager} className={className} sizes={sizes} /> : <Artwork seed={p.d.seed + i * 13} vertical={p.page.vertical} tone={tone} className={className} />;
};
/** Bandeau des prestations. */
export function Marquee({ p, className = "" }: { p: HeroProps; className?: string }) {
  const names = p.page.services.slice(0, 12).map((s) => s.name.replace(/\s*\(.*?\)\s*/g, "")); if (names.length < 2) return null;
  const row = <>{names.map((n, i) => <span key={i} className="inline-flex items-center">{n}<svg aria-hidden viewBox="0 0 24 24" className="mx-6 h-[.55em] w-[.55em]" fill="currentColor"><path d="M12 0l2.6 9.4L24 12l-9.4 2.6L12 24l-2.6-9.4L0 12l9.4-2.6z" /></svg></span>)}</>;
  const move = p.d.motion === "bandeau" && !p.still;
  return <div className={`pp-marquee pp-display ${className}`} data-move={move || undefined} aria-label="Prestations"><div><span className="inline-flex min-w-[50%] shrink-0 justify-around">{row}</span><span aria-hidden className="inline-flex min-w-[50%] shrink-0 justify-around">{row}</span></div></div>;
}

function Classique(p: HeroProps) {
  const { page, covers } = p, cover = covers[0];
  return (
    <header className="pp-hero relative isolate overflow-hidden bg-[var(--brand)] text-[var(--brand-fg)]">
      {cover && <>
        <div className="absolute inset-0 -z-20"><Slideshow slug={page.slug} photos={covers} still={p.still} /></div>
        {/* Voile à la couleur de l'entreprise : le texte reste lisible quelle que soit la photo. */}
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[var(--brand)] via-[var(--brand)]/80 to-[var(--brand)]/35" />
      </>}
      <div className={`mx-auto max-w-5xl px-5 ${cover ? "pb-8 pt-24 md:pb-12 md:pt-36" : "py-8 md:py-12"}`}>
        <div className="flex items-center gap-4">
          {page.branding.logo_url ? <LogoImg p={p} className="h-16 w-16 shadow-float md:h-20 md:w-20" />
            : <span className="grid h-14 w-14 shrink-0 place-items-center rounded-card bg-[var(--brand-fg)]/15 text-2xl font-semibold">{page.name.slice(0, 1)}</span>}
          <div>
            <Name p={p} className="text-[calc(1.7rem*var(--pp-size))] md:text-[calc(2.8rem*var(--pp-size))]" />
            <Rate p={p} className="mt-1" />
          </div>
        </div>
        {page.profile.tagline && <p className="mt-3 max-w-2xl text-lg text-[var(--brand-fg)]/85">{page.profile.tagline}</p>}
        {!!page.profile.reassurance?.length && <ul className="mt-4 flex flex-wrap gap-2">{page.profile.reassurance.map((r) => <li key={r} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-fg)]/15 px-3 py-1 text-sm"><Check aria-hidden className="h-3.5 w-3.5" />{r}</li>)}</ul>}
      </div>
    </header>
  );
}

function Cinema(p: HeroProps) {
  const has = p.covers.length > 0;
  return (
    <header className={`pp-hero relative isolate flex flex-col justify-end overflow-hidden ${has ? "bg-black text-white" : "bg-[var(--brand)] text-[var(--brand-fg)]"}`} style={{ minHeight: "calc(var(--vh) * .9)" }}>
      <div className="absolute inset-0 -z-20">{has ? <Slideshow slug={p.page.slug} photos={p.covers} still={p.still} /> : <Artwork seed={p.d.seed} vertical={p.page.vertical} className="h-full w-full" />}</div>
      <div className="absolute inset-0 -z-10" style={{ background: has ? "linear-gradient(to top, rgb(0 0 0 / .86) 0%, rgb(0 0 0 / .58) 34%, rgb(0 0 0 / .12) 68%, rgb(0 0 0 / .3) 100%)" : "linear-gradient(to top, var(--brand) 12%, color-mix(in srgb, var(--brand) 78%, transparent) 46%, transparent 85%)" }} />
      <div className="flex items-start justify-between gap-4 px-5 pt-5 md:px-12 md:pt-8"><LogoImg p={p} className="h-14 w-14 md:h-20 md:w-20" /><Rate p={p} className="ml-auto" /></div>
      <div className="mt-auto px-5 pb-8 pt-40 md:px-12 md:pb-14">
        <Name p={p} style={{ fontSize: fitWord(p.page.name, p.d.font, 88, 10) }} />
        <div className="mt-5 flex flex-col gap-6 md:mt-7 md:flex-row md:items-end md:justify-between">
          <div>{p.page.profile.tagline && <p className="max-w-xl text-lg md:text-xl">{p.page.profile.tagline}</p>}<Plus p={p} className="mt-3 opacity-90" /></div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2"><Cta p={p} on={has ? "photo" : "brand"} className="max-md:w-full" /><Tel p={p} /></div>
        </div>
      </div>
    </header>
  );
}

function Magazine(p: HeroProps) {
  const { page } = p;
  return (
    <header className="pp-hero mx-auto max-w-7xl px-5 pb-10 pt-4 md:px-10 md:pb-16 md:pt-6">
      <div className="flex items-center justify-between gap-4 border-b-2 border-ink pb-3 text-sm">
        <span className="flex items-center gap-3 font-medium"><LogoImg p={p} className="h-10 w-10" />{[tradeLabel(page), where(page)].filter(Boolean).join(", ") || page.profile.service_area}</span>
        {page.rating ? <Rate p={p} /> : <Tel p={p} className="!min-h-0" />}
      </div>
      <div className="relative mt-4 grid md:mt-6 md:grid-cols-12">
        <div className="pp-mask aspect-[4/5] max-h-[70svh] w-[86%] justify-self-end md:col-span-7 md:col-start-6 md:row-start-1 md:aspect-[8/7] md:max-h-none md:w-full" data-mask={p.d.mask === "cercle" || p.d.mask === "galet" ? "droit" : p.d.mask}><div className="pp-deep h-full w-full"><Visual p={p} eager sizes="(min-width: 768px) 58vw, 86vw" /></div></div>
        <div className="relative z-10 -mt-24 md:col-span-9 md:col-start-1 md:row-start-1 md:mt-0 md:self-end md:pb-12">
          <Name p={p} cut style={{ fontSize: fitWord(page.name, p.d.font, 78, 8.6), lineHeight: 1.12 }} />
        </div>
      </div>
      <div className="mt-6 grid gap-6 md:mt-8 md:grid-cols-12 md:items-start">
        {page.profile.tagline && <p className="pp-display text-[calc(1.5rem*var(--pp-size))] !normal-case !leading-snug md:col-span-6 md:text-[calc(2rem*var(--pp-size))]">{page.profile.tagline}</p>}
        <div className="md:col-span-5 md:col-start-8"><Plus p={p} className="mb-5 text-ink-muted" /><div className="flex flex-wrap items-center gap-x-6 gap-y-2"><Cta p={p} className="max-md:w-full" />{page.rating && <Tel p={p} />}</div></div>
      </div>
    </header>
  );
}

/** Panneau fixe du modèle « Côte à côte » (le contenu défile à droite). */
function Duo(p: HeroProps) {
  const has = p.covers.length > 0;
  return (
    <header className={`pp-hero relative isolate flex flex-col justify-end overflow-hidden md:sticky md:top-0 md:h-[var(--vh)] ${has ? "bg-black text-white" : "bg-[var(--brand)] text-[var(--brand-fg)]"}`} style={{ minHeight: "calc(var(--vh) * .68)" }}>
      <div className="absolute inset-0 -z-20">{has ? <Slideshow slug={p.page.slug} photos={p.covers} still={p.still} /> : <Artwork seed={p.d.seed} vertical={p.page.vertical} className="h-full w-full" />}</div>
      <div className="absolute inset-0 -z-10" style={{ background: has ? "linear-gradient(to top, rgb(0 0 0 / .82), rgb(0 0 0 / .4) 42%, transparent 78%)" : "linear-gradient(to top, var(--brand) 16%, color-mix(in srgb, var(--brand) 70%, transparent) 50%, transparent 90%)" }} />
      <LogoImg p={p} className="absolute left-5 top-5 h-16 w-16 md:left-10 md:top-10 md:h-20 md:w-20" />
      <div className="px-5 pb-16 pt-32 md:px-10 md:pb-10">
        <Name p={p} style={{ fontSize: fitWord(p.page.name, p.d.font, 84, 6) }} />
        {p.page.profile.tagline && <p className="mt-4 max-w-md text-lg">{p.page.profile.tagline}</p>}
        <Rate p={p} className="mt-3" /><Plus p={p} className="mt-4 opacity-90" />
        <div className="mt-5 flex flex-wrap items-center gap-x-6 md:mt-7"><Cta p={p} on={has ? "photo" : "brand"} className="md:hidden" /><Tel p={p} /></div>
      </div>
    </header>
  );
}

function Mosaique(p: HeroProps) {
  const tile = "relative overflow-hidden rounded-frame";
  return (
    <header className="pp-hero p-2 md:p-3">
      <div className="grid auto-rows-[43cqw] grid-cols-2 grid-rows-[minmax(43cqw,auto)] gap-2 md:auto-rows-[21cqw] md:grid-rows-none md:grid-cols-4 md:gap-3">
        <div className={`${tile} col-span-2 flex flex-col justify-between bg-[var(--brand)] p-5 text-[var(--brand-fg)] md:p-[2.4cqw]`}>
          <div className="mb-4 flex items-start justify-between gap-3"><LogoImg p={p} className="h-12 w-12 md:h-16 md:w-16" /><Rate p={p} className="ml-auto" /></div>
          <div><Name p={p} style={{ fontSize: `min(${fitWord(p.page.name, p.d.font, 78, 6)}, 3.6rem)` }} className="md:!text-[length:min(4.4cqw,4.6rem)]" />{p.page.profile.tagline && <p className="mt-2 line-clamp-2 text-sm md:text-lg">{p.page.profile.tagline}</p>}</div>
        </div>
        <div className={`${tile} pp-slide col-span-2 row-span-2`} data-on><Visual p={p} eager sizes="(min-width: 768px) 50vw, 100vw" /></div>
        <div className={tile}><Visual p={p} i={1} tone="paper" sizes="(min-width: 768px) 25vw, 50vw" /></div>
        {p.page.accepting_bookings || p.page.external_booking ? (
          <a href={p.page.external_booking?.url ?? "#reserver"} className={`${tile} flex flex-col justify-between bg-[var(--brand-accent)] p-4 text-[var(--accent-fg)] transition-transform hover:-translate-y-0.5 md:p-6`}>
            <ArrowDown aria-hidden className="h-7 w-7 md:h-10 md:w-10" /><span className="pp-display text-[calc(1.35rem*var(--pp-size))] md:text-[calc(2.2rem*var(--pp-size))]">{p.cta}</span>
          </a>) : <div className={tile}><Visual p={p} i={2} tone="paper" sizes="50vw" /></div>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 px-3 pt-3"><Plus p={p} className="text-ink-muted" /><Tel p={p} /></div>
    </header>
  );
}

function Carte(p: HeroProps) {
  const { page } = p, l = p.d.links, row = "flex min-h-13 w-full items-center justify-center gap-2 rounded-[inherit] px-4 py-3 text-center font-medium";
  const round = p.d.corners === "rond" ? "rounded-full" : "rounded-control";
  const link = (href: string, text: string, Icon?: typeof Phone) => <li key={text} className={`${round} border border-line-strong bg-surface transition-colors hover:border-[var(--brand-text)]`}><a className={row} href={href} {...(href.startsWith("http") ? { target: "_blank", rel: "noopener" } : {})}>{Icon && <Icon aria-hidden className="h-4 w-4" />}{text}</a></li>;
  return (
    <header className="pp-hero mx-auto max-w-lg px-5 pb-4 pt-10 text-center md:pt-16">
      <div className={`pp-mask mx-auto w-44 md:w-52 ${p.d.mask === "cercle" ? "" : "aspect-[4/5]"}`} data-mask={p.d.mask}><Visual p={p} eager sizes="210px" /></div>
      {page.branding.logo_url && <LogoImg p={p} className="relative mx-auto -mt-8 h-16 w-16 shadow-float" />}
      <Name p={p} className="mt-6" style={{ fontSize: fitWord(page.name, p.d.font, 92, 3.8) }} />
      {page.profile.tagline && <p className="mx-auto mt-3 max-w-sm text-lg text-ink-muted">{page.profile.tagline}</p>}
      <Rate p={p} className="mt-2" />
      <ul className="mt-7 space-y-2.5">
        <li><Cta p={p} className="w-full" /></li>
        {page.profile.phone && page.accepting_bookings && link(`tel:${page.profile.phone}`, "Appeler", Phone)}
        {page.profile.address && link(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([page.name, page.profile.address, where(page)].filter(Boolean).join(" "))}`, "Venir", MapPin)}
        {l.instagram && link(`https://www.instagram.com/${l.instagram}`, "Instagram")}
        {l.tiktok && link(`https://www.tiktok.com/@${l.tiktok}`, "TikTok")}
        {l.facebook && link(l.facebook, "Facebook")}
        {l.site && link(l.site, "Site internet")}
      </ul>
      <Plus p={p} className="mt-5 justify-center text-ink-muted" />
    </header>
  );
}

/** Répartit les mots en lignes de longueur proche : « Coup / de Tête » plutôt que trois lignes. */
function stack(name: string): string[] {
  const words = name.split(/\s+/), max = Math.max(...words.map((w) => w.length)) + 1, out: string[] = [];
  for (const w of words) { const last = out[out.length - 1]; if (last !== undefined && last.length + 1 + w.length <= max) out[out.length - 1] = `${last} ${w}`; else out.push(w); }
  return out;
}

function Affiche(p: HeroProps) {
  const { page } = p, has = p.covers.length > 0, lines = stack(page.name), long = lines.reduce((a, b) => (breadth(b) > breadth(a) ? b : a)).replace(/ /g, "i");
  // Le titre tient dans la largeur ET dans la hauteur de l'écran, quel que soit le nom.
  const size = (share: number) => `min(${fitWord(long, p.d.font, share, 22)}, calc(var(--vh) * ${(0.56 / lines.length / FONTS[p.d.font].lead).toFixed(3)}))`;
  const title = (share: number, cls: string, head: boolean) => { const H = head ? "h1" : "p"; let i = 0; return (
    <H aria-hidden={!head || undefined} aria-label={head ? page.name : undefined} className={`pp-display ${cls}`} style={{ fontSize: size(share), lineHeight: "calc(var(--pp-lead) * .94)" }}>
      {lines.map((l, k) => <span key={k} aria-hidden className="block whitespace-nowrap">{p.d.intro === "lettres" && !p.still ? [...l].map((c, j) => <span key={j} className="pp-letter whitespace-pre" style={{ ["--i" as string]: i++ }}>{c}</span>) : l}</span>)}</H>); };
  return (
    <header className="pp-hero relative overflow-hidden bg-[var(--brand)] text-[var(--brand-fg)]">
      <div className="flex min-h-[calc(var(--vh)*.82)] flex-col px-4 pt-5 md:px-8 md:pt-8">
        <div className="flex items-start justify-between gap-4 text-sm font-medium"><span className="flex items-center gap-3"><LogoImg p={p} className="h-12 w-12" />{tradeLabel(page)}</span><span className="text-right">{where(page) || <Rate p={p} />}</span></div>
        <div className="my-auto items-center justify-between gap-8 py-8 md:flex">
          {title(92, has ? "md:hidden" : "", true)}{has && title(60, "max-md:hidden", false)}
          {has && <div className="pp-mask w-3/4 shrink-0 rotate-3 shadow-float max-md:mt-6 max-md:-rotate-2 md:w-[29cqw]" data-mask={p.d.mask} style={{ aspectRatio: p.d.mask === "cercle" ? 1 : "5 / 4" }}><Visual p={p} eager sizes="(min-width: 768px) 29vw, 75vw" /></div>}
        </div>
        <div className="flex flex-col gap-5 pb-7 md:flex-row md:items-end md:justify-between md:pb-10">
          <div className="max-w-xl">{page.profile.tagline && <p className="text-xl md:text-2xl">{page.profile.tagline}</p>}<Plus p={p} className="mt-3" />{where(page) && <Rate p={p} className="mt-3" />}</div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2"><Tel p={p} /><Cta p={p} on="accent" className="pp-badge max-md:w-full md:-rotate-3 md:px-9 md:py-5 md:text-xl" /></div>
        </div>
      </div>
      <Marquee p={p} className="border-t-2 border-[var(--brand-fg)] py-3 text-[calc(1.3rem*var(--pp-size))] md:text-[calc(2rem*var(--pp-size))]" />
    </header>
  );
}

function Atelier(p: HeroProps) {
  const { page } = p, r = random(p.d.seed), cell = "border-[var(--brand-text)]/40 px-3 py-2.5 text-sm";
  const box = [["Métier", tradeLabel(page)], ["Secteur", page.profile.service_area || where(page)], ["Téléphone", page.profile.phone], ["Horaires", page.profile.opening_hours?.split("\n")[0]]].filter(([, v]) => v) as [string, string][];
  const dim = (text: string, cls = "") => <div aria-hidden className={`flex items-center gap-2 text-xs text-[var(--brand-text)] ${cls}`}><span className="h-3 w-px bg-current" /><span className="h-px flex-1 bg-current" /><span>{text}</span><span className="h-px flex-1 bg-current" /><span className="h-3 w-px bg-current" /></div>;
  const mm = 800 + Math.round(r() * 60) * 20;
  return (
    <header className="pp-hero mx-auto max-w-7xl p-3 md:p-8">
      <div className="relative border-[1.5px] border-[var(--brand-text)] bg-paper/70">
        <div className="grid md:grid-cols-[minmax(0,21fr)_minmax(0,13fr)]">
          <div className="flex flex-col p-5 md:p-10">
            <LogoImg p={p} className="mb-6 h-16 w-16" />
            <Name p={p} className="text-[var(--brand-text)]" style={{ fontSize: `min(${fitWord(page.name, p.d.font, 80, 7)}, max(3.4rem, ${fitWord(page.name, p.d.font, 48, 7)}))` }} />
            {dim(`${mm} mm`, "mt-4")}
            {page.profile.tagline && <p className="mt-6 max-w-lg text-lg md:text-xl">{page.profile.tagline}</p>}
            <Plus p={p} className="mt-4 text-ink-muted" /><Rate p={p} className="mt-4" />
            <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-2 pt-8"><Cta p={p} className="max-md:w-full" /></div>
          </div>
          <div className="relative min-h-72 border-t-[1.5px] border-[var(--brand-text)] p-4 md:border-l-[1.5px] md:border-t-0 md:p-7">
            <div className="relative h-full min-h-64">
              <div className="pp-mask absolute inset-0 !rounded-none" data-mask={p.d.mask === "biseau" ? "biseau" : "droit"}><Visual p={p} eager sizes="(min-width: 768px) 42vw, 92vw" /></div>
              {["-left-2 -top-2 border-l-2 border-t-2", "-right-2 -top-2 border-r-2 border-t-2", "-bottom-2 -left-2 border-b-2 border-l-2", "-bottom-2 -right-2 border-b-2 border-r-2"].map((c) => <span key={c} aria-hidden className={`absolute h-6 w-6 border-[var(--brand-accent)] ${c}`} />)}
            </div>
          </div>
        </div>
        {box.length > 0 && <dl className="grid grid-cols-2 border-t-[1.5px] border-[var(--brand-text)] md:flex">{box.map(([k, v], i) => <div key={k} className={`${cell} md:flex-1 ${i % 2 ? "border-l" : ""} ${i > 1 ? "border-t md:border-t-0" : ""} ${i ? "md:border-l" : ""}`}><dt className="text-xs text-ink-muted">{k}</dt><dd className="font-medium">{k === "Téléphone" ? <a className="underline-offset-4 hover:underline" href={`tel:${v}`}>{v}</a> : v}</dd></div>)}</dl>}
      </div>
    </header>
  );
}

function Devanture(p: HeroProps) {
  const { page, th } = p, enc = (c: string) => encodeURIComponent(c);
  const stripe = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='120' preserveAspectRatio='none' viewBox='0 0 160 120'%3E%3Cpath d='M0 0H80V92A40 28 0 0 1 0 92Z' fill='${enc(th.colors.accent)}'/%3E%3Cpath d='M80 0H160V92A40 28 0 0 1 80 92Z' fill='%23fffdf8'/%3E%3C/svg%3E")`;
  return (
    <header className="pp-hero overflow-hidden" style={{ background: "color-mix(in srgb, var(--brand) 14%, var(--color-paper))" }}>
      <div className="mx-auto max-w-6xl md:px-8 md:pt-10">
        <div className="relative z-10 flex min-h-36 flex-col items-center justify-center gap-1 bg-[var(--brand)] px-5 py-7 text-center text-[var(--brand-fg)] md:min-h-44 md:rounded-t-card">
          <LogoImg p={p} className="mb-2 h-14 w-14" />
          <Name p={p} style={{ fontSize: fitWord(page.name, p.d.font, 84, 6) }} />
          <p className="mt-3 text-sm md:text-base">{[tradeLabel(page), where(page)].filter(Boolean).join(", ")}</p>
        </div>
        <div aria-hidden className="pp-awning relative z-10 -mx-2 md:-mx-6" style={{ backgroundImage: stripe }} />
        <div className="relative -mt-8 bg-[var(--brand)] p-4 pt-12 md:-mt-10 md:grid md:grid-cols-[minmax(0,21fr)_minmax(0,13fr)] md:gap-6 md:p-8 md:pb-0 md:pt-16">
          <div className="pp-mask relative aspect-[4/3] md:mb-8 md:aspect-auto md:min-h-[26rem]" data-mask={p.d.mask === "arche" ? "arche" : "droit"} style={p.d.mask === "arche" ? { borderRadius: "min(18cqw, 12rem) min(18cqw, 12rem) 0 0" } : undefined}>
            <Visual p={p} eager tone="paper" sizes="(min-width: 768px) 60vw, 92vw" />
            <span aria-hidden className="absolute inset-0" style={{ background: "linear-gradient(115deg, rgb(255 255 255 / .28) 0 12%, transparent 12% 20%, rgb(255 255 255 / .16) 20% 24%, transparent 24%)" }} />
          </div>
          {/* La porte, avec sa pancarte */}
          <div className="relative mt-4 flex flex-col items-center bg-paper px-5 pb-7 pt-12 text-center md:mt-0 md:rounded-t-card md:pt-16">
            <span aria-hidden className="absolute top-0 h-12 w-px bg-ink/50 md:h-16" />
            <div className="pp-hang w-full max-w-xs rounded-card border-2 border-[var(--brand-text)] bg-surface p-5 shadow-float">
              <p className="pp-display text-[calc(1.6rem*var(--pp-size))]">Réservez à toute heure</p>
              {page.profile.tagline && <p className="mt-2 text-ink-muted">{page.profile.tagline}</p>}
              <Cta p={p} className="mt-4 w-full" />
            </div>
            <Rate p={p} className="mt-5" /><Tel p={p} className="mt-2" /><Plus p={p} className="mt-3 justify-center text-ink-muted" />
          </div>
        </div>
      </div>
      <div aria-hidden className="h-4 bg-ink/70 md:h-5" />
      {p.d.motion === "bandeau" && <Marquee p={p} className="bg-[var(--brand-accent)] py-2.5 text-[calc(1.15rem*var(--pp-size))] text-[var(--accent-fg)]" />}
    </header>
  );
}

function Galet(p: HeroProps) {
  const { page } = p, r = random(p.d.seed + 3), blob = () => { const v = () => 38 + Math.round(r() * 24), a = v(), b = v(), c = v(), e = v(); return `${a}% ${100 - a}% ${b}% ${100 - b}% / ${c}% ${e}% ${100 - e}% ${100 - c}%`; };
  const shape = (i: number) => p.d.mask === "cercle" ? "50%" : p.d.mask === "arche" && i === 0 ? "999px 999px 3rem 3rem" : blob();
  return (
    <header className="pp-hero relative isolate overflow-hidden px-5 pb-10 pt-8 md:px-10 md:pb-16 md:pt-12">
      <span aria-hidden className="absolute -right-24 -top-32 -z-10 h-[34rem] w-[40rem] md:h-[52rem] md:w-[60rem]" style={{ background: "color-mix(in srgb, var(--brand) 13%, var(--color-paper))", borderRadius: blob() }} />
      <div className="mx-auto grid max-w-6xl items-center gap-8 md:grid-cols-[1fr_1.05fr] md:gap-14">
        <div className="relative md:order-2">
          <div className="pp-slide mx-auto aspect-square w-[88%] overflow-hidden md:w-full" data-on style={{ borderRadius: shape(0) }}><Visual p={p} eager sizes="(min-width: 768px) 46vw, 88vw" /></div>
          <div className="absolute -bottom-4 left-0 w-[38%] overflow-hidden border-[6px] border-paper md:-bottom-8 md:-left-10 md:border-8" style={{ borderRadius: shape(1), aspectRatio: "1" }}><Visual p={p} i={1} tone="paper" sizes="(min-width: 768px) 18vw, 38vw" /></div>
        </div>
        <div>
          <LogoImg p={p} className="mb-5 h-16 w-16" />
          <Name p={p} style={{ fontSize: `min(${fitWord(page.name, p.d.font, 88, 6)}, max(3rem, ${fitWord(page.name, p.d.font, 42, 6)}))` }} />
          {page.profile.tagline && <p className="mt-4 max-w-md text-lg text-ink-muted md:text-xl">{page.profile.tagline}</p>}
          <Rate p={p} className="mt-3" />
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2"><Cta p={p} className="max-md:w-full" /><Tel p={p} /></div>
          <Plus p={p} className="mt-5 text-ink-muted" />
        </div>
      </div>
    </header>
  );
}

/** La ville derrière la vitre : de nuit, ou au lever du jour quand la page est claire. */
function City({ dark, eager }: { dark: boolean; eager?: boolean }) {
  const f = (n: string) => withBase(`/decor/page-${n}${dark ? "nuit" : "aube"}`);
  return (
    <picture className="pp-city" aria-hidden>
      <source media="(max-aspect-ratio: 1/1)" type="image/avif" srcSet={`${f("p-")}.avif`} /><source media="(max-aspect-ratio: 1/1)" type="image/webp" srcSet={`${f("p-")}.webp`} /><source type="image/avif" srcSet={`${f("")}.avif`} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${f("")}.webp`} alt="" loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" />
    </picture>
  );
}
const maps = (page: PublicPageData) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([page.name, page.profile.address, where(page)].filter(Boolean).join(" "))}`;
/** Plaques de verre : seulement ce que l'entreprise a renseigné. */
function Plaques({ p, className = "" }: { p: HeroProps; className?: string }) {
  const { profile: f } = p.page, hours = f.opening_hours?.split("\n").filter(Boolean) ?? [];
  const list = [
    f.address && { k: "Adresse", v: [f.address, where(p.page) && !f.address.includes(where(p.page)) ? where(p.page) : ""].filter(Boolean).join(", "), Icon: MapPin, href: maps(p.page) },
    !f.address && f.service_area && { k: "Zone", v: f.service_area, Icon: MapPin },
    hours[0] && { k: "Horaires", v: hours.slice(0, 2).join(", "), Icon: Clock },
    f.phone && { k: "Téléphone", v: f.phone, Icon: Phone, href: `tel:${f.phone}` },
  ].filter(Boolean) as { k: string; v: string; Icon: typeof Phone; href?: string }[];
  if (!list.length) return null;
  return (
    <ul className={`pp-plaques ${className}`}>{list.map(({ k, v, Icon, href }, i) => {
      const inner = <><span aria-hidden className="pp-plaque-icon"><Icon className="h-5 w-5" strokeWidth={1.75} /></span><span className="min-w-0"><span className="block text-sm opacity-80">{k}</span><span className="block font-medium">{v}</span></span></>;
      return <li key={k} className="pp-verre" style={{ ["--i" as string]: i }}>{href ? <a href={href} {...(href.startsWith("http") ? { target: "_blank", rel: "noopener" } : {})}>{inner}</a> : <div>{inner}</div>}</li>; })}</ul>
  );
}

/** Page de base : le bureau de nuit du site Veanio, à la lumière de l'entreprise. */
function Nuit(p: HeroProps) {
  const { page, covers, th } = p, over = [tradeLabel(page), where(page)].filter(Boolean).join(", ");
  return (
    <header className="pp-hero pp-nuit" data-photo={covers.length > 0 || undefined}>
      <div className="pp-nuit-fond">{covers.length ? <Slideshow slug={page.slug} photos={covers} still={p.still} /> : <div className="pp-deep pp-slide absolute inset-0" data-on><City dark={th.dark} eager={!p.still} /></div>}</div>
      <span aria-hidden className="pp-lueur" />
      <div className="pp-nuit-cadre">
        <div className="min-w-0">
          <LogoImg p={p} className="mb-6 h-16 w-16 md:h-20 md:w-20" />
          {over && <p className="pp-nuit-over">{over}</p>}
          <Name p={p} className="pp-enseigne" style={{ fontSize: `min(${fitWord(page.name, p.d.font, 88, 6.4)}, max(3.4rem, ${fitWord(page.name, p.d.font, 52, 6.4)}))` }} />
          {page.profile.tagline && <p className="pp-nuit-texte">{page.profile.tagline}</p>}
          <Rate p={p} className="mt-4" />
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2"><Cta p={p} className="max-md:w-full" /><Tel p={p} className="md:hidden" /></div>
          <Plus p={p} className="mt-6" />
        </div>
        <Plaques p={p} />
      </div>
    </header>
  );
}

/** Modèle libre : tout vient de `hero`. L'IA, le hasard ou le professionnel en disposent. */
function Libre(p: HeroProps) {
  const { page, d, th } = p, h = d.hero, photos = p.covers.length > 0, city = h.media === "ville", back = h.media === "fond" || city, side = h.media === "cote";
  const onPhoto = h.media === "fond" && photos, vars = onPhoto ? undefined : toneVars(d, th, h.tone);
  const max = h.title === "geant" ? 13 : h.title === "grand" ? 7 : 4, share = side ? (h.title === "sobre" ? 34 : 42) : h.title === "geant" ? 90 : h.title === "grand" ? 62 : 40;
  const size = `min(${fitWord(page.name, d.font, 88, max)}, max(${h.title === "sobre" ? 2.5 : 3}rem, ${fitWord(page.name, d.font, share, max)}))`;
  const over = h.over || [tradeLabel(page), where(page)].filter(Boolean).join(", ");
  return (
    <header className="pp-hero pp-libre" data-tone={vars ? h.tone : undefined} data-place={h.place} data-height={h.height} data-media={h.media} data-photo={onPhoto || undefined} data-ville={(city && th.dark) || undefined} style={vars as React.CSSProperties}>
      {back && <div className="pp-libre-fond">{onPhoto ? <Slideshow slug={page.slug} photos={p.covers} still={p.still} /> : city ? <div className="pp-deep pp-slide absolute inset-0" data-on><City dark={th.dark} eager={!p.still} /></div> : <Artwork seed={d.seed} vertical={page.vertical} tone="paper" className="h-full w-full" />}</div>}
      <div className="pp-libre-cadre">
        <div className="pp-libre-texte">
          <LogoImg p={p} className="mb-6 h-16 w-16 md:h-20 md:w-20" />
          {over && <p className="mb-3 font-medium text-[var(--pp-over)]">{over}</p>}
          <Name p={p} style={{ fontSize: size }} />
          {page.profile.tagline && <p className="mt-5 max-w-xl text-lg md:text-xl">{page.profile.tagline}</p>}
          <Rate p={p} className="mt-4" />
          <div className="pp-libre-actions"><Cta p={p} on={onPhoto ? "photo" : undefined} className="max-md:w-full" /><Tel p={p} /></div>
          <Plus p={p} className="mt-5" />
        </div>
        {(side || h.media === "cadre") && <div className="pp-mask pp-libre-image" data-mask={d.mask}><div className="pp-deep pp-slide h-full w-full" data-on><Visual p={p} eager sizes="(min-width: 768px) 50vw, 92vw" /></div></div>}
      </div>
      {h.plaques && <Plaques p={p} className="pp-plaques-ligne" />}
      {d.motion === "bandeau" && <Marquee p={p} className="border-t border-line py-3 text-[calc(1.3rem*var(--pp-size))] md:text-[calc(1.8rem*var(--pp-size))]" />}
    </header>
  );
}

export const HEROES: Record<PageDesign["template"], (p: HeroProps) => React.ReactNode> = { nuit: Nuit, libre: Libre, classique: Classique, cinema: Cinema, magazine: Magazine, duo: Duo, mosaique: Mosaique, carte: Carte, affiche: Affiche, atelier: Atelier, devanture: Devanture, galet: Galet };
