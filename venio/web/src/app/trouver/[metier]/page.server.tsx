import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DirectoryView } from "@/components/DirectoryView";
import { directoryPath, directoryTitle, tradeFromSlug, type DirectoryResult } from "@/lib/directory";
import { searchDirectory } from "@/lib/server";

type Props = { params: Promise<{ metier: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const metier = tradeFromSlug((await params).metier);
  if (!metier) return { robots: { index: false, follow: true } };
  const title = directoryTitle(metier);
  return {
    title: { absolute: `${title} — réservez en ligne · Veanio` },
    description: `${title} : consultez les prestations et les prix, voyez le prochain créneau libre et réservez votre rendez-vous en ligne, sans compte.`,
    alternates: { canonical: directoryPath(metier)! },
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
