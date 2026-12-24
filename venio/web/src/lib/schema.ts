// Données structurées schema.org du site : une seule entité « Veanio » par type, reliée par son identifiant (@id)
// depuis toutes les pages. Rien n'est déclaré qui ne soit visible sur le site : pas de note ni d'avis inventés.
// Pas de FAQPage : Google n'affiche plus ces résultats depuis mai 2026 (les questions restent lisibles sur les pages).
import { DEFINITION, DOES, SOCIALS } from "@/content/veanio";
import { SITE, SITE_NAME } from "@/lib/site";

const ORG = `${SITE}/#organisation`, WEBSITE = `${SITE}/#site`, APP = `${SITE}/#logiciel`;
const abs = (path: string) => (path === "/" ? SITE : `${SITE}${path}`);
type Node = Record<string, unknown>;

export const organization: Node = {
  "@type": "Organization", "@id": ORG, name: SITE_NAME, alternateName: "Veanio.fr", url: SITE,
  logo: { "@type": "ImageObject", url: `${SITE}/icons/icon-512.png`, width: 512, height: 512 },
  image: `${SITE}/og.jpg`, description: DEFINITION, slogan: "Le secrétariat de vos rendez-vous, sans embaucher de secrétaire.",
  areaServed: { "@type": "Country", name: "France" }, sameAs: SOCIALS.map((s) => s.href),
  contactPoint: { "@type": "ContactPoint", contactType: "customer support", url: `${SITE}/contact`, availableLanguage: "fr" },
};
export const website: Node = {
  "@type": "WebSite", "@id": WEBSITE, name: SITE_NAME, alternateName: ["Veanio.fr", "veanio.fr"], url: `${SITE}/`,
  inLanguage: "fr-FR", publisher: { "@id": ORG },
};
export const software: Node = {
  "@type": "SoftwareApplication", "@id": APP, name: SITE_NAME, url: SITE, description: DEFINITION, inLanguage: "fr-FR",
  applicationCategory: "BusinessApplication", applicationSubCategory: "Prise de rendez-vous en ligne", operatingSystem: "Web, Android",
  image: `${SITE}/og.jpg`, screenshot: `${SITE}/captures/app-tableau.jpg`, featureList: DOES, publisher: { "@id": ORG },
  offers: [
    { "@type": "Offer", name: "Abonnement mensuel", price: "39.00", priceCurrency: "EUR", category: "subscription", url: `${SITE}/tarifs`, seller: { "@id": ORG },
      priceSpecification: { "@type": "UnitPriceSpecification", price: "39.00", priceCurrency: "EUR", billingDuration: 1, unitCode: "MON" } },
    { "@type": "Offer", name: "Abonnement annuel", price: "397.80", priceCurrency: "EUR", category: "subscription", url: `${SITE}/tarifs`, seller: { "@id": ORG },
      priceSpecification: { "@type": "UnitPriceSpecification", price: "397.80", priceCurrency: "EUR", billingDuration: 1, unitCode: "ANN" } },
  ],
};

/** Fil d'Ariane : [nom, chemin] depuis la première page après l'accueil. */
export const breadcrumbs = (...trail: [string, string][]): Node => ({
  "@type": "BreadcrumbList",
  itemListElement: [["Accueil", "/"] as [string, string], ...trail].map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: abs(path) })),
});

/** La page elle-même, rattachée au site et au logiciel dont elle parle. */
export const webPage = (path: string, name: string, description: string, type = "WebPage"): Node => ({
  "@type": type, "@id": `${abs(path)}#page`, url: abs(path), name, description, inLanguage: "fr-FR", isPartOf: { "@id": WEBSITE }, about: { "@id": APP },
});

export const article = (g: { slug: string; title: string; summary: string; published: string; updated: string }): Node => ({
  "@type": "Article", headline: g.title, description: g.summary, inLanguage: "fr-FR", datePublished: g.published, dateModified: g.updated,
  image: `${SITE}/og.jpg`, mainEntityOfPage: `${SITE}/ressources/${g.slug}`,
  author: { "@type": "Organization", "@id": ORG, name: SITE_NAME, url: SITE }, publisher: { "@type": "Organization", "@id": ORG, name: SITE_NAME, url: SITE },
});

export const graph = (...nodes: Node[]): Node => ({ "@context": "https://schema.org", "@graph": nodes });
