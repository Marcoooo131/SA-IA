"use client";
// Fiche d'un rendez-vous : qui est le client, ce qu'il faut savoir, et tout ce qu'on peut faire.
import { CalendarClock, Check, MapPin, MessageSquare, Phone, Repeat, RotateCcw, UserX } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Alert, Badge, Button, Checkbox, Spinner, Textarea, buttonClass, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { type Booking, type Detail, type Resource, ORIGIN, clientName, clientTags, dayOf, hm, longDay, minutesOf, smsHref, spanLabel } from "@/lib/agenda";
import { BOOKING_STATUS, euros, fmtDateTime, fmtTime, priceLabel } from "@/lib/format";
import { caseFilePath } from "@/lib/routes";
import { useVeanio } from "@/lib/veanio";
import { PlannedMessages } from "@/components/messages/Planned";
import { CareNote } from "@/components/CareNote";
import { Crew } from "./Crew";
import { names } from "@/lib/extras";
import { BookingMoney } from "./Money";
import { Sheet } from "./Sheet";

export type Prefill = { client?: { key: string; name: string; phone: string | null; email: string | null }; serviceId?: string; resourceId?: string; day?: string; minutes?: number };

const big = "flex flex-col items-center gap-1 rounded-control border border-line py-2.5 text-xs font-medium hover:border-ink/40 active:bg-sunken";

