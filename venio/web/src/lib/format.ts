const TZ_DEFAULT = "Europe/Paris";
/** Jour abrégé : le portugais écrit « segunda » en entier là où le français dit « lun. ». Trois lettres suffisent, et tiennent dans une case. */
export const abrege = (s: string) => s.replace(/^(\p{L}{3})\p{L}+/u, "$1");

export function fmtDateTime(iso: string, tz = TZ_DEFAULT): string {
  return new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(iso));
}
/** Une absence comme on la dit : « mardi 5 janvier, toute la journée », « du 5 au 8 janvier », « mardi 5 janvier, de 14:00 à 16:00 ». */
export function offLabel(start: string, end: string, tz = TZ_DEFAULT): string {
  const day = (d: Date) => new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: tz }).format(d);
  const last = new Date(new Date(end).getTime() - 60_000), a = day(new Date(start)), b = day(last);
  const from = fmtTime(start, tz), to = fmtTime(end, tz), whole = from === "00:00" && (to === "00:00" || to === "23:59");
  if (a === b) return whole ? `${a}, toute la journée` : `${a}, de ${from} à ${to}`;
  return whole ? `du ${a} au ${b}` : `du ${a} à ${from} au ${day(new Date(end))} à ${to}`;
}
export function fmtDate(iso: string, tz = TZ_DEFAULT): string {
  return abrege(new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: tz }).format(new Date(iso)));
}
export function fmtTime(iso: string, tz = TZ_DEFAULT): string {
  return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(iso));
}
export function fmtDayLabel(isoDate: string): { weekday: string; day: string; month: string } {
  const d = new Date(`${isoDate}T12:00:00`);
  return {
    weekday: abrege(new Intl.DateTimeFormat("fr-FR", { weekday: "short" }).format(d)).replace(".", ""),
    day: String(d.getDate()),
    month: new Intl.DateTimeFormat("fr-FR", { month: "short" }).format(d).replace(".", ""),
  };
}
export function addDays(isoDate: string, n: number): string {
  const d = new Date(`${isoDate}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}
export function todayIso(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
export function pct(v: number | null | undefined): string {
  return v === null || v === undefined ? "—" : `${Math.round(v * 100)} %`;
}

export const MEETING_LABELS: Record<string, string> = {
  on_site: "À domicile / sur place", at_location: "Dans nos locaux", video: "En visio", phone: "Par téléphone",
};
export const CASE_STATUS: Record<string, string> = {
  new: "Nouvelle demande", to_process: "À traiter", waiting: "En attente", confirmed: "Confirmée",
  to_recontact: "À recontacter", postponed: "Reportée", cancelled: "Annulée", done: "Terminée", no_show: "Client absent",
};
export const BOOKING_STATUS: Record<string, string> = {
  confirmed: "Confirmé", cancelled: "Annulé", completed: "Terminé", no_show: "Absent", held: "En cours", expired: "Expiré",
};

export const NOTIF_STATUS: Record<string, string> = {
  scheduled: "Programmé", sent: "Envoyé", logged: "Non envoyé (mode test)", failed: "Échec", cancelled: "Annulé", skipped: "Ignoré", sending: "En cours",
};
export const TEMPLATE_LABELS: Record<string, string> = {
  client_review_request: "Demande d'avis",
  client_confirmation: "Confirmation", client_reminder: "Rappel la veille", client_cancellation: "Annulation",
  client_rescheduled: "Nouvel horaire", business_new_booking: "Pour vous : nouvelle demande", business_cancellation: "Pour vous : annulation", business_rescheduled: "Pour vous : changement d'heure",
  missed_call_sms: "SMS après appel manqué", client_reminder_sms: "Rappel par SMS", loyalty_winback: "Relance fidélité", loyalty_card: "Carte de fidélité", reply: "Votre réponse", campaign: "Campagne",
};

/** Prestations rangées par rubrique, dans l'ordre de la liste. Sans rubrique (ou une seule) : un seul groupe, sans titre. */
export function byCategory<T extends { category?: string | null }>(list: T[]): { title: string | null; items: T[] }[] {
  const names = [...new Set(list.map((s) => s.category?.trim() || null))];
  if (names.filter(Boolean).length === 0 || names.length < 2) return [{ title: null, items: list }];
  return [...names.filter(Boolean), ...(names.includes(null) ? [null] : [])].map((n) => ({ title: n ?? "Autres prestations", items: list.filter((s) => (s.category?.trim() || null) === n) }));
}

// Prix et durée des prestations : même règle que backend/venio/pricing.py.
export type Priced = { duration_min: number; price_cents?: number | null; price_from?: boolean; price_display?: string | null };
export function euros(cents: number): string {
  const whole = Math.floor(cents / 100), rest = cents % 100;
  const text = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");
  return rest ? `${text},${String(rest).padStart(2, "0")}\u00a0€` : `${text}\u00a0€`;   // jamais « 80 » d'un côté et « € » de l'autre
}
export function priceLabel(s: Priced): string | null {
  if (s.price_cents === 0 && !s.price_from) return "Gratuit";
  if (s.price_cents !== null && s.price_cents !== undefined) return `${s.price_from ? "dès " : ""}${euros(s.price_cents)}`;
  return s.price_display || null;
}
export function durationLabel(min: number): string {
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}
export function serviceLine(s: Priced, withPrice = true): string {
  const price = withPrice ? priceLabel(s) : null;
  return price ? `${durationLabel(s.duration_min)} · ${price}` : durationLabel(s.duration_min);
}

/** Sans accent ni majuscule : « ines » et « Inès » se retrouvent. */
export const plain = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
