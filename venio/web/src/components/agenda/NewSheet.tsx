"use client";
// Ajout rapide : un rendez-vous (téléphone, comptoir) ou une période bloquée.
import { UserRound, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Alert, Button, Checkbox, Field, Input, Select, Tabs, Textarea } from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";
import { type Resource, type Service, clientName, fromHm, hm, spanLabel, toInstant } from "@/lib/agenda";
import { plain, serviceLine } from "@/lib/format";
import { promoText } from "@/lib/promotions";
import { ExtraPicker } from "@/components/ExtraPicker";
import { withExtras } from "@/lib/extras";
import { CrewPicker } from "./Crew";
import type { Prefill } from "./BookingSheet";
import { Sheet } from "./Sheet";
import { When } from "./When";

type Found = { key: string; first_name: string; last_name: string | null; phone: string | null; email: string | null; visits: number; no_shows: number };
/** « ines » trouve Inès : pas de fiche en double. */
async function known(name: string): Promise<Found[]> {
  const words = plain(name).trim().split(/\s+/);
  const r = await api<{ clients: Found[] }>(`/clients?q=${encodeURIComponent(name.trim().split(/\s+/).at(-1)!)}`);
  return r.clients.filter((c) => { const all = plain(`${clientName(c)} ${c.phone ?? ""} ${c.email ?? ""}`); return words.every((w) => all.includes(w)); }).slice(0, 5);
}
type Created = { created: { id: string }[]; skipped: { start: string; reason: string }[]; emailed: boolean };

// La saisie en cours survit à un rechargement ou à une page fermée par le téléphone. Rien ne quitte l'appareil.
const DRAFT = "veanio:nouveau-rdv", KEPT = 30 * 60_000;
type Written = { name: string; phone: string; email: string; note: string; address: string };
const written = (): Written | null => { try { const d = JSON.parse(sessionStorage.getItem(DRAFT) ?? "null"); return d && Date.now() - d.at < KEPT ? d : null; } catch { return null; } };
const forget = () => { try { sessionStorage.removeItem(DRAFT); } catch { /* navigation privée */ } };

