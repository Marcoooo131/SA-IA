import { BookingFlow } from "@/components/BookingFlow";
import { PublicHelp } from "@/components/PublicHelp";
import { PublicReviews } from "@/components/PublicReviews";
import { RatingBadge } from "@/components/Stars";
import { Check, Clock, Mail, MapPin, Phone } from "lucide-react";
import Link from "next/link";
import { LogoMark, buttonClass } from "@/components/ui";
import { brandStyle } from "@/lib/color";
import { MEETING_LABELS, durationLabel, priceLabel } from "@/lib/format";
import type { PublicPageData } from "@/lib/public";

// Lien « propulsé par » vers la page métier correspondante (maillage interne du site).
const POWERED_BY: Record<string, string> = {
  coiffure: "/logiciel-rendez-vous-coiffeur", ongles: "/logiciel-rendez-vous-prothesiste-ongulaire",
  renovation: "/logiciel-rendez-vous-artisan", menage: "/logiciel-reservation-menage-domicile",
  garde_enfants: "/logiciel-reservation-baby-sitter",
};

export function PublicPage({ page }: { page: PublicPageData }) {
  const p = page.profile;
  const style = brandStyle(page.branding.primary_color, page.branding.accent_color) as React.CSSProperties;
  const cover = page.branding.cover_url;

  return (
    <div style={style} className="brand-scope min-h-dvh">
      <header className="relative isolate overflow-hidden bg-[var(--brand)] text-[var(--brand-fg)]">
        {cover && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cover} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover" />
            {/* Voile à la couleur de l'entreprise : le texte reste lisible quelle que soit la photo. */}
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[var(--brand)] via-[var(--brand)]/80 to-[var(--brand)]/35" />
          </>
        )}
        <div className={`mx-auto max-w-5xl px-5 ${cover ? "pb-8 pt-24 md:pb-12 md:pt-36" : "py-8 md:py-12"}`}>
          <div className="flex items-center gap-4">
            {page.branding.logo_url
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={page.branding.logo_url} alt={`Logo ${page.name}`} className="h-16 w-16 shrink-0 rounded-card bg-white object-contain p-1.5 shadow-float md:h-20 md:w-20" />
              : <span className="grid h-14 w-14 shrink-0 place-items-center rounded-card bg-[var(--brand-fg)]/15 text-2xl font-semibold">{page.name.slice(0, 1)}</span>}
            <div>
              <h1 className="text-2xl font-semibold tracking-tight md:text-4xl">{page.name}</h1>
              {page.rating && <a href="#avis" className="mt-1 inline-block text-sm hover:underline"><RatingBadge rating={page.rating} /></a>}
            </div>
          </div>
          {p.tagline && <p className="mt-3 max-w-2xl text-lg text-[var(--brand-fg)]/85">{p.tagline}</p>}
          {!!p.reassurance?.length && (
            <ul className="mt-4 flex flex-wrap gap-2">
              {p.reassurance.map((r) => <li key={r} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-fg)]/15 px-3 py-1 text-sm"><Check aria-hidden className="h-3.5 w-3.5" />{r}</li>)}
            </ul>
          )}
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-8 px-5 py-8 md:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
        <section className="rounded-frame border border-line bg-surface p-5 shadow-float md:p-8" aria-label="Prise de rendez-vous">
          {page.external_booking
            ? <div className="space-y-4 text-center">
                <h2 className="text-xl font-semibold tracking-tight">Prendre rendez-vous</h2>
                <p className="text-ink-muted">Choisissez votre prestation et votre créneau sur {page.external_booking.provider}.</p>
                <a href={page.external_booking.url} target="_blank" rel="noopener" className={buttonClass("primary", "lg")}>Réserver sur {page.external_booking.provider}</a>
                {p.phone && <p className="text-sm text-ink-muted">Ou appelez-nous au <a className="underline" href={`tel:${p.phone}`}>{p.phone}</a>.</p>}
              </div>
            : page.accepting_bookings
            ? <BookingFlow slug={page.slug} tenantName={page.name} timezone={page.timezone} services={page.services} intro={page.flow?.intro} cancelNoticeMin={page.cancel_notice_min ?? 120} />
            : <p className="text-ink-muted">La réservation en ligne est momentanément indisponible.{p.phone && <> Contactez-nous au <a className="underline" href={`tel:${p.phone}`}>{p.phone}</a>.</>}</p>}
        </section>
        <PublicReviews slug={page.slug} tenantName={page.name} />
        <PublicHelp slug={page.slug} tenantName={page.name} vertical={page.vertical} timezone={page.timezone} directory={page.directory} />
        </div>

        <aside className="space-y-6 text-sm">
          {p.description && <section><h2 className="mb-2 font-semibold">À propos</h2><p className="whitespace-pre-line text-ink-muted">{p.description}</p></section>}
          <section>
            <h2 className="mb-2 font-semibold">{page.services.some((s) => priceLabel(s)) ? "Prestations et tarifs" : "Nos rendez-vous"}</h2>
            <ul className="space-y-2">
              {page.services.map((s) => {
                const price = priceLabel(s);
                return (
                  <li key={s.key} className="flex items-start justify-between gap-3 rounded-control border border-line bg-surface p-3">
                    <div>
                      <p className="font-medium">{s.name}</p>
                      <p className="text-ink-muted">{durationLabel(s.duration_min)} · {MEETING_LABELS[s.meeting_type]}</p>
                    </div>
                    {price && <p className="shrink-0 font-semibold tabular-nums">{price}</p>}
                  </li>
                );
              })}
            </ul>
          </section>
          {(p.phone || p.email || p.address || p.service_area || p.opening_hours) && (
            <section>
              <h2 className="mb-2 font-semibold">Coordonnées</h2>
              <ul className="space-y-1 text-ink-muted">
                {p.phone && <li className="flex gap-2"><Phone aria-hidden className="mt-0.5 h-4 w-4 shrink-0" /><a className="underline" href={`tel:${p.phone}`}>{p.phone}</a></li>}
                {p.email && <li className="flex gap-2"><Mail aria-hidden className="mt-0.5 h-4 w-4 shrink-0" /><a className="underline" href={`mailto:${p.email}`}>{p.email}</a></li>}
                {p.address && <li className="flex gap-2"><MapPin aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />{p.address}</li>}
                {p.service_area && <li className="pl-6">Zone d&apos;intervention : {p.service_area}</li>}
                {p.opening_hours && <li className="flex gap-2"><Clock aria-hidden className="mt-0.5 h-4 w-4 shrink-0" /><span className="whitespace-pre-line">{p.opening_hours}</span></li>}
              </ul>
            </section>
          )}
          <p className="flex items-start gap-1.5 text-xs text-ink-subtle"><LogoMark className="h-4 w-4" /><span>Réservation propulsée par <Link className="underline underline-offset-2 hover:text-ink" href={POWERED_BY[page.vertical] ?? "/"}>Veanio, logiciel de prise de rendez-vous</Link>. Vos informations sont transmises uniquement à {page.name}.</span></p>
        </aside>
      </main>
    </div>
  );
}
