export type DirectoryItem = {
  slug: string; name: string; vertical: string; trade: string; city: string | null; postal_code: string | null; tagline: string;
  has_logo: boolean; has_cover: boolean; services: number; price_from: string | null; logo_url?: string | null; cover_url?: string | null;
};
export type DirectoryResult = { items: DirectoryItem[]; page: number; has_more: boolean; trade: string | null; place: string | null };

/** Métiers tels que les cherchent les particuliers. */
export const TRADES: { key: string; label: string; plural: string }[] = [
  { key: "coiffure", label: "Coiffeur", plural: "Coiffeurs" },
  { key: "ongles", label: "Prothésiste ongulaire", plural: "Prothésistes ongulaires" },
  { key: "renovation", label: "Artisan rénovation", plural: "Artisans rénovation" },
  { key: "garage", label: "Garage", plural: "Garages" },
  { key: "demenagement", label: "Déménageur", plural: "Déménageurs" },
  { key: "immobilier", label: "Agence immobilière", plural: "Agences immobilières" },
];

export function directoryTitle(metier?: string | null, ville?: string | null) {
  const t = TRADES.find((x) => x.key === metier);
  const what = t ? t.plural : "Professionnels";
  const place = ville ? ville.charAt(0).toUpperCase() + ville.slice(1) : "";
  return place ? `${what} à ${place}` : t ? `${what} près de chez vous` : "Trouver un professionnel et réserver en ligne";
}
