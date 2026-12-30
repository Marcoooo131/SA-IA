// Devis et plans : types rendus par /api/devis et /api/plans-cotes, et façons de les écrire. Aucun montant n'est calculé ici.
import { errorMessage } from "./api";

export type Unit = "m2" | "ml" | "u" | "h" | "jour" | "forfait";
export type Basis = "sol" | "murs" | "plafond" | "plinthes" | "libre";
export type Vat = "0" | "5.5" | "10" | "20";
export type Item = { id: string; name: string; unit: Unit; basis: Basis; price_cents: number; vat: Vat | null; waste_pct: number };
export type Line = { label: string; unit: Unit; qty: string; price_cents: number; vat: Vat; calc: string; item_id: string | null; total_cents: number };
export type Room = { nom: string; longueur: number | null; largeur: number | null; hauteur: number | null; surface: number | null; seul: boolean; ouvertures: { genre: "porte" | "fenetre"; largeur: number; hauteur: number; nombre: number }[]; suppositions: string[] };
export type Status = "brouillon" | "envoye" | "accepte" | "refuse";
export type Quote = { id: string; number: string; client_id: string | null; client_name: string; client_address: string; site_address: string; title: string; rooms: Room[]; lines: Line[]; discount_pct: number; notes: string; status: Status;
  totals: { gross: number; discount: number; ht: number; vat: number; ttc: number; rates: { rate: Vat; base: number; vat: number }[] }; valid_until: string | null; created_at: string; missing: string[]; pdf: string };
export type QuoteRow = { id: string; number: string; client_name: string; title: string; status: Status; total_ttc: number; created_at: string };
export type Company = { nom: string; statut: string; adresse: string; telephone: string; email: string; siret: string; tva: string; regime: "" | "franchise" | "tva"; taux: "5.5" | "10" | "20"; assurance: string; validite: number; acompte: number; gratuit: boolean; conditions: string };
export type Everything = { ready: boolean; quotes: QuoteRow[]; items: Item[]; company: Company; missing: string[]; can_set: boolean };
export type Thing = { nom: string; mur: "fond" | "droite" | "face" | "gauche" | "sol"; forme: string; largeur: number | null; hauteur: number | null; profondeur: number | null; bas: number | null; depuis: "gauche" | "droite" | "centre" | "apres" | "avant" | "au_dessus" | "sous" | "derriere"; distance: number; repere: string; recul: number; charnieres: "gauche" | "droite"; ouvre: "interieur" | "exterieur" };
export type PlanSpec = { titre: string; piece: string; longueur: number; largeur: number | null; hauteur: number | null; objets: Thing[]; alimentations: boolean; note: string };
export type View = { name: string; scale: number; svg: string };
export type Family = "meuble" | "ouverture" | "elec" | "eau" | "gaz" | "air";
/** La vue de dessus, en chiffres : `k` unités du dessin par centimètre ; `a` est la distance depuis la gauche du mur, en centimètres. */
export type Box = { i: number; nom: string; code: string; mur: Thing["mur"]; x: number; y: number; w: number; h: number; a: number; l: number; recul: number; p: number; z: number; bas: boolean; ref: number | null; depuis: Thing["depuis"] };
export type Geo = { k: number; x0: number; y0: number; w: number; h: number; box: [number, number, number, number]; long: number; wide: number | null; objets: Box[] };
export type PlanDoc = { id: string; title: string; client_id: string | null; client_name: string; plan: PlanSpec; views: View[]; legend: { code: string; famille: Family; nom: string; taille: string; place: string; a_verifier: boolean }[]; codes: string[]; geo: Geo; alerts: string[]; photos: string[]; pdf: string };
export type PlanRow = { id: string; title: string; client_name: string; created_at: string; svg: string };
/** Un document rendu dans la conversation. */
export type Doc = { type: "devis"; id: string; title: string; sub: string; href: string; pdf: string; total: number; lines: { label: string; qty: string; calc: string; total: number }[]; missing: string[] }
  | { type: "plan"; id: string; title: string; sub: string; href: string; pdf: string; views: View[]; alerts: string[] };

export const UNITS: Record<Unit, string> = { m2: "m²", ml: "ml", u: "u", h: "h", jour: "jour", forfait: "forfait" };
export const UNIT_NAMES: Record<Unit, string> = { m2: "Mètre carré (m²)", ml: "Mètre linéaire (ml)", u: "Unité", h: "Heure", jour: "Jour", forfait: "Forfait" };
export const BASES: Record<Basis, string> = { sol: "La surface au sol", murs: "La surface des murs, sans les ouvertures", plafond: "La surface du plafond", plinthes: "Le tour de la pièce, sans les portes", libre: "La quantité que je donne" };
export const STATUS: Record<Status, { label: string; tone: "neutral" | "info" | "good" | "bad" }> = { brouillon: { label: "Brouillon", tone: "neutral" }, envoye: { label: "Envoyé", tone: "info" }, accepte: { label: "Accepté", tone: "good" }, refuse: { label: "Refusé", tone: "bad" } };
export const WALLS: Record<Thing["mur"], string> = { fond: "Mur du fond", droite: "Mur de droite", face: "Mur de l'entrée", gauche: "Mur de gauche", sol: "Au sol" };

