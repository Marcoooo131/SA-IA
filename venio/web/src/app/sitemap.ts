import type { MetadataRoute } from "next";
import { COMPARATIFS } from "@/content/comparatifs";
import { GUIDES } from "@/content/guides";
import { METIERS } from "@/content/metiers";
import { CONTENT_UPDATED } from "@/content/veanio";
import { directoryPath } from "@/lib/directory";
import { getSitemapEntries } from "@/lib/server";
import { SITE } from "@/lib/site";

export const dynamic = "force-static";
export const revalidate = 3600;

const PAGES = ["", "/a-propos", "/fonctionnalites", "/assistant", "/tarifs", "/secteurs", "/demo", "/application", "/ressources", "/faq", "/aide", "/guide", "/contact", "/devenir-vendeur", "/inscription", "/connexion"];

// Seule la date de modification est utile à Google (il ignore priority et changefreq) : elle doit rester vraie.
// L'annuaire et ses pages n'y figurent que s'ils contiennent au moins un professionnel.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { pros, places } = await getSitemapEntries();
  const directory = [
    ...(pros.length ? ["/trouver"] : []),
    ...pros.map((s) => `/r/${encodeURIComponent(s)}`),
    ...new Set(places.flatMap((p) => [directoryPath(p.vertical), directoryPath(p.vertical, p.city)]).filter((x): x is string => Boolean(x))),
  ];
  return [
    ...[...PAGES, ...METIERS.map((m) => `/${m.slug}`), ...COMPARATIFS.map((c) => `/${c.slug}`)].map((p) => ({ url: `${SITE}${p}`, lastModified: CONTENT_UPDATED })),
    ...GUIDES.map((g) => ({ url: `${SITE}/ressources/${g.slug}`, lastModified: g.updated })),
    ...directory.map((p) => ({ url: `${SITE}${p}` })),
  ];
}