export function BookingSheet({ booking, team, resources, onClose, onChanged, onMove, onRebook }: {
  booking: Booking; team: boolean; resources: Resource[]; onClose: () => void; onChanged: () => void; onMove: (b: Booking) => void; onRebook: (p: Prefill) => void;
}) {
  const me = useMe();
  const toast = useToast();
  const tz = me.tenant.timezone;
  const employee = me.role === "employee";
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [clientNote, setClientNote] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false), [tell, setTell] = useState(true);
  const [early, setEarly] = useState<"" | "completed" | "no_show">("");   // rendez-vous pas encore commencé : un appui de trop ne le termine pas
  const ask = useRef<HTMLDivElement>(null);
  useEffect(() => { if (confirmCancel) ask.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [confirmCancel]);
  const b: Booking = d ?? booking;
  const load = useCallback(() => (booking.external ? Promise.resolve() : api<Detail>(`/agenda/bookings/${booking.id}`).then(setD).catch((e) => setError(errorMessage(e)))), [booking]);
  useEffect(() => { load(); }, [load]);
  useVeanio(load);
  /** Une note écrite n'est jamais perdue en fermant : elle est enregistrée, sinon le panneau reste ouvert et dit pourquoi. */
  const close = async () => {
    try {
      if (d?.client?.key && clientNote !== null && clientNote !== d.client_note) await api("/clients/note", { method: "PUT", body: { key: d.client.key, note: clientNote, favorite: d.client.favorite, was: d.client_note } });
      if (note.trim()) await api(`/agenda/bookings/${b.id}/notes`, { method: "POST", body: { body: note } });
      if (note.trim() || (clientNote !== null && clientNote !== d?.client_note)) { toast("Note enregistrée"); onChanged(); }
      onClose();
    } catch (e) { setError(errorMessage(e)); }
  };

  const act = async (key: string, fn: () => Promise<unknown>, done?: string, close = false) => {
    setBusy(key); setError("");
    try { await fn(); onChanged(); if (close) onClose(); else await load(); if (done) toast(done); } catch (e) { setError(errorMessage(e)); }
    setBusy("");
  };
  const setStatus = (status: string, done: string, close = false) => act(status, () => api(`/bookings/${b.id}`, { method: "PATCH", body: { status } }), done, close);

  const day = dayOf(b.starts_at, tz);
  const when = `${longDay(day)}, ${fmtTime(b.starts_at, tz)} – ${fmtTime(b.ends_at, tz)}`;
  const length = (Date.parse(b.ends_at) - Date.parse(b.starts_at)) / 60000;
  const future = Date.parse(b.starts_at) > Date.now();
  const address = [b.location?.line, [b.location?.postal_code, b.location?.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const sms = `Bonjour ${b.first_name ?? ""}, votre rendez-vous « ${b.service_name} » chez ${me.tenant.name} est ${future ? "confirmé" : "noté"} ${longDay(day)} à ${hm(minutesOf(b.starts_at, tz))}.${d?.manage_url && future ? ` Pour le modifier : ${d.manage_url}` : ""}`;
  const price = priceLabel({ duration_min: length, price_cents: b.price_cents, price_from: b.price_from });

  return (
    <Sheet title={clientName(b)} onClose={close}
      subtitle={<span className="first-letter:uppercase">{when}</span>}
      footer={b.status === "confirmed" && !b.external && b.can_act !== false ? (
        <div className="grid grid-cols-2 gap-2">
          <Button loading={busy === "completed"} icon={<Check className="h-4 w-4" />} onClick={() => (future && early !== "completed" ? setEarly("completed") : setStatus("completed", "Rendez-vous terminé."))}>{early === "completed" ? "Terminé ? Oui" : "Terminé"}</Button>
          <Button variant="secondary" loading={busy === "no_show"} icon={<UserX className="h-4 w-4" />} onClick={() => (future && early !== "no_show" ? setEarly("no_show") : setStatus("no_show", "Client noté absent."))}>{early === "no_show" ? "Absent ? Oui" : "Absent"}</Button>
        </div>
      ) : !employee && (b.status === "completed" || b.status === "no_show") ? (
        <Button variant="secondary" className="w-full" loading={busy === "reopen"} icon={<RotateCcw className="h-4 w-4" />}
          onClick={() => act("reopen", () => api(`/agenda/bookings/${b.id}/reopen`, { method: "POST" }), "Rendez-vous rouvert.")}>Annuler « {BOOKING_STATUS[b.status].toLowerCase()} »</Button>
      ) : undefined}>
      <div className="space-y-5">
        <div className="flex flex-wrap gap-1.5">
          {b.status !== "confirmed" && <Badge tone={b.status === "completed" ? "good" : "bad"}>{BOOKING_STATUS[b.status]}</Badge>}
          {clientTags(b).map((t) => <Badge key={t.key} tone={t.tone}>{t.label}</Badge>)}
        </div>
        {error && <Alert>{error}</Alert>}
        {d && <CareNote texts={[d.client_note, b.note, ...d.notes.map((n) => n.body), ...d.answers.filter((x) => x.display && !/^(?:non|aucune?|rien|—|-)\b/i.test(x.display)).map((x) => (/allerg|santé|médical/i.test(x.question) ? `${x.question.replace(/\s*\?$/, "")} : ${x.display}` : x.display))]} />}

        <div className="text-sm">
          <p className="text-base font-medium">{b.service_name}{!!b.extras?.length && ` avec ${names(b.extras)}`}</p>
          <p className="text-ink-muted">{[spanLabel(length), price, team || employee ? null : b.resource_name].filter(Boolean).join(", ")}{team && `, avec ${b.resource_name}`}</p>
          {b.promo && <p className="mt-1 text-ink-muted">Promotion {b.promo.name} ({b.promo.label}){b.promo.old_price_cents != null && `, au lieu de ${euros(b.promo.old_price_cents)}`}</p>}
          {b.deposit && <p className="mt-1 text-ink-muted">Acompte de {euros(b.deposit.amount_cents)} {b.deposit.status === "refunded" ? "remboursé" : "payé"}</p>}
          {b.origin && <p className="mt-1 text-ink-muted">{ORIGIN[b.origin]}</p>}
          {b.external && <p className="mt-1 text-ink-muted">Importé depuis {b.resource_name} : modifiez-le là-bas.</p>}
        </div>

        <div className={cx("grid gap-2", !employee && b.status === "confirmed" && !b.external ? "grid-cols-4" : "grid-cols-3")}>
          {b.phone && <a className={big} href={`tel:${b.phone.replace(/\s/g, "")}`}><Phone aria-hidden className="h-5 w-5" />Appeler</a>}
          {b.phone && <a className={big} href={smsHref(b.phone, sms)}><MessageSquare aria-hidden className="h-5 w-5" />SMS</a>}
          {address && <a className={big} target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`}><MapPin aria-hidden className="h-5 w-5" />Y aller</a>}
          {!employee && b.status === "confirmed" && !b.external && <button type="button" className={big} onClick={() => onMove(b)}><CalendarClock aria-hidden className="h-5 w-5" />{team ? "Déplacer, confier" : "Déplacer"}</button>}
          {!employee && b.client?.key && <button type="button" className={big} onClick={() => onRebook({ client: { key: b.client!.key!, name: clientName(b), phone: b.phone, email: d?.email ?? null }, serviceId: b.service_id, resourceId: b.resource_id, day, minutes: minutesOf(b.starts_at, tz) })}><Repeat aria-hidden className="h-5 w-5" />Reprendre</button>}
        </div>
        {address && <p className="text-sm text-ink-muted">{address}</p>}

        {!d && !b.external && !error && <Spinner label="Chargement de la fiche…" />}
        {d && !employee && !b.external && <Crew d={d} resources={resources} onChanged={async () => { onChanged(); await load(); }} />}
        {d && !employee && !b.external && d.offered && <BookingMoney d={d} tz={tz} onChanged={async () => { onChanged(); await load(); }} />}
        {d?.pack && employee && <p className="text-sm text-ink-muted">Séance {d.pack.number} sur {d.pack.total} de son carnet.</p>}
        {d && (
          <>
            {d.answers.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Sa demande</h3>
                <dl className="space-y-1.5 text-sm">{d.answers.filter((a) => a.display && a.display !== "—").map((a, i) => <div key={i}><dt className="text-xs text-ink-muted">{a.question}</dt><dd>{a.display}</dd></div>)}</dl>
              </section>
            )}
            {!employee && d.client && d.client.visits > 0 && (
              <dl className="grid grid-cols-3 divide-x divide-line rounded-control bg-paper py-3 text-center">
                <div><dd className="tabular text-lg font-semibold">{d.client.visits}</dd><dt className="text-xs text-ink-muted">visite{d.client.visits > 1 && "s"}</dt></div>
                <div><dd className="tabular text-lg font-semibold">{d.spent_cents ? euros(d.spent_cents) : "—"}</dd><dt className="text-xs text-ink-muted">au total*</dt></div>
                <div><dd className="tabular text-lg font-semibold">{d.client.no_shows}</dd><dt className="text-xs text-ink-muted">absence{d.client.no_shows > 1 && "s"}</dt></div>
              </dl>
            )}
            {!employee && d.client?.key && (
              <section className="space-y-2">
                <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">À savoir sur ce client</h3><Link href={`/app/clients?fiche=${encodeURIComponent(d.client.key)}`} className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-2">Ouvrir sa fiche</Link></div>
                <Textarea rows={2} maxLength={4000} aria-label="À savoir sur ce client" placeholder="Préférences, habitudes, code de l'immeuble… Affiché à chaque visite." value={clientNote ?? d.client_note} onChange={(e) => setClientNote(e.target.value)} />
                {clientNote !== null && clientNote !== d.client_note && (
                  <Button size="sm" loading={busy === "cnote"} onClick={() => act("cnote", async () => { await api("/clients/note", { method: "PUT", body: { key: d.client!.key, note: clientNote, favorite: d.client!.favorite, was: d.client_note } }); setClientNote(null); }, "Fiche client enregistrée.")}>Enregistrer</Button>
                )}
              </section>
            )}
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Notes du rendez-vous</h3>
              {d.notes.map((n) => <div key={n.id} className="rounded-control bg-paper p-3 text-sm"><p className="whitespace-pre-line">{n.body}</p><p className="mt-1 text-xs text-ink-muted">{[n.author, fmtDateTime(n.created_at, tz)].filter(Boolean).join(", ")}</p></div>)}
              {b.can_act !== false && <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (note.trim()) act("note", async () => { await api(`/agenda/bookings/${b.id}/notes`, { method: "POST", body: { body: note } }); setNote(""); }); }}>
                <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="Ajouter une note (invisible pour le client)" aria-label="Nouvelle note" className="min-w-0 flex-1 rounded-control border border-line-strong px-3 py-2 text-sm outline-none focus:border-ink" />
                <Button type="submit" variant="secondary" loading={busy === "note"} disabled={!note.trim()}>Ajouter</Button>
              </form>}
            </section>
            {!employee && !!d.messages?.length && <PlannedMessages list={d.messages} name={b.first_name || "ce client"} tz={tz} onChanged={load} />}
            {!employee && d.messages?.length === 0 && b.status === "confirmed" && future && !d.email && <p className="text-sm text-ink-muted">Aucun message ne partira : {b.first_name || "ce client"} n&apos;a pas d&apos;adresse e-mail.</p>}
            {d.history.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Autres rendez-vous</h3>
                <ul className="divide-y divide-line text-sm">{d.history.map((h) => (
                  <li key={h.id} className="flex justify-between gap-3 py-2"><span className="min-w-0"><span className="block truncate">{h.service_name}</span><span className="block text-xs text-ink-muted first-letter:uppercase">{fmtDateTime(h.starts_at, tz)}</span></span>
                    <span className={cx("shrink-0 text-xs", h.status === "no_show" || h.status === "cancelled" ? "text-danger" : "text-ink-muted")}>{BOOKING_STATUS[h.status]}</span></li>))}</ul>
              </section>
            )}
            {!employee && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4 text-sm">
                {b.case_file_id && <Link className="inline-flex min-h-11 items-center font-medium underline" href={caseFilePath(b.case_file_id)}>Dossier complet{d.files > 0 && ` (${d.files} photo${d.files > 1 ? "s" : ""})`}</Link>}
                {b.status === "confirmed" && !confirmCancel && <button type="button" className="inline-flex min-h-11 items-center text-danger underline underline-offset-2" onClick={() => setConfirmCancel(true)}>Annuler le rendez-vous</button>}
              </div>
            )}
            {confirmCancel && (
              <div ref={ask}><Alert kind="warning" title="Annuler ce rendez-vous ?">
                <p>{!d.email ? "Ce client n'a pas d'e-mail : pensez à l'appeler ou à lui écrire." : tell ? `${b.first_name} sera prévenu(e) par e-mail.` : `Aucun message ne partira : prévenez ${b.first_name} vous-même.`}{b.deposit?.status === "paid" && " Son acompte sera remboursé."}</p>
                {d.email && <div className="mt-2"><Checkbox checked={tell} onChange={(e) => setTell(e.target.checked)} label="Prévenir par e-mail" /></div>}
                <div className="mt-2 flex flex-wrap gap-2"><Button variant="danger" loading={busy === "cancelled"} onClick={() => act("cancelled", () => api(`/bookings/${b.id}`, { method: "PATCH", body: { status: "cancelled", notify: tell } }), tell ? "Rendez-vous annulé." : "Rendez-vous annulé, sans message.", true)}>Annuler le rendez-vous</Button><Button variant="ghost" onClick={() => setConfirmCancel(false)}>Garder</Button></div>
              </Alert></div>
            )}
            {!employee && !!d.spent_cents && <p className="text-xs text-ink-subtle">* Estimation d&apos;après vos prix affichés.</p>}
          </>
        )}
      </div>
    </Sheet>
  );
}
