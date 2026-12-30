// Fiches clients : types renvoyés par /api/clients (backend/venio/modules/clients.py) et textes d'affichage.
import { PAYS } from "@/langues/langue";
import type { Due, Pack } from "./extras";
export type ClientRow = { found?: string | null;
  key: string; first_name: string; last_name: string | null; email: string | null; phone: string | null; visits: number; no_shows: number;
  last_visit: string | null; next_visit: string | null; favorite: boolean; has_note: boolean; to_call?: boolean; tags?: string[]; owes_cents?: number | null; pack_left?: number | null;
};
export type Segment = "tous" | "a_rappeler" | "nouveaux" | "fideles" | "inactifs" | "annules" | "absents" | "a_regler" | "carnets";
export type Counts = Record<Segment | "doublons", number>;
export type ClientList = { clients: ClientRow[]; total?: number; counts?: Counts | null };
export type PairCard = { id: string; first_name: string; last_name: string | null; email: string | null; phone: string | null; visits: number; last_visit: string | null; next_visit: string | null };
export type Pair = { reason: string; clients: [PairCard, PairCard] };
export type ClientEvent = { kind: "booking" | "call" | "sms" | "email" | "message" | "loyalty" | "review" | "note"; at: string; title: string; text: string; href: string | null; state: "good" | "bad" | "warn" | "neutral"; message?: string | null };
export type Identity = { first_name: string; last_name: string | null; email: string | null; phone: string | null; contact_ids: string[] };
export type ClientFile = { id: string; name: string; mime: string; size: number; created_at: string; case_file_id: string | null; added: boolean };
export type ClientDetail = ClientRow & {
  files?: ClientFile[];
  note: string; bookings: { id: string; starts_at: string; status: string; service: string; case_file_id: string | null }[];
  // Absents tant que la base n'a pas reçu la mise à jour « fiche client unique ».
  created_at?: string; cancelled?: number; spent_cents?: number; events?: ClientEvent[]; loyalty?: { balance_cents: number; stamps: number; number: string }[];
  address?: string | null; told?: { case_file_id: string; at: string; answers: { question: string; display: string }[] } | null;   // où aller, et ce que la personne a répondu à sa dernière demande
  packs?: Pack[] | null; dues?: Due[] | null;
  sms_stop?: boolean; quiet?: boolean; refused?: boolean; identities?: Identity[]; duplicates?: Pair[];
  merges?: { id: string; merged_at: string; first_name: string; last_name: string | null; reach: string | null; automatic: boolean }[];
};

export const SEGMENTS: [Segment, string][] = [
  ["tous", "Tous"], ["a_rappeler", "À rappeler"], ["a_regler", "À régler"], ["carnets", "Carnets"], ["nouveaux", "Nouveaux"], ["fideles", "Fidèles"], ["inactifs", "Pas revenus"], ["annules", "Ont annulé"], ["absents", "Absents"]];
export const SEGMENT_HELP: Partial<Record<Segment, string>> = {
  a_rappeler: "Appel manqué ou message encore sans réponse.", a_regler: "Ils vous doivent encore quelque chose.", carnets: "Ils ont pris un carnet de séances.", nouveaux: "Fiche créée depuis 30 jours ou moins.", fideles: "Au moins 3 visites.",
  inactifs: "Dernière visite il y a plus de 3 mois, rien de prévu.", annules: "Au moins un rendez-vous annulé.", absents: "Au moins une absence sans prévenir.",
};

export const fullName = (c: { first_name: string; last_name?: string | null }) => [c.first_name, c.last_name].filter(Boolean).join(" ");
/** 06 12 34 56 78 plutôt que +33612345678 ; 912 345 678 au Portugal. */
export function showPhone(p: string | null | undefined): string {
  if (!p) return "";
  const pt = PAYS === "PT" && /^(?:\+351|00351)?([29]\d{2})(\d{3})(\d{3})$/.exec(p.replace(/[^\d+]/g, ""));
  if (pt) return pt.slice(1).join(" ");
  const d = p.replace(/[^\d+]/g, "").replace(/^0033/, "+33"), n = d.startsWith("+33") ? `0${d.slice(3)}` : d;
  return /^0\d{9}$/.test(n) ? n.replace(/(\d{2})(?=\d)/g, "$1 ") : p;
}
export const showDay = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "");
