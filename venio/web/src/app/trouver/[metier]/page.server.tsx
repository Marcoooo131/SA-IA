import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DirectoryView } from "@/components/DirectoryView";
import { directoryPath, directoryTitle, tradeFromSlug, type DirectoryResult } from "@/lib/directory";
import { isEmpty, searchDirectory } from "@/lib/server";

type Props = { params: Promise<{ metier: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const metier = tradeFromSlug((await params).metier);
  if (!metier) return { robots: { index: false, follow: true } };
  const title = directoryTitle(metier);
  const empty = await isEmpty({ metier, ville: "", nom: "", dispo: "", exclure: "" });
  return {
    title: { absolute: `${title} : réservation en ligne · Veanio` },
    description: `${title} : comparez les prestations et les prix, voyez le prochain créneau libre et réservez en ligne, sans compte.`,
    alternates: { canonical: directoryPath(metier)! },
    // Aucun professionnel inscrit pour ce métier : la page reste utilisable mais n'est pas indexée (page vide).
    robots: empty ? { index: false, follow: true } : undefined,
  };
}

export default async function TradeDirectoryPage({ params }: Props) {
  const metier = tradeFromSlug((await params).metier);
  if (!metier) notFound();
  let result: DirectoryResult | null = null;
  let error = "";
  try { result = await searchDirectory({ metier, ville: "", nom: "", dispo: "", exclure: "" }, 1); }
  catch { error = "L'annuaire est momentanément indisponible. Réessayez dans quelques instants."; }
  return <DirectoryView result={result} q={{ metier, ville: "", nom: "", dispo: "", exclure: "" }} error={error} />;
}
