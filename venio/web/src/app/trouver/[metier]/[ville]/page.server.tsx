import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DirectoryView } from "@/components/DirectoryView";
import { directoryPath, directoryTitle, slugify, tradeFromSlug, type DirectoryResult } from "@/lib/directory";
import { getSitemapEntries, searchDirectory } from "@/lib/server";

type Props = { params: Promise<{ metier: string; ville: string }> };

/** Retrouve le nom réel de la ville (accents, tirets) à partir de son adresse lisible. */
async function resolve(p: { metier: string; ville: string }) {
  const metier = tradeFromSlug(p.metier);
  const slug = slugify(decodeURIComponent(p.ville));
  if (!metier || !slug) return null;
  const { places } = await getSitemapEntries();
  const known = places.find((x) => slugify(x.city) === slug);
  return { metier, ville: known?.city ?? slug.replace(/-/g, " "), known: Boolean(known) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await resolve(await params);
  if (!r) return { robots: { index: false, follow: true } };
  const title = directoryTitle(r.metier, r.ville);
  return {
    title: { absolute: `${title} — réservez en ligne · Veanio` },
    description: `${title} : consultez les prestations et les prix, voyez le prochain créneau libre et réservez votre rendez-vous en ligne, sans compte.`,
    alternates: { canonical: directoryPath(r.metier, r.ville)! },
    // Une ville sans professionnel inscrit n'est pas indexée (page vide).
    robots: r.known ? undefined : { index: false, follow: true },
  };
}

export default async function PlaceDirectoryPage({ params }: Props) {
  const r = await resolve(await params);
  if (!r) notFound();
  const q = { metier: r.metier, ville: r.ville, nom: "", dispo: "", exclure: "" };
  let result: DirectoryResult | null = null;
  let error = "";
  try { result = await searchDirectory(q, 1); }
  catch { error = "L'annuaire est momentanément indisponible. Réessayez dans quelques instants."; }
  return <DirectoryView result={result} q={q} error={error} />;
}
