import type { Metadata } from "next";
import { DirectoryView } from "@/components/DirectoryView";
import { directoryTitle, type DirectoryQuery, type DirectoryResult } from "@/lib/directory";
import { searchDirectory } from "@/lib/server";

type Props = { searchParams: Promise<{ metier?: string; ville?: string; nom?: string; dispo?: string; exclure?: string; page?: string }> };

const clean = (v?: string) => (v ?? "").slice(0, 80).trim();

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = await searchParams;
  const title = directoryTitle(clean(q.metier), clean(q.ville), clean(q.nom));
  return { title: `${title} — réservez en ligne | Venio`, description: `${title} : consultez les prestations et les prix, puis réservez votre rendez-vous en ligne.` };
}

export default async function DirectoryPage({ searchParams }: Props) {
  const q = await searchParams;
  const query: DirectoryQuery = {
    metier: clean(q.metier), ville: clean(q.ville), nom: clean(q.nom),
    dispo: ["48h", "7j"].includes(q.dispo ?? "") ? q.dispo! : "", exclure: clean(q.exclure).slice(0, 60),
  };
  let result: DirectoryResult | null = null;
  let error = "";
  try { result = await searchDirectory(query, Math.max(1, Math.min(50, Number(q.page) || 1))); }
  catch { error = "L'annuaire est momentanément indisponible. Réessayez dans quelques instants."; }
  return <DirectoryView result={result} q={query} error={error} />;
}
