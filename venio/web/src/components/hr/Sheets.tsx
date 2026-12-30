"use client";
// Panneaux de saisie : congé ou absence, heures, et décision du responsable.
import { Check, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useMe } from "@/components/AppShell";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Badge, Button, Checkbox, Field, Input, Select, Textarea, useToast } from "@/components/ui";
import { dayOf } from "@/lib/agenda";
import { PAYS } from "@/langues/langue";
import { api, errorMessage } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { bookingPath } from "@/lib/routes";
import { type Absence, type AbsenceType, type Entry, KINDS, type MovedBooking, STATUS, TYPES, daysLabel, periodLabel } from "@/lib/hr";

type Person = { id: string; name: string };

/** Congé ou absence. `self` : le salarié fait une demande ; sinon le responsable l'enregistre directement. */
export function AbsenceSheet({ people, who, day, self, onClose, onDone }: { people?: Person[]; who?: string; day?: string; self?: boolean; onClose: () => void; onDone: () => void }) {
  const me = useMe();
  const toast = useToast();
  const first = day ?? dayOf(new Date(), me.tenant.timezone);
  const [f, setF] = useState({ resource_id: who ?? people?.[0]?.id ?? "", type: "cp" as AbsenceType, start: first, end: first, part: "full", start_noon: false, end_noon: false, note: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [moved, setMoved] = useState<MovedBooking[] | null>(null);
  const single = f.start === f.end;

  const save = async () => {
    setBusy(true); setError("");
    const body = { type: f.type, start_date: f.start, end_date: f.end, note: f.note.trim() || null,
      start_noon: single ? f.part === "pm" : f.start_noon, end_noon: single ? f.part === "am" : f.end_noon };
    try {
      if (self) { await api("/hr/me/absences", { method: "POST", body }); toast("Demande envoyée à votre responsable."); onDone(); onClose(); return; }
      const r = await api<{ absence: Absence; bookings: MovedBooking[] }>("/hr/absences", { method: "POST", body: { ...body, resource_id: f.resource_id } });
      onDone();
      if (r.bookings.length) setMoved(r.bookings); else { toast(`${daysLabel(r.absence.days)} : l'agenda est bloqué.`); onClose(); }
    } catch (e) { setError(errorMessage(e)); }
    setBusy(false);
  };

  if (moved) return <Sheet title="Absence enregistrée" onClose={onClose} footer={<Button className="w-full" onClick={onClose}>J&apos;ai compris</Button>}><ToMove bookings={moved} /></Sheet>;
  return (
    <Sheet guard title={self ? "Demander un congé" : "Congé ou absence"} onClose={onClose}
      footer={<Button className="w-full" loading={busy} disabled={!self && !f.resource_id} onClick={save}>{self ? "Envoyer la demande" : "Enregistrer l'absence"}</Button>}>
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {!self && <Field label="Employé"><Select value={f.resource_id} onChange={(e) => setF({ ...f, resource_id: e.target.value })}>{people?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>}
        <Field label="Type"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as AbsenceType })}>{Object.entries(TYPES).filter(([k]) => PAYS === "FR" || k !== "rtt").map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Premier jour"><Input type="date" value={f.start} onChange={(e) => e.target.value && setF({ ...f, start: e.target.value, end: f.end < e.target.value || single ? e.target.value : f.end })} /></Field>
          <Field label="Dernier jour"><Input type="date" min={f.start} value={f.end} onChange={(e) => e.target.value && setF({ ...f, end: e.target.value })} /></Field>
        </div>
        {single ? (
          <Field label="Durée"><Select value={f.part} onChange={(e) => setF({ ...f, part: e.target.value })}><option value="full">Journée entière</option><option value="am">Matin (jusqu&apos;à 13 h)</option><option value="pm">Après-midi (à partir de 13 h)</option></Select></Field>
        ) : (
          <div className="space-y-2">
            <Checkbox checked={f.start_noon} onChange={(e) => setF({ ...f, start_noon: e.target.checked })} label="Commence l'après-midi du premier jour" />
            <Checkbox checked={f.end_noon} onChange={(e) => setF({ ...f, end_noon: e.target.checked })} label="Se termine à la mi-journée du dernier jour" />
          </div>
        )}
        <Field label="Message (facultatif)" hint="N'écrivez jamais de motif médical ici."><Textarea rows={2} maxLength={500} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <p className="text-sm text-ink-muted">Seuls les jours habituellement travaillés sont comptés, hors jours fériés.{!self && " L'agenda de cette personne est bloqué tout de suite."}</p>
      </div>
    </Sheet>
  );
}

function ToMove({ bookings }: { bookings: MovedBooking[] }) {
  const me = useMe();
  return (
    <div className="space-y-3">
      <Alert kind="warning" title={`${bookings.length} rendez-vous à déplacer`}>{bookings.length > 1 ? "Ils tombent" : "Il tombe"} pendant l&apos;absence. Aucun client n&apos;a été prévenu : déplacez-les ou confiez-les à quelqu&apos;un d&apos;autre depuis l&apos;agenda.</Alert>
      <ul className="divide-y divide-line text-sm">
        {bookings.map((b) => (
          <li key={b.id}><Link className="flex items-center justify-between gap-3 py-3" href={bookingPath(b.id)}>
            <span className="min-w-0"><span className="block font-medium">{[b.first_name, b.last_name].filter(Boolean).join(" ") || "Client"}</span><span className="block text-ink-muted first-letter:uppercase">{fmtDateTime(b.starts_at, me.tenant.timezone)}, {b.service_name}</span></span>
            <span className="shrink-0 underline underline-offset-2">Ouvrir</span></Link></li>
        ))}
      </ul>
    </div>
  );
}

/** Fiche d'une absence, avec la décision du responsable. */
export function AbsenceDetail({ a, onClose, onDone }: { a: Absence; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [answer, setAnswer] = useState("");
  const [days, setDays] = useState(String(a.days).replace(".", ","));
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [moved, setMoved] = useState<MovedBooking[] | null>(null);
  const act = async (key: string, body: Record<string, unknown>, done: string) => {
    setBusy(key); setError("");
    try {
      const r = await api<{ bookings: MovedBooking[] }>(`/hr/absences/${a.id}`, { method: "PATCH", body });
      onDone(); toast(done);
      if (key === "approved" && r.bookings.length) setMoved(r.bookings); else onClose();
    } catch (e) { setError(errorMessage(e)); }
    setBusy("");
  };
  const n = Number(days.replace(",", "."));
  const changed = Number.isFinite(n) && n >= 0 && days.trim() !== "" && n !== a.days;
  const pending = a.status === "pending";
  if (moved) return <Sheet title="Absence acceptée" onClose={onClose} footer={<Button className="w-full" onClick={onClose}>J&apos;ai compris</Button>}><ToMove bookings={moved} /></Sheet>;
  return (
    <Sheet title={a.name ?? "Absence"} subtitle={a.label} onClose={onClose}
      footer={pending ? (
        <div className="grid grid-cols-2 gap-2">
          <Button icon={<Check className="h-4 w-4" />} loading={busy === "approved"} onClick={() => act("approved", { status: "approved", answer, ...(changed ? { days: n } : {}) }, "Absence acceptée.")}>Accepter</Button>
          <Button variant="danger" icon={<X className="h-4 w-4" />} loading={busy === "refused"} onClick={() => act("refused", { status: "refused", answer }, "Demande refusée.")}>Refuser</Button>
        </div>
      ) : a.status === "approved" ? <Button variant="danger" className="w-full" loading={busy === "cancelled"} onClick={() => act("cancelled", { status: "cancelled", answer }, "Absence annulée, l'agenda est rouvert.")}>Annuler cette absence</Button> : undefined}>
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <div><p className="font-medium first-letter:uppercase">{periodLabel(a)}</p><p className="mt-1"><Badge tone={STATUS[a.status].tone}>{STATUS[a.status].label}</Badge></p></div>
        {!!a.bookings && <Alert kind="warning">{a.bookings} rendez-vous déjà pris sur cette période. La liste s&apos;affiche après votre accord pour les déplacer.</Alert>}
        {a.note && <p className="rounded-control bg-paper p-3 text-sm whitespace-pre-line">{a.note}</p>}
        <div className="flex items-end gap-2">
          <Field label="Jours décomptés" className="w-36"><Input inputMode="decimal" value={days} onChange={(e) => setDays(e.target.value)} /></Field>
          {changed && !pending && <Button variant="secondary" loading={busy === "days"} onClick={() => act("days", { days: n }, "Décompte corrigé.")}>Corriger</Button>}
        </div>
        {a.status !== "refused" && <Field label="Message à l'employé (facultatif)" hint="Envoyé par e-mail avec votre décision."><Textarea rows={2} maxLength={500} value={answer} onChange={(e) => setAnswer(e.target.value)} /></Field>}
      </div>
    </Sheet>
  );
}

/** Heures : supplémentaires, récupérées ou payées. */
export function HoursSheet({ people, who, self, onClose, onDone }: { people?: Person[]; who?: string; self?: boolean; onClose: () => void; onDone: () => void }) {
  const me = useMe();
  const toast = useToast();
  const today = dayOf(new Date(), me.tenant.timezone);
  const [f, setF] = useState({ resource_id: who ?? people?.[0]?.id ?? "", kind: "overtime" as Entry["kind"], day: today, h: "1", m: "0", note: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const minutes = (Number(f.h) || 0) * 60 + Number(f.m);
  const save = async () => {
    setBusy(true); setError("");
    const body = { day: f.day, minutes, note: f.note.trim() || null };
    try {
      if (self) await api("/hr/me/entries", { method: "POST", body });
      else await api("/hr/entries", { method: "POST", body: { ...body, resource_id: f.resource_id, kind: f.kind } });
      toast(self ? "Heures envoyées à votre responsable." : "Heures enregistrées."); onDone(); onClose();
    } catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  return (
    <Sheet guard title={self ? "Déclarer des heures supplémentaires" : "Heures"} onClose={onClose}
      footer={<Button className="w-full" loading={busy} disabled={minutes < 5 || (!self && !f.resource_id)} onClick={save}>{self ? "Envoyer" : "Enregistrer les heures"}</Button>}>
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {!self && <>
          <Field label="Employé"><Select value={f.resource_id} onChange={(e) => setF({ ...f, resource_id: e.target.value })}>{people?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
          <Field label="Type" hint={KINDS[f.kind].help}><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Entry["kind"] })}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
        </>}
        <Field label="Jour"><Input type="date" value={f.day} max={self ? today : undefined} onChange={(e) => e.target.value && setF({ ...f, day: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Heures"><Input type="number" inputMode="numeric" min={0} max={self ? 23 : 400} value={f.h} onChange={(e) => setF({ ...f, h: e.target.value })} /></Field>
          <Field label="Minutes"><Select value={f.m} onChange={(e) => setF({ ...f, m: e.target.value })}>{[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((x) => <option key={x} value={x}>{x}</option>)}</Select></Field>
        </div>
        <Field label="Précision (facultatif)"><Input maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Fermeture tardive, inventaire…" /></Field>
      </div>
    </Sheet>
  );
}

export function EntryRow({ w, showName, bare, onDelete }: { w: Entry; showName?: boolean; bare?: boolean; onDelete?: () => void }) {
  const h = Math.floor(w.minutes / 60), m = w.minutes % 60;
  return (
    <li className="flex items-center gap-3 py-3 text-sm">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{showName ? w.name : w.label}</span>
        <span className="block text-ink-muted">{new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${w.day}T12:00:00Z`))}{showName && `, ${w.label.toLowerCase()}`}{w.note && `, ${w.note}`}</span>
      </span>
      {!bare && w.status !== "approved" && <Badge tone={STATUS[w.status].tone}>{STATUS[w.status].label}</Badge>}
      <span className="tabular shrink-0 font-semibold">{KINDS[w.kind].sign} {h ? `${h} h` : ""}{m ? ` ${String(m).padStart(h ? 2 : 1, "0")}${h ? "" : " min"}` : ""}</span>
      {onDelete && <button type="button" onClick={onDelete} aria-label="Supprimer ces heures" className="-mr-2 rounded-control p-2 text-ink-muted hover:bg-sunken hover:text-danger"><Trash2 className="h-4 w-4" /></button>}
    </li>
  );
}

export function AbsenceRow({ a, showName, bare, onOpen, action }: { a: Absence; showName?: boolean; bare?: boolean; onOpen?: () => void; action?: React.ReactNode }) {
  const inner = (
    <>
      <span className="min-w-0 flex-1 text-left">
        <span className="block font-medium">{showName ? a.name : a.label}</span>
        <span className="block text-ink-muted first-letter:uppercase">{periodLabel(a)}{showName && `, ${a.label.toLowerCase().replace("rtt", "RTT")}`}</span>
        {!onOpen && a.answer && <span className="mt-1 block text-ink-muted">Réponse : {a.answer}</span>}
      </span>
      {!bare && a.status !== "approved" && <Badge tone={STATUS[a.status].tone}>{STATUS[a.status].label}</Badge>}
      <span className="tabular shrink-0 font-semibold">{daysLabel(a.days)}</span>
      {action}
    </>
  );
  return <li>{onOpen ? <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 py-3 text-sm hover:bg-sunken/50">{inner}</button> : <div className="flex items-center gap-3 py-3 text-sm">{inner}</div>}</li>;
}
