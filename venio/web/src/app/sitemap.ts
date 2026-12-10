import type { MetadataRoute } from "next";
import { GUIDES } from "@/content/guides";
import { COMPARATIFS } from "@/content/comparatifs";
import { METIERS } from "@/content/metiers";
import { directoryPath } from "@/lib/directory";
import { SITE } from "@/lib/site";
import { getSitemapEntries } from "@/lib/server";

export const dynamic = "force-static";
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = ["", "/fonctionnalites", "/secteurs", "/tarifs", "/demo", "/ressources", "/faq", "/aide", "/guide", "/application", "/contact", "/devenir-vendeur", "/inscription", "/trouver"];
  const { pros, places } = await getSitemapEntries();
  return [
    ...pages.map((p) => ({ url: `${SITE}${p}`, changeFrequency: "weekly" as const, priority: p === "" ? 1 : 0.8 })),
    ...METIERS.map((m) => ({ url: `${SITE}/${m.slug}`, changeFrequency: "monthly" as const, priority: 0.9 })),
    ...COMPARATIFS.map((c) => ({ url: `${SITE}/${c.slug}`, changeFrequency: "monthly" as const, priority: 0.7 })),
    ...GUIDES.map((g) => ({ url: `${SITE}/ressources/${g.slug}`, changeFrequency: "yearly" as const, priority: 0.6 })),
    ...pros.map((s) => ({ url: `${SITE}/r/${encodeURIComponent(s)}`, changeFrequency: "weekly" as const, priority: 0.7 })),
    ...[...new Set(places.map((p) => directoryPath(p.vertical)).filter(Boolean))].map((path) => ({
      url: `${SITE}${path}`, changeFrequency: "daily" as const, priority: 0.6,
    })),
    ...[...new Set(places.map((p) => directoryPath(p.vertical, p.city)).filter(Boolean))].map((path) => ({
      url: `${SITE}${path}`, changeFrequency: "daily" as const, priority: 0.6,
    })),
  ];
}
