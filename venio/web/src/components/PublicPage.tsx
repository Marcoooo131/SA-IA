import { LogoMark, buttonClass } from "@/components/ui";
import { LANGUE } from "@/langues/langue";
import { BookingFlow } from "@/components/BookingFlow";
import { PublicHelp } from "@/components/PublicHelp";
import { PublicReviews } from "@/components/PublicReviews";
import Link from "next/link";
import type { ReactNode } from "react";
import { type Photo, type Section, type SectionKey, resolveDesign, toneVars } from "@/lib/page-design";
import { announcements } from "@/lib/promotions";
import type { PublicPageData } from "@/lib/public";
import { HEROES, type HeroProps } from "./page/Heroes";
import { StickyBook } from "./page/Interactive";
import { body, hasContent, titleOf } from "./page/Sections";
import { pageStyle } from "./page/pageStyle";
import "./page/fonts.css";

// Lien « propulsé par » vers la page métier correspondante (maillage interne du site).
const POWERED_BY: Record<string, string> = {
  coiffure: "/logiciel-rendez-vous-coiffeur", ongles: "/logiciel-rendez-vous-prothesiste-ongulaire",
  renovation: "/logiciel-rendez-vous-artisan", menage: "/logiciel-reservation-menage-domicile",
  garde_enfants: "/logiciel-reservation-baby-sitter",
};

export const coversOf = (page: PublicPageData, covers: Photo[]): Photo[] => covers.length ? covers : page.branding.cover_url ? [{ id: page.branding.cover_url }] : [];