export function NewSheet({ prefill, services, resources, onClose, onCreated, onBlocked }: {
  prefill: Prefill & { day: string; minutes: number; auto?: boolean }; services: Service[]; resources: Resource[]; onClose: () => void;
  onCreated: (r: Created) => void; onBlocked: () => void;
}) {
  const me = useMe();
  const tz = me.tenant.timezone;
  const people = resources.filter((r) => r.is_active);
  const [tab, setTab] = useState<"rdv" | "bloc">("rdv");
  const [client, setClient] = useState(prefill.client ?? null);
  const [draft] = useState(() => (prefill.client ? null : written()));
  const [name, setName] = useState(draft?.name ?? "");
  const [phone, setPhone] = useState(draft?.phone ?? "");
  const [email, setEmail] = useState(draft?.email ?? "");
  const [isNew, setIsNew] = useState(false);
  const [twins, setTwins] = useState<Found[]>([]);   // quelqu'un porte déjà ce nom : la question est posée avant de créer une fiche
  const [found, setFound] = useState<Found[]>([]);
  const [serviceId, setServiceId] = useState(prefill.serviceId ?? services.find((s) => s.is_active)?.id ?? "");
  const base = services.find((s) => s.id === serviceId), offered = base?.extras ?? [];
  const [plus, setPlus] = useState<string[]>([]), [crew, setCrew] = useState<string[]>([]);   // suppléments, puis ceux qui viennent aussi
  const service = base && withExtras(base, offered.filter((x) => plus.includes(x.id)));
  const [duration, setDuration] = useState<number | null>(null);
  const [resourceId, setResourceId] = useState(prefill.resourceId ?? people[0]?.id ?? "");
  const [day, setDay] = useState(prefill.day);
  const [time, setTime] = useState(hm(prefill.minutes));
  const [auto, setAuto] = useState(!!prefill.auto);
  const [end, setEnd] = useState(hm(Math.min(1439, prefill.minutes + 60)));
  const [allDay, setAllDay] = useState(false);
  const [until, setUntil] = useState(prefill.day);
  const [reason, setReason] = useState("");
  const [blockWho, setBlockWho] = useState(prefill.resourceId ?? "");
  const [address, setAddress] = useState(draft?.address ?? "");
  const [note, setNote] = useState(draft?.note ?? "");
  const [repeat, setRepeat] = useState(0);
  const [count, setCount] = useState(6);
  const [notify, setNotify] = useState(true);
  const [promo, setPromo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; force: boolean } | null>(null);

  useEffect(() => {
    if (client || ![name, phone, email, note, address].some((x) => x.trim())) return;
    try { sessionStorage.setItem(DRAFT, JSON.stringify({ name, phone, email, note, address, at: Date.now() })); } catch { /* navigation privée */ }
  }, [client, name, phone, email, note, address]);

  // Clients déjà connus, proposés pendant la frappe.
  useEffect(() => {
    setTwins([]); setIsNew(false);
    if (client || name.trim().length < 2) { setFound([]); return; }
    let live = true;
    const t = setTimeout(() => known(name).then((l) => { if (live) setFound(l); }).catch(() => {}), 220);
    return () => { live = false; clearTimeout(t); };
  }, [name, client]);
  useEffect(() => { setError(null); }, [day, time, serviceId, resourceId, duration, end, plus, crew]);

  const submit = async (force = false, who = client, sure = isNew) => {
    setBusy(true); setError(null);
    try {
      if (tab === "rdv" && !who && !sure) {
        const words = plain(name).trim().split(/\s+/), digits = phone.replace(/\D/g, "").slice(-9);
        const same = (await known(name).catch(() => [])).filter((c) => words.every((w) => plain(clientName(c)).split(/[\s-]+/).includes(w)) && !(digits && c.phone && c.phone.replace(/\D/g, "").slice(-9) !== digits));
        if (same.length) { setTwins(same.slice(0, 3)); setBusy(false); return; }
      }
      if (tab === "bloc") {
        const a = toInstant(day, allDay ? 0 : fromHm(time), tz), b = allDay ? toInstant(until < day ? day : until, 1440, tz) : toInstant(day, fromHm(end), tz);
        if (b <= a) { setError({ text: "L'heure de fin doit être après le début.", force: false }); setBusy(false); return; }
        await api("/settings/time-off", { method: "POST", body: { resource_id: blockWho || null, starts_at: a.toISOString(), ends_at: b.toISOString(), reason: reason.trim() || null } });
        onBlocked();
        return;
      }
      const [first, ...rest] = name.trim().split(/\s+/);
      const made = await api<Created>("/agenda/bookings", { method: "POST", body: {
        service_id: serviceId, resource_id: resourceId, start: toInstant(day, fromHm(time), tz).toISOString(), duration_min: duration, extras: plus, people: crew.filter((i) => i !== resourceId),
        ...(who ? { client_key: who.key } : { first_name: first ?? "", last_name: rest.join(" "), phone, email }),
        address, note, notify, promo, force, repeat_weeks: repeat, repeat_count: repeat ? count : 1 } });
      forget();
      onCreated(made);
    } catch (e) {
      setError({ text: errorMessage(e), force: e instanceof ApiError && !!e.extra.forceable });
      setBusy(false);
    }
  };
  const reachable = client ? client.email : email;
  const durations = [...new Set([15, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360, 480, service?.duration_min ?? 60])].sort((a, b) => a - b);

  return (
    <Sheet guard title={tab === "rdv" ? "Nouveau rendez-vous" : "Bloquer du temps"} onClose={() => { forget(); onClose(); }} footer={
      <div className="space-y-2">
        {twins.length > 0 && <Alert kind="info"><p className="font-medium">{twins.length > 1 ? "Vous avez déjà des clients de ce nom" : `Vous avez déjà ${clientName(twins[0])}`}</p>
          <div className="mt-1 flex flex-wrap gap-x-4">
            {twins.map((c) => <button key={c.key} type="button" className="min-h-11 text-left font-semibold underline underline-offset-2" onClick={() => { const mine = { key: c.key, name: clientName(c), phone: c.phone, email: c.email }; setClient(mine); setTwins([]); submit(false, mine); }}>{twins.length > 1 ? `C'est ${clientName(c)}${c.phone ? `, ${c.phone}` : ""}` : "C'est cette personne"}</button>)}
            <button type="button" className="min-h-11 font-semibold underline underline-offset-2" onClick={() => { setTwins([]); setIsNew(true); submit(false, null, true); }}>Non, nouvelle fiche</button>
          </div></Alert>}
        {error && <Alert kind={error.force ? "warning" : "error"}>{error.text}{error.force && <button type="button" className="ml-1 min-h-11 font-semibold underline" onClick={() => submit(true)}>Placer quand même</button>}</Alert>}
        <Button form="agenda-new" type="submit" className="w-full" size="lg" loading={busy}>{tab === "rdv" ? "Ajouter le rendez-vous" : "Bloquer"}</Button>
      </div>}>
      <form id="agenda-new" className="space-y-5" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {!prefill.client && <Tabs label="Type d'ajout" value={tab} onChange={(v) => { setTab(v); setError(null); }} items={[{ value: "rdv" as const, label: "Rendez-vous" }, { value: "bloc" as const, label: "Bloquer du temps" }]} />}
        {tab === "rdv" ? (
          <>
            {draft && !client && <p className="text-sm text-ink-muted">Votre saisie a été reprise.</p>}
            {client ? (
              <div className="flex items-center gap-3 rounded-control bg-paper p-3">
                <UserRound aria-hidden className="h-5 w-5 text-ink-muted" />
                <div className="min-w-0 flex-1 text-sm"><p className="font-medium">{client.name}</p><p className="truncate text-ink-muted">{client.phone ?? client.email ?? "Sans coordonnées"}</p></div>
                <button type="button" aria-label="Changer de client" className="p-2 text-ink-muted" onClick={() => setClient(null)}><X className="h-4 w-4" /></button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="relative">
                  <Field label="Client"><Input required autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} placeholder="Prénom et nom" maxLength={160} /></Field>
                  {found.length > 0 && (
                    <ul className="absolute inset-x-0 top-full z-10 mt-1 divide-y divide-line overflow-hidden rounded-control border border-line bg-surface shadow-float">
                      {found.map((c) => <li key={c.key}><button type="button" className="flex w-full items-baseline justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-sunken"
                        onClick={() => { setClient({ key: c.key, name: clientName(c), phone: c.phone, email: c.email }); setFound([]); }}>
                        <span className="min-w-0"><span className="font-medium">{clientName(c)}</span> <span className="text-ink-muted">{c.phone ?? c.email}</span></span>
                        <span className="shrink-0 text-xs text-ink-muted">{c.no_shows > 0 ? `${c.no_shows} absence${c.no_shows > 1 ? "s" : ""}` : c.visits > 0 ? `${c.visits} visite${c.visits > 1 ? "s" : ""}` : ""}</span></button></li>)}
                    </ul>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Téléphone" optional><Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} /></Field>
                  <Field label="E-mail" optional><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} /></Field>
                </div>
              </div>
            )}
            <Field label="Prestation" hint={service ? serviceLine(service) : undefined}>
              <Select required value={serviceId} onChange={(e) => { setServiceId(e.target.value); setDuration(null); setPlus([]); }}>{services.filter((s) => s.is_active || s.id === serviceId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
            </Field>
            <ExtraPicker title="Suppléments" offered={offered} value={plus} onChange={(v) => { setPlus(v); setDuration(null); }} />
            {service?.promo && <Checkbox checked={promo} onChange={(e) => setPromo(e.target.checked)} label={`Appliquer « ${service.promo.name} » (${service.promo.label})`} description={service.promo.price_cents != null ? promoText(service.promo) : undefined} />}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Durée"><Select value={duration ?? service?.duration_min ?? 60} onChange={(e) => setDuration(Number(e.target.value))}>{durations.map((m) => <option key={m} value={m}>{spanLabel(m)}</option>)}</Select></Field>
              {people.length > 1 && <Field label="Avec"><Select value={resourceId} onChange={(e) => setResourceId(e.target.value)}>{people.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select></Field>}
            </div>
            {people.length > 1 && <details open={crew.length > 0 || undefined}><summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium underline underline-offset-2">Venir à plusieurs</summary><div className="pt-2"><CrewPicker title="Viennent aussi" people={people.filter((r) => r.id !== resourceId)} value={crew} onChange={setCrew} /></div></details>}
            <When day={day} time={time} serviceId={serviceId} resourceId={resourceId} auto={auto} onDay={setDay} onTime={(t, picked) => { setTime(t); if (picked) setAuto(false); }} />
            {service?.meeting_type === "on_site" && <Field label="Adresse du rendez-vous" optional><Input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} /></Field>}
            <Field label="Note" optional><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="Visible seulement par votre équipe" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Répéter"><Select value={repeat} onChange={(e) => setRepeat(Number(e.target.value))}><option value={0}>Jamais</option><option value={1}>Chaque semaine</option>{[2, 3, 4, 5, 6, 8].map((n) => <option key={n} value={n}>Toutes les {n} semaines</option>)}</Select></Field>
              {repeat > 0 && <Field label="Combien de fois"><Input type="number" min={2} max={26} value={count} onChange={(e) => setCount(Math.min(26, Math.max(1, Number(e.target.value))))} /></Field>}
            </div>
            <Checkbox checked={notify} onChange={(e) => setNotify(e.target.checked)} label="Prévenir le client"
              description={reachable ? "Confirmation par e-mail maintenant, puis rappel la veille." : "Sans e-mail, seul le rappel SMS partira, si vous l'avez activé. Vous pourrez envoyer un SMS depuis votre téléphone."} />
          </>
        ) : (
          <>
            <Field label="Raison" optional><Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Pause, fournisseur, congés…" /></Field>
            {people.length > 1 && <Field label="Pour"><Select value={blockWho} onChange={(e) => setBlockWho(e.target.value)}><option value="">Toute l&apos;équipe</option>{people.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select></Field>}
            <Checkbox checked={allDay} onChange={(e) => setAllDay(e.target.checked)} label="Journées entières" />
            <div className="grid grid-cols-2 gap-3">
              <Field label={allDay ? "Du" : "Jour"} className={allDay ? "" : "col-span-2"}><Input type="date" required value={day} onChange={(e) => { if (!e.target.value) return; setDay(e.target.value); if (until < e.target.value) setUntil(e.target.value); }} /></Field>
              {allDay ? <Field label="Au (inclus)"><Input type="date" required min={day} value={until} onChange={(e) => e.target.value && setUntil(e.target.value)} /></Field> : <>
                <Field label="De"><Input type="time" required value={time} onChange={(e) => setTime(e.target.value)} /></Field>
                <Field label="À"><Input type="time" required value={end} onChange={(e) => setEnd(e.target.value)} /></Field></>}
            </div>
            <p className="text-sm text-ink-muted">Aucun client ne pourra réserver sur cette période. Les rendez-vous déjà pris restent en place.</p>
          </>
        )}
      </form>
    </Sheet>
  );
}
