export type DirectoryItem = {
  slug: string; name: string; vertical: string; trade: string; city: string | null; postal_code: string | null; tagline: string;
  has_logo: boolean; has_cover: boolean; services: number; price_from: string | null; logo_url?: string | null; cover_url?: string | null;
  next_slot?: string | null; next_service?: string | null; rating?: Rating | null;
};
export type Rating = { average: number; count: number };
export type DirectoryQuery = { metier: string; ville: string; nom: string; dispo: string; exclure: string };

/** « Aujourd'hui 14:30 », « Demain 9:00 », « Jeudi 12 déc. 10:15 » (heure de Paris). */
export function slotLabel(iso: string): string {
  const tz = "Europe/Paris";
  const d = new Date(iso);
  const day = (x: Date) => new Intl.DateTimeFormat("fr-CA", { timeZone: tz }).format(x);
  const time = new Intl.DateTimeFormat("fr-FR", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(d);
  const today = new Date();
  const tomorrow = new Date(today.getTime() + 86400000);
  if (day(d) === day(today)) return `Aujourd'hui ${time}`;
  if (day(d) === day(tomorrow)) return `Demain ${time}`;
  const date = new Intl.DateTimeFormat("fr-FR", { timeZone: tz, weekday: "long", day: "numeric", month: "short" }).format(d);
  return `${date.charAt(0).toUpperCase()}${date.slice(1)} ${time}`;
}
export type DirectoryResult = { items: DirectoryItem[]; page: number; has_more: boolean; trade: string | null; place: string | null };

/** Métiers tels que les cherchent les particuliers. */
export const TRADES: { key: string; label: string; plural: string }[] = [
  { key: "coiffure", label: "Coiffeur", plural: "Coiffeurs" },
  { key: "ongles", label: "Prothésiste ongulaire", plural: "Prothésistes ongulaires" },
  { key: "menage", label: "Femme de ménage", plural: "Ménage à domicile" },
  { key: "garde_enfants", label: "Baby-sitter", plural: "Baby-sitters" },
  { key: "creche", label: "Crèche", plural: "Crèches et micro-crèches" },
  { key: "pet_sitting", label: "Pet sitter", plural: "Pet sitters" },
  { key: "bien_etre", label: "Massage et bien-être", plural: "Massage et bien-être" },
  { key: "sport", label: "Coach sportif", plural: "Coachs sportifs" },
  { key: "coaching", label: "Coach", plural: "Coachs" },
  { key: "renovation", label: "Artisan rénovation", plural: "Artisans rénovation" },
  { key: "garage", label: "Garage", plural: "Garages" },
  { key: "demenagement", label: "Déménageur", plural: "Déménageurs" },
  { key: "immobilier", label: "Agence immobilière", plural: "Agences immobilières" },
];

export function directoryTitle(metier?: string | null, ville?: string | null, nom?: string | null) {
  if (nom) return `Résultats pour « ${nom} »`;
  const t = TRADES.find((x) => x.key === metier);
  const what = t ? t.plural : "Professionnels";
  const place = ville ? ville.charAt(0).toUpperCase() + ville.slice(1) : "";
  return place ? `${what} à ${place}` : t ? `${what} près de chez vous` : "Trouver un professionnel et réserver en ligne";
}

// Adresses lisibles de l'annuaire (référencement) : /trouver/coiffeur/lyon plutôt que /trouver?metier=coiffure&ville=lyon.
export const TRADE_SLUGS: Record<string, string> = {
  coiffure: "coiffeur", ongles: "prothesiste-ongulaire", menage: "menage-a-domicile", garde_enfants: "baby-sitter",
  renovation: "artisan-renovation", garage: "garage", demenagement: "demenageur", immobilier: "agence-immobiliere",
};

export function slugify(v: string) {
  return v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

export function tradeFromSlug(slug: string) {
  return Object.keys(TRADE_SLUGS).find((k) => TRADE_SLUGS[k] === slug) ?? null;
}

/** Adresse lisible d'une page d'annuaire, ou null si le métier n'a pas d'adresse dédiée. */
export function directoryPath(metier: string, ville?: string | null) {
  const t = TRADE_SLUGS[metier];
  if (!t) return null;
  const v = ville ? slugify(ville) : "";
  return v ? `/trouver/${t}/${v}` : `/trouver/${t}`;
}