/** Page publique d'une entreprise. `booking` : remplace la réservation (aperçu du studio, où rien ne doit être réservé). */
export function PublicPage({ page, booking }: { page: PublicPageData; booking?: ReactNode }) {
  const d = resolveDesign(page.branding.page, page.branding), { th, back, style } = pageStyle(d), t = d.template;
  const cta = d.cta || (page.external_booking ? `Réserver sur ${page.external_booking.provider}` : "Prendre rendez-vous");
  const hero: HeroProps = { page, d, th, covers: coversOf(page, d.covers), cta };
  const Hero = HEROES[t];
  const sec = { page, d }, p = page.profile;
  const notice = d.notice && (!d.notice_until || new Date().toISOString().slice(0, 10) <= d.notice_until) ? d.notice : "";
  const promos = page.accepting_bookings || page.external_booking ? announcements(page.services) : [];
  const shown = d.sections.filter((s) => s.on || s.key === "reservation").map((s) => s.key).filter((k) => hasContent(k, sec));

  const reserve = page.external_booking
    ? <div className="space-y-4 text-center">
        <p className="text-ink-muted">Choisissez votre prestation et votre créneau sur {page.external_booking.provider}.</p>
        <a href={page.external_booking.url} target="_blank" rel="noopener" className={buttonClass("brand", "lg")}>Réserver sur {page.external_booking.provider}</a>
        {p.phone && <p className="text-sm text-ink-muted">Ou appelez-nous au <a className="underline" href={`tel:${p.phone}`}>{p.phone}</a>.</p>}
      </div>
    : page.accepting_bookings
      ? booking ?? <BookingFlow slug={page.slug} tenantName={page.name} timezone={page.timezone} services={page.services} intro={page.flow?.intro} cancelNoticeMin={page.cancel_notice_min ?? 120} smsReminders={!!page.sms_reminders} />
      : <p className="text-ink-muted">La réservation en ligne est momentanément indisponible.{p.phone && <> Contactez-nous au <a className="underline" href={`tel:${p.phone}`}>{p.phone}</a>.</>}</p>;
  const panel = <section id="reserver" className="scroll-mt-4 rounded-frame border border-line bg-surface p-5 shadow-float md:p-8" aria-label="Prise de rendez-vous">
    {page.external_booking && <h2 className="mb-4 text-center">Prendre rendez-vous</h2>}{reserve}</section>;
  const reviews = <PublicReviews slug={page.slug} tenantName={page.name} title={titleOf(d, "avis", page)} />;
  const help = <PublicHelp slug={page.slug} tenantName={page.name} vertical={page.vertical} timezone={page.timezone} directory={page.directory} />;
  // Une entreprise en portugais reçoit aussi des clients francophones : la page se lit dans les deux langues.
  const other = page.language === "pt" && <p className="text-sm"><a className="underline underline-offset-2" lang={LANGUE === "pt" ? "fr" : "pt"} hrefLang={LANGUE === "pt" ? "fr" : "pt-PT"} href={LANGUE === "pt" ? `/r/${page.slug}?lang=fr` : `/pt/r/${page.slug}`}>{LANGUE === "pt" ? "Voir cette page en français" : "Ver esta página em português"}</a></p>;
  const powered = <>{other}<p className="flex items-start gap-1.5 text-xs text-ink-subtle"><LogoMark className="h-4 w-4" /><span>Réservation propulsée par <Link className="underline underline-offset-2 hover:text-ink" href={POWERED_BY[page.vertical] ?? "/"}>Veanio, logiciel de prise de rendez-vous</Link>. Vos informations sont transmises uniquement à {page.name}.</span></p></>;

  const inside = (k: SectionKey) => (k === "reservation" ? panel : k === "avis" ? reviews : body(k, sec));
  let content: ReactNode;
  if (t === "classique") {
    const side: SectionKey[] = ["presentation", "prestations", "infos"];
    content = (
      <main className="mx-auto grid max-w-5xl gap-8 px-5 py-8 md:grid-cols-[minmax(0,21fr)_minmax(0,13fr)]">
        <div className="min-w-0 space-y-6">
          {shown.filter((k) => !side.includes(k)).map((k) => k === "reservation" ? <div key={k}>{panel}</div> : k === "avis" ? <div key={k}>{reviews}</div> : <section key={k} data-sec={k} className="space-y-4 py-2"><h2>{titleOf(d, k, page)}</h2>{body(k, sec)}</section>)}
          {help}
        </div>
        <aside className="space-y-6 text-sm">
          {side.filter((k) => shown.includes(k)).map((k) => <section key={k} data-sec={k}><h2 className="mb-2 !text-base">{titleOf(d, k, page)}</h2>{k === "presentation" ? <p className="whitespace-pre-line text-ink-muted">{p.description}</p> : body(k, sec)}</section>)}
          {powered}
        </aside>
      </main>
    );
  } else {
    const at = (k: SectionKey) => d.sections.find((s) => s.key === k);
    content = <main>{shown.map((k, i) => t === "libre" ? <Libre key={k} s={at(k)!} title={titleOf(d, k, page)} vars={toneVars(d, th, at(k)?.tone)}>{inside(k)}</Libre> : <Band key={k} k={k} i={i} t={t} title={titleOf(d, k, page)}>{inside(k)}</Band>)}
      <div className={`space-y-8 px-5 pb-28 pt-6 md:pb-12 ${t === "carte" ? "mx-auto max-w-lg" : t === "duo" ? "md:px-10" : "mx-auto max-w-5xl md:px-10"}`}>{help}{powered}</div></main>;
  }

  return (
    <div style={style} className="brand-scope pp min-h-dvh" data-template={t} data-corners={d.corners} data-motion={d.motion} data-intro={d.intro} data-dark={th.dark || undefined}>
      {d.intro === "rideau" && <><i aria-hidden className="pp-curtain" /><i aria-hidden className="pp-curtain" /></>}
      {d.intro === "store" && Array.from({ length: 8 }, (_, i) => <i key={i} aria-hidden className="pp-slat" style={{ ["--i" as string]: i, top: `${i * 12.5}vh` }} />)}
      {notice && <p className="bg-[var(--brand-accent)] px-4 py-2.5 text-center text-sm font-medium text-[var(--accent-fg)]">{notice}</p>}
      {promos.map((a) => <a key={a.id} href="#reserver" className="block border-t border-[var(--accent-fg)]/20 bg-[var(--brand-accent)] px-4 py-2.5 text-center text-sm font-medium text-[var(--accent-fg)] underline-offset-4 first:border-t-0 hover:underline">{a.text}</a>)}
      {t === "duo" ? <div className="md:grid md:grid-cols-[minmax(0,13fr)_minmax(0,21fr)]"><Hero {...hero} /><div className="relative rounded-t-frame bg-paper max-md:-mt-8" style={back}>{content}</div></div>
        : <><Hero {...hero} />{content}</>}
      {page.accepting_bookings && <StickyBook key={t} label={cta} />}
    </div>
  );
}

/** Rubrique du modèle libre : fond, largeur et titre choisis un par un. */
function Libre({ s, title, vars, children }: { s: Section; title: string; vars?: Record<string, string>; children: ReactNode }) {
  const own = s.key === "reservation" || s.key === "avis", head = s.head ?? "haut", wide = own ? "normal" : s.wide ?? "normal";
  return (
    <section data-sec={s.key} data-tone={s.tone ?? "fond"} className="pp-bande px-5 py-11 md:px-10 md:py-20" style={vars as React.CSSProperties}>
      <div className={`mx-auto ${wide === "etroit" ? "max-w-2xl" : own ? "max-w-3xl" : wide === "large" ? "max-w-7xl" : "max-w-5xl"} ${head === "cote" && !own ? "md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-12" : ""} ${head === "centre" ? "pp-centre" : ""}`}>
        {!own && title && <h2 className={`mb-7 md:mb-10 ${head === "geant" ? "!text-[length:calc(clamp(2.6rem,9vw,7rem)*var(--pp-size))] !leading-[.95]" : "pp-h2"} ${head === "centre" ? "text-center" : ""}`}>{title}</h2>}
        <div className={`min-w-0 ${head === "cote" && !own && !title ? "md:col-span-2" : ""}`}>{children}</div>
      </div>
    </section>
  );
}

