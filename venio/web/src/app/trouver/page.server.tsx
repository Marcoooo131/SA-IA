import type { Metadata } from "next";
import { DirectoryView } from "@/components/DirectoryView";
import { permanentRedirect } from "next/navigation";
import { directoryPath, directoryTitle, type DirectoryQuery, type DirectoryResult } from "@/lib/directory";
import { isEmpty, searchDirectory } from "@/lib/server";

type Props = { searchParams: Promise<{ metier?: string; ville?: string; nom?: string; dispo?: string; exclure?: string; page?: string }> };

const clean = (v?: string) => (v ?? "").slice(0, 80).trim();

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = await searchParams;
  const title = directoryTitle(clean(q.metier), clean(q.ville), clean(q.nom));
  const canon = new URLSearchParams();
  if (clean(q.metier)) canon.set("metier", clean(q.metier));
  if (clean(q.ville)) canon.set("ville", clean(q.ville));
  // Les recherches par nom, disponibilité, exclusion ou page suivante ne sont pas indexées (contenu dupliqué),
  // ni l'annuaire tant qu'aucun professionnel n'y figure (page vide).
  const variant = Boolean(clean(q.nom) || q.dispo || q.exclure || (q.page && q.page !== "1"))
    || await isEmpty({ metier: clean(q.metier), ville: clean(q.ville), nom: "", dispo: "", exclure: "" });
  return {
    title: { absolute: `${title}${title.length < 40 ? " : réservation en ligne" : ""} · Veanio` },
    description: `${title} : comparez les prestations et les prix, voyez le prochain créneau libre et réservez en ligne, sans compte.`,
    alternates: { canonical: (clean(q.metier) && directoryPath(clean(q.metier), clean(q.ville))) || `/trouver${canon.size ? `?${canon}` : ""}` },
    robots: variant ? { index: false, follow: true } : undefined,
  };
}

export default async function DirectoryPage({ searchParams }: Props) {
  const q = await searchParams;
  // Recherche par métier (et ville) seulement : redirection vers l'adresse lisible.
  const simple = !clean(q.nom) && !q.dispo && !clean(q.exclure) && (!q.page || q.page === "1");
  const path = simple && clean(q.metier) ? directoryPath(clean(q.metier), clean(q.ville)) : null;
  if (path) permanentRedirect(path);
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
