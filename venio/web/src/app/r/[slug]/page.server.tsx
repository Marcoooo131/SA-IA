import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { PublicPage } from "@/components/PublicPage";
import { JsonLd } from "@/components/seo/JsonLd";
import { TRADES } from "@/lib/directory";
import { getPublicPage } from "@/lib/server";
import { LANGUE, PAYS } from "@/langues/langue";
import { SITE } from "@/lib/site";
import type { PublicPageData } from "@/lib/public";

type Query = Record<string, string | string[] | undefined>;
type Props = { params: Promise<{ slug: string }>; searchParams?: Promise<Query> };

// Salon de démonstration des vendeurs : « ?pour=Salon Léa » affiche la page au nom du pro démarché.
const demoName = (page: PublicPageData, raw: string | string[] | undefined) => {
  const v = (Array.isArray(raw) ? raw[0] : raw)?.replace(/\s+/g, " ").trim().slice(0, 60);
  return page.sales_demo && v && v.length >= 2 ? v : null;
};

// Image déposée (data URL) servie par l'API ; adresse https:// externe reprise telle quelle.
const imageUrl = (page: PublicPageData, kind: "logo" | "cover") => {
  const v = (kind === "logo" ? page.branding.logo_url : page.branding.cover_url) ?? "";
  return v.startsWith("https://") ? v : `${SITE}/api/public/${encodeURIComponent(page.slug)}/${kind}`;
};

const indexable = (page: PublicPageData) => Boolean(page.directory?.listed);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await getPublicPage((await params).slug);
  if (!page) return { title: "Page introuvable", robots: { index: false, follow: false } };
  const where = page.directory?.city ? ` à ${page.directory.city}` : "";
  const trade = TRADES.find((t) => t.key === page.vertical)?.label;
  const description = (page.profile.tagline || page.profile.description ||
    `${page.name}${trade ? `, ${trade.toLowerCase()}` : ""}${where} : prestations, prix et réservation en ligne.`).slice(0, 160);
  const path = `/r/${encodeURIComponent(page.slug)}`;
  const kind = page.branding.cover_url ? "cover" : page.branding.logo_url ? "logo" : null;
  return {
    title: { absolute: `${page.name}${trade ? ` · ${trade}` : ""}${where} — prendre rendez-vous en ligne` },
    description,
    alternates: { canonical: path },
    // Seules les entreprises qui ont choisi d'apparaître dans l'annuaire sont indexées par les moteurs de recherche.
    robots: indexable(page) ? undefined : { index: false, follow: false },
    openGraph: { type: "website", url: path, title: `${page.name} — prendre rendez-vous`, description,
      ...(kind ? { images: [{ url: imageUrl(page, kind) }] } : {}) },
  };
}

function businessJsonLd(page: PublicPageData) {
  const type = page.vertical === "coiffure" ? "HairSalon" : page.vertical === "ongles" ? "NailSalon"
    : page.vertical === "garde_enfants" || page.vertical === "creche" ? "ChildCare" : "LocalBusiness";
  const url = `${SITE}/r/${encodeURIComponent(page.slug)}`;
  return {
    "@context": "https://schema.org", "@type": type, name: page.name, url,
    ...(page.profile.description || page.profile.tagline ? { description: page.profile.description || page.profile.tagline } : {}),
    ...(page.profile.phone ? { telephone: page.profile.phone } : {}),
    ...(page.branding.logo_url ? { image: imageUrl(page, "logo") } : {}),
    ...(page.directory?.city ? { address: { "@type": "PostalAddress", addressLocality: page.directory.city,
      ...(page.directory.postal_code ? { postalCode: page.directory.postal_code } : {}),
      ...(page.profile.address ? { streetAddress: page.profile.address } : {}), addressCountry: page.country ?? PAYS } } : {}),
    ...(page.services.length ? { hasOfferCatalog: { "@type": "OfferCatalog", name: "Prestations",
      itemListElement: page.services.slice(0, 30).map((s) => ({ "@type": "Offer",
        itemOffered: { "@type": "Service", name: s.name, ...(s.description ? { description: s.description } : {}) },
        ...(page.branding.show_prices !== false && s.price_cents != null ? { price: (s.price_cents / 100).toFixed(2), priceCurrency: "EUR" } : {}) })) } } : {}),
    ...(page.rating && page.rating.count > 0 ? { aggregateRating: { "@type": "AggregateRating",
      ratingValue: page.rating.average.toFixed(1), reviewCount: page.rating.count, bestRating: 5, worstRating: 1 } } : {}),
    potentialAction: { "@type": "ReserveAction", target: url },
  };
}

export default async function PublicBookingPage({ params, searchParams }: Props) {
  const found = await getPublicPage((await params).slug);
  if (!found) notFound();
  const query = (await searchParams) ?? {};
  // Page d'une entreprise en portugais ouverte par son adresse courte : on passe en portugais, sauf demande contraire (?lang=fr).
  if (LANGUE === "fr" && found.language === "pt" && query.lang !== "fr") {
    const q = new URLSearchParams(Object.entries(query).flatMap(([k, v]) => (Array.isArray(v) ? v : v === undefined ? [] : [v]).map((x) => [k, x])));
    redirect(`/pt/r/${encodeURIComponent(found.slug)}${q.size ? `?${q}` : ""}`);
  }
  const pour = demoName(found, query.pour);
  const page = pour ? { ...found, name: pour } : found;
  return (
    <>
      {indexable(page) && <JsonLd data={businessJsonLd(page)} />}
      {/* Sur un réseau lent, les données de la page arrivent après son dessin : sans cette frontière, React redessinait tout, et la page clignotait. */}
      <Suspense><PublicPage page={page} /></Suspense>
    </>
  );
}