/** Mise en place d'une rubrique, propre à chaque modèle. */
function Band({ k, i, t, title, children }: { k: SectionKey; i: number; t: string; title: string; children: ReactNode }) {
  const own = k === "reservation" || k === "avis";      // ces deux blocs portent déjà leur cadre et leur titre
  const wide = k === "galerie";
  if (t === "carte") return <section data-sec={k} className="mx-auto max-w-lg px-5 py-6">{!own && title && <h2 className="mb-4 text-center">{title}</h2>}{children}</section>;
  if (t === "duo") return <section data-sec={k} className="px-5 py-8 md:px-10 md:py-10">{!own && title && <h2 className="mb-5">{title}</h2>}{children}</section>;
  if (t === "magazine") return (
    <section data-sec={k} className="mx-auto max-w-7xl px-5 md:px-10"><div className="grid gap-x-10 gap-y-6 border-t-2 border-ink py-10 md:grid-cols-12 md:py-16">
      <h2 className="pp-h2 md:col-span-4">{k === "avis" ? "" : title}</h2><div className={`min-w-0 md:col-span-8 ${k === "avis" ? "empty:hidden" : ""}`}>{children}</div></div></section>);
  if (t === "affiche") return (
    <section data-sec={k} className={`px-4 py-10 md:px-8 md:py-16 ${i % 2 && !own ? "bg-[color-mix(in_srgb,var(--brand)_9%,var(--color-paper))]" : ""}`}>
      {!own && title && <h2 className="mb-6 !text-[length:calc(clamp(2.6rem,9vw,7rem)*var(--pp-size))] !leading-[.95] md:mb-10">{title}</h2>}<div className={own ? "mx-auto max-w-3xl" : ""}>{children}</div></section>);
  if (t === "atelier") return (
    <section data-sec={k} className="mx-auto max-w-7xl px-3 py-6 md:px-8 md:py-10"><div className="grid gap-5 md:grid-cols-[233px_1fr] md:gap-10">
      <h2 className="flex items-start gap-3 text-[var(--brand-text)]"><span aria-hidden className="mt-[.45em] h-2.5 w-2.5 shrink-0 bg-[var(--brand-accent)]" />{k === "avis" ? "" : title}</h2><div className="min-w-0">{children}</div></div></section>);
  if (t === "devanture") return (
    <section data-sec={k} className="px-5 py-9 md:py-14"><div className={`mx-auto ${own ? "max-w-3xl" : "max-w-5xl"}`}>
      {!own && title && <h2 className="mx-auto mb-7 w-fit rounded-card bg-[var(--brand)] px-6 pb-2.5 pt-3 text-center text-[var(--brand-fg)] md:mb-9">{title}</h2>}{children}</div></section>);
  if (t === "galet") return (
    <section data-sec={k} className="px-5 py-7 md:py-12"><div className={`mx-auto ${own ? "max-w-3xl" : wide ? "max-w-6xl" : "max-w-5xl"}`}>{!own && title && <h2 className="pp-h2 mb-6 md:text-center">{title}</h2>}
      {k === "presentation" || k === "infos" || k === "questions" ? <div className="mx-auto max-w-3xl rounded-frame bg-[color-mix(in_srgb,var(--brand)_9%,var(--color-paper))] p-6 md:p-10">{children}</div> : children}</div></section>);
  if (t === "nuit") return (
    <section data-sec={k} className={`px-5 md:px-10 ${k === "reservation" ? "pp-devant pb-10 md:pb-16" : "py-10 md:py-16"}`}><div className={`mx-auto ${own ? "max-w-3xl" : wide ? "max-w-7xl" : "max-w-5xl"}`}>{!own && title && <h2 className="pp-h2 mb-7 md:mb-10">{title}</h2>}{children}</div></section>);
  if (t === "cinema") return (
    <section data-sec={k} className={`py-10 md:py-20 ${wide ? "bg-[color-mix(in_srgb,var(--brand)_12%,var(--color-paper))]" : ""}`}><div className={`mx-auto px-5 md:px-10 ${own ? "max-w-3xl" : wide ? "max-w-7xl" : "max-w-5xl"}`}>{!own && title && <h2 className="pp-h2 mb-7 md:mb-10">{title}</h2>}{children}</div></section>);
  return <section data-sec={k} className="mx-auto max-w-7xl px-5 py-8 md:px-6 md:py-12">{!own && title && <h2 className="pp-h2 mb-6">{title}</h2>}<div className={own ? "mx-auto max-w-3xl" : ""}>{children}</div></section>;
}