export const FAMILIES: Record<Family, { label: string; color: string }> = { meuble: { label: "Meubles et équipements", color: "#1e2528" }, ouverture: { label: "Ouvertures", color: "#5b6467" }, elec: { label: "Électricité", color: "#b3261e" }, eau: { label: "Plomberie", color: "#1f4e79" }, gaz: { label: "Gaz", color: "#7d560e" }, air: { label: "Ventilation", color: "#2e6e7e" } };
/** Ce qui s'ajoute à un plan : le nom suffit, le serveur en déduit la forme et les dimensions courantes. `l` : largeur courante, en cm, pour trouver une place libre. */
export const LIBRARY: { label: string; items: { nom: string; l: number; haut?: boolean }[] }[] = [
  { label: "Cuisine, meubles bas", items: [{ nom: "Meuble bas", l: 60 }, { nom: "Tiroirs", l: 60 }, { nom: "Casserolier", l: 80 }, { nom: "Évier", l: 80 }, { nom: "Plaque de cuisson", l: 60 }, { nom: "Four", l: 60 }, { nom: "Meuble d'angle", l: 100 }, { nom: "Fileur", l: 5 }, { nom: "Îlot", l: 150 }] },
  { label: "Cuisine, hauts et colonnes", items: [{ nom: "Meuble haut", l: 60, haut: true }, { nom: "Meuble haut ouvert", l: 60, haut: true }, { nom: "Hotte", l: 60, haut: true }, { nom: "Colonne", l: 60 }, { nom: "Colonne four", l: 60 }, { nom: "Colonne frigo", l: 60 }] },
  { label: "Appareils", items: [{ nom: "Réfrigérateur", l: 60 }, { nom: "Lave-vaisselle", l: 60 }, { nom: "Lave-linge", l: 60 }, { nom: "Chauffe-eau", l: 55, haut: true }, { nom: "Radiateur", l: 80 }, { nom: "Télévision", l: 125, haut: true }] },
  { label: "Salle de bain et WC", items: [{ nom: "Meuble vasque", l: 80 }, { nom: "Lavabo", l: 60 }, { nom: "Miroir", l: 80, haut: true }, { nom: "Douche", l: 90 }, { nom: "Baignoire", l: 170 }, { nom: "WC", l: 38 }, { nom: "Sèche-serviettes", l: 50 }] },
  { label: "Ouvertures et rangements", items: [{ nom: "Porte", l: 83 }, { nom: "Fenêtre", l: 120, haut: true }, { nom: "Placard", l: 120 }, { nom: "Étagère", l: 80, haut: true }, { nom: "Cloison", l: 100 }] },
  { label: "Électricité et eau", items: [{ nom: "Prise", l: 0 }, { nom: "Sortie de câble", l: 0 }, { nom: "Interrupteur", l: 0 }, { nom: "Point lumineux", l: 0 }, { nom: "Tableau électrique", l: 30, haut: true }, { nom: "Arrivée d'eau", l: 0 }, { nom: "Évacuation", l: 0 }, { nom: "Arrivée de gaz", l: 0 }] },
];

export const euros = (cents: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(cents / 100);
export const qty = (v: string | number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(Number(v));
/** « 12,50 » ou « 12.5 » en centimes ; null si ce n'est pas un montant. */
export const toCents = (v: string) => { const n = Number(v.replace(/\s|€/g, "").replace(",", ".")); return v.trim() && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null; };

/** Le téléphone sait-il partager un fichier ? La vue web de l'application ne sait pas : le PDF y est téléchargé. */
export const canShareFiles = () => typeof navigator !== "undefined" && typeof navigator.canShare === "function" && navigator.canShare({ files: [new File([""], "a.pdf", { type: "application/pdf" })] });
/** Ouvre le partage du téléphone (WhatsApp, e-mail…) avec le PDF. Rend un message si ça n'a pas pu se faire. */
export async function sharePdf(url: string, name: string): Promise<string | null> {
  try {
    const r = await fetch(url, { credentials: "same-origin" });
    if (!r.ok) return "Le PDF n'a pas pu être préparé. Réessayez.";
    await navigator.share({ files: [new File([await r.blob()], `${name.replace(/[^\p{L}\p{N} ._-]+/gu, " ").trim() || "Veanio"}.pdf`, { type: "application/pdf" })] });
    return null;
  } catch (e) { return (e as Error).name === "AbortError" ? null : errorMessage(e); }
}
