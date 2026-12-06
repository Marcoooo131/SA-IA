import type { Metadata } from "next";
import { DirectoryView } from "@/components/DirectoryView";
import { directoryTitle, type DirectoryResult } from "@/lib/directory";
import { searchDirectory } from "@/lib/server";

type Props = { searchParams: Promise<{ metier?: string; ville?: string; page?: string }> };

const clean = (v?: string) => (v ?? "").slice(0, 80).trim();

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = await searchParams;
  const title = directoryTitle(clean(q.metier), clean(q.ville));
  return { title: `${title} — réservez en ligne | Venio`, description: `${title} : consultez les prestations et les prix, puis réservez votre rendez-vous en ligne.` };
}

export default async function DirectoryPage({ searchParams }: Props) {
  const q = await searchParams;
  const metier = clean(q.metier), ville = clean(q.ville);
  let result: DirectoryResult | null = null;
  let error = "";
  try { result = await searchDirectory(metier, ville, Math.max(1, Math.min(50, Number(q.page) || 1))); }
  catch { error = "L'annuaire est momentanément indisponible. Réessayez dans quelques instants."; }
  return <DirectoryView result={result} metier={metier} ville={ville} error={error} />;
}
