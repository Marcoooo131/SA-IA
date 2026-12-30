"use client";
// Fiche d'un client : qui il est, comment le joindre, et tout ce qui s'est passé avec lui.
import { LANGUE } from "@/langues/langue";
import { LiquidHeart } from "@/components/motion/gestes";
import { CalendarCheck, CalendarPlus, ChevronRight, Gift, Mail, MapPin, MessageSquare, MessageSquareText, NotebookPen, Pencil, Phone, PhoneMissed, Smartphone, Sparkles, Star, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { ShellContext, useMe } from "@/components/AppShell";
import { Sheet } from "@/components/agenda/Sheet";
import { Pills } from "@/components/motion";
import { Alert, Badge, Button, ConfirmDialog, Field, Input, Spinner, Switch, Textarea, cx, useToast } from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";
import { useVeanio } from "@/lib/veanio";
import { type ClientDetail, type ClientEvent, type Identity, fullName, showDay, showPhone } from "@/lib/clients";
import { euros } from "@/lib/format";
import { DEMO, caseFilePath } from "@/lib/routes";
import { MessageText } from "@/components/messages/Planned";
import { DuplicatePair } from "./Duplicates";
import { CareNote } from "@/components/CareNote";
import { ClientPacks } from "./Carnets";
import { ClientFiles } from "./Files";

const ICON: Record<ClientEvent["kind"], LucideIcon> = { booking: CalendarCheck, call: PhoneMissed, sms: Smartphone, email: Mail, message: MessageSquareText, loyalty: Gift, review: Star, note: NotebookPen };
const LOOK = { good: "bg-success-soft text-success", bad: "bg-danger-soft text-danger", warn: "bg-warning-soft text-warning", neutral: "bg-sunken text-ink-muted" };
const GROUPS = { tout: null, rdv: ["booking"], echanges: ["call", "sms", "email", "message"], notes: ["note", "review", "loyalty"] } as const;
type Group = keyof typeof GROUPS;
const action = "press flex min-h-16 flex-col items-center justify-center gap-1 rounded-control border border-line text-xs font-medium text-ink hover:border-ink/40";

export function ClientSheet({ id, onClose, onChanged, onOpen }: { id: string; onClose: () => void; onChanged: () => void; onOpen: (key: string) => void }) {
  const me = useMe(), toast = useToast(), { openAssistant } = useContext(ShellContext);
  const [c, setC] = useState<ClientDetail | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [group, setGroup] = useState<Group>("tout");
  const [erasing, setErasing] = useState(false), [read, setRead] = useState<ClientEvent | null>(null);
  const [busy, setBusy] = useState("");
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => { if (error) alert.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [error]);   // l'erreur s'écrit en haut : on y ramène l'écran
  const load = useCallback(() => api<ClientDetail>(`/clients/detail?key=${encodeURIComponent(id)}`).then((d) => { setC(d); setError(""); }).catch((e) => setError(errorMessage(e))), [id]);
  useEffect(() => { setC(null); setNote(null); setEditing(false); setGroup("tout"); load(); }, [load]);
  useVeanio(load);

  /** Enregistre, recharge la fiche et la liste. Rend faux en cas d'erreur (affichée en haut de la fiche). */
  const run = async (name: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(name); setError("");
    try { await fn(); await load(); onChanged(); if (done) toast(done); return true; } catch (e) { setError(errorMessage(e)); return false; } finally { setBusy(""); }
  };
  const full = !!c?.events;   // fiche complète : la base a reçu la mise à jour
  const patch = (body: object, done?: string, name = "patch") => run(name, () => api(`/clients/${id}`, { method: "PATCH", body }), done);
  const started = useRef("");   // la note telle qu'elle était quand la personne a commencé à écrire
  const saveNote = async () => {
    setBusy("note"); setError("");
    try {
      if (full) await api(`/clients/${id}`, { method: "PATCH", body: { note: note ?? "", note_was: started.current } });
      else await api("/clients/note", { method: "PUT", body: { key: id, note: note ?? "", favorite: c!.favorite } });
      setNote(null); toast("Note enregistrée"); await load(); onChanged();
    } catch (e) {
      const now = e instanceof ApiError && e.code === "note_changed" ? String(e.extra.current ?? "") : null;
      if (now !== null) { started.current = now; setNote(`${now}\n${note ?? ""}`.trim()); }   // rien ne se perd : les deux textes sont réunis
      setError(errorMessage(e));
      setBusy(""); return false;
    }
    setBusy(""); return true;
  };
  const close = async () => { if (c && note !== null && note !== c.note && !(await saveNote())) return; onClose(); };   // une note écrite n'est jamais perdue en fermant
  const star = () => (full ? patch({ favorite: !c!.favorite }) : run("patch", () => api("/clients/note", { method: "PUT", body: { key: id, note: c!.note, favorite: !c!.favorite } })));

  const events: ClientEvent[] = c?.events ?? (c?.bookings ?? []).map((b) => ({ kind: "booking", at: b.starts_at, title: b.status === "cancelled" ? "Rendez-vous annulé" : b.status === "no_show" ? "Absence au rendez-vous" : "Rendez-vous",
    text: b.service, href: b.case_file_id ? caseFilePath(b.case_file_id) : null, state: b.status === "cancelled" || b.status === "no_show" ? "bad" : "neutral" }));
  const now = Date.now(), only = GROUPS[group] as readonly string[] | null, kept = events.filter((e) => !only || only.includes(e.kind));
  const parts: [string, ClientEvent[]][] = [["À venir", kept.filter((e) => Date.parse(e.at) > now).reverse()], ["Déjà passé", kept.filter((e) => Date.parse(e.at) <= now)]];
  const tel = c?.phone?.replace(/[^\d+]/g, "");

  return (
    <Sheet title={c ? fullName(c) : "Fiche client"} onClose={close}
      subtitle={c && <span>{[c.visits ? `${c.visits} visite${c.visits > 1 ? "s" : ""}` : "Pas encore venu", c.last_visit && `dernière le ${showDay(c.last_visit)}`].filter(Boolean).join(", ")}</span>}>
      <div className="space-y-6">
        {error && <div ref={alert}><Alert>{error}</Alert></div>}
        {!c ? !error && <Spinner label="Ouverture de la fiche…" /> : (
          <>
            <div className="grid grid-cols-4 gap-2">
              <a className={cx(action, !tel && "pointer-events-none opacity-40")} aria-disabled={!tel} href={tel ? `tel:${tel}` : undefined}><Phone aria-hidden className="h-5 w-5" />Appeler</a>
              <a className={cx(action, !tel && "pointer-events-none opacity-40")} aria-disabled={!tel} href={tel ? `sms:${tel}` : undefined}><MessageSquare aria-hidden className="h-5 w-5" />SMS</a>
              <a className={cx(action, !c.email && "pointer-events-none opacity-40")} aria-disabled={!c.email} href={c.email ? `mailto:${c.email}` : undefined}><Mail aria-hidden className="h-5 w-5" />E-mail</a>
              <Link className={action} href={`/app/agenda?nouveau=1&client=${encodeURIComponent(id)}`}><CalendarPlus aria-hidden className="h-5 w-5" />RDV</Link>
            </div>

            {full && !DEMO && LANGUE === "fr" && <button type="button" onClick={() => openAssistant({ id, name: fullName(c) })} className="press-soft flex min-h-12 w-full items-center gap-3 rounded-control bg-signal-soft px-4 text-left text-sm font-medium"><Sparkles aria-hidden className="h-5 w-5 shrink-0 text-signal-strong" /><span className="flex-1">Demander à l&apos;assistant</span><ChevronRight aria-hidden className="h-4 w-4 text-ink-muted" /></button>}

            {c.duplicates?.map((p) => <DuplicatePair key={p.clients.map((x) => x.id).join()} pair={p} current={id} onDone={(key) => { onChanged(); if (key && key !== id) onOpen(key); else load(); }} />)}

            {editing ? <EditForm c={c} busy={busy === "edit"} onCancel={() => setEditing(false)} onSave={async (b) => { if (await patch(b, "Fiche corrigée", "edit")) setEditing(false); }} /> : (
              <section aria-label="Coordonnées" className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <dl className="min-w-0 space-y-1 text-sm">
                    <div><dt className="sr-only">Téléphone</dt><dd className={c.phone ? "tabular font-medium" : "text-ink-muted"}>{showPhone(c.phone) || "Pas de téléphone"}</dd></div>
                    <div><dt className="sr-only">E-mail</dt><dd className={cx("break-all", !c.email && "text-ink-muted")}>{c.email ?? "Pas d'adresse e-mail"}</dd></div>
                    {c.address && <div><dt className="sr-only">Adresse</dt><dd><a className="inline-flex min-h-9 items-center gap-1.5 underline underline-offset-2" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(c.address)}`}><MapPin aria-hidden className="h-4 w-4 shrink-0" />{c.address}</a></dd></div>}
                  </dl>
                  {full && <Button size="sm" variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(true)}>Corriger</Button>}
                </div>
                {!!c.tags?.length && <p className="flex flex-wrap gap-1.5">{c.tags.map((t) => <Badge key={t}>{t}</Badge>)}</p>}
                <button type="button" aria-pressed={c.favorite} disabled={busy === "patch"} onClick={star} className="press-soft -mx-2 flex min-h-11 items-center gap-2.5 rounded-control px-2 text-sm font-medium text-ink hover:bg-sunken"><LiquidHeart on={c.favorite} />Favori, en tête de liste</button>
              </section>
            )}

            <CareNote texts={[c.note]} />
            {full && (
              <dl className="grid grid-cols-3 divide-x divide-line rounded-card bg-paper py-3 text-center">
                <div><dd className="tabular text-lg font-semibold">{c.spent_cents ? euros(c.spent_cents) : c.visits ? "—" : "0 €"}</dd><dt className="text-xs text-ink-muted">en prestations</dt></div>
                <div><dd className="tabular text-lg font-semibold">{c.cancelled ?? 0}</dd><dt className="text-xs text-ink-muted">annulation{(c.cancelled ?? 0) > 1 && "s"}</dt></div>
                <div><dd className="tabular text-lg font-semibold">{c.no_shows}</dd><dt className="text-xs text-ink-muted">absence{c.no_shows > 1 && "s"}</dt></div>
              </dl>
            )}
            {c.loyalty?.map((l) => <p key={l.number} className="flex items-center gap-2 text-sm"><Gift aria-hidden className="h-4 w-4 text-signal-strong" />Carte de fidélité : {l.balance_cents ? `${euros(l.balance_cents)} en cagnotte` : `${l.stamps} tampon${l.stamps > 1 ? "s" : ""}`}</p>)}

            {c.packs && <ClientPacks id={id} name={c.first_name} packs={c.packs} dues={c.dues ?? []} busy={busy} run={run} />}

            {c.told && (
              <section className="space-y-2">
                <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">Sa dernière demande</h3><Link href={caseFilePath(c.told.case_file_id)} className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-2">{showDay(c.told.at)}</Link></div>
                <dl className="space-y-1.5 text-sm">{c.told.answers.map((a, i) => <div key={i}><dt className="text-xs text-ink-muted">{a.question}</dt><dd>{a.display}</dd></div>)}</dl>
              </section>)}

            <section className="space-y-2">
              <label htmlFor="client-note" className="block text-sm font-semibold">Note privée</label>
              <Textarea id="client-note" rows={3} maxLength={4000} value={note ?? c.note} onChange={(e) => { if (note === null) started.current = c.note; setNote(e.target.value); }} placeholder="Préférences, habitudes, code de l'immeuble… Jamais visible par le client." />
              {note !== null && note !== c.note && <div className="flex gap-2"><Button size="sm" loading={busy === "note"} onClick={saveNote}>Enregistrer la note</Button><Button size="sm" variant="ghost" onClick={() => setNote(null)}>Annuler</Button></div>}
            </section>

            {full && !DEMO && c.files && <ClientFiles id={id} files={c.files} onChanged={load} />}

            <section className="space-y-3">
              <h3 className="text-sm font-semibold">Historique</h3>
              {full && events.length > 3 && <Pills label="Filtrer l'historique" value={group} onChange={setGroup} items={[["tout", "Tout"], ["rdv", "Rendez-vous"], ["echanges", "Échanges"], ["notes", "Notes et avis"]] as const} />}
              {kept.length === 0 && <p className="text-sm text-ink-muted">{events.length ? "Rien dans cette catégorie." : "Rien pour l'instant : le premier rendez-vous apparaîtra ici."}</p>}
              {parts.filter(([, l]) => l.length).map(([title, list]) => (
                <div key={title}>
                  <h4 className="mb-1 text-xs font-medium text-ink-muted">{title}</h4>
                  <ol className="space-y-0.5">{list.map((e, i) => <EventRow key={`${e.kind}${e.at}${i}`} e={e} onRead={() => setRead(e)} />)}</ol>
                </div>))}
            </section>

            {full && (
              <section className="space-y-5 border-t border-line pt-5">
                <Switch label="Ni rappel, ni demande d'avis" description="La confirmation de ses rendez-vous part toujours." checked={!!c.quiet} disabled={busy === "quiet"}
                  onChange={(v) => run("quiet", () => api(`/clients/${id}/quiet`, { method: "PUT", body: { quiet: v } }), v ? "Ces messages ne partiront plus vers ce client" : "Remis pour ses prochains rendez-vous")} />
                <Switch label="Ne plus lui envoyer de SMS" description="Rappels, appels manqués et relances. Les e-mails continuent." checked={!!c.sms_stop} disabled={busy === "sms"}
                  onChange={(v) => patch({ sms_stop: v }, v ? "Plus aucun SMS pour ce client" : "SMS réactivés", "sms")} />
                {(me.role === "owner" || me.role === "admin") && c.refused !== undefined && <Switch label="Ne plus accepter ses réservations en ligne" description="Reconnu à son e-mail ou à son numéro. Il n'est pas prévenu, et vous pouvez toujours lui donner un rendez-vous." checked={!!c.refused} disabled={busy === "refuse"}
                  onChange={(v) => run("refuse", () => api(`/clients/${id}/refuse`, { method: "PUT", body: { refused: v } }), v ? "Ce client ne peut plus réserver en ligne" : "Ce client peut de nouveau réserver en ligne")} />}
                {(c.identities?.length ?? 0) > 1 && <Identities list={c.identities!} busy={busy} onSplit={(i) => run(i.contact_ids[0], async () => { const r = await api<{ key: string }>(`/clients/${id}/split`, { method: "POST", body: { contact_ids: i.contact_ids } }); onOpen(r.key); }, "Fiche séparée")} />}
                {!!c.merges?.length && (
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold">Fiches réunies ici</h3>
                    <ul className="space-y-2">{c.merges.map((m) => (
                      <li key={m.id} className="flex items-center justify-between gap-3 text-sm"><span className="min-w-0"><span className="block truncate">{fullName(m)}{m.reach && `, ${showPhone(m.reach)}`}</span><span className="block text-xs text-ink-muted">{m.automatic ? "Réunie automatiquement" : `Réunie le ${showDay(m.merged_at)}`}</span></span>
                        <Button size="sm" variant="secondary" loading={busy === m.id} onClick={() => run(m.id, () => api(`/clients/merges/${m.id}/undo`, { method: "POST" }), "Les deux fiches sont de nouveau séparées")}>Annuler la fusion</Button></li>))}</ul>
                  </div>)}
                {(me.role === "owner" || me.role === "admin") && !DEMO && <Button variant="ghost" size="sm" className="!text-danger" onClick={() => setErasing(true)}>Effacer ce client et ses données</Button>}
              </section>
            )}
            <MessageText id={read?.message ?? null} title={read?.title} onClose={() => setRead(null)} />
            <ConfirmDialog open={erasing} title={`Effacer ${fullName(c)} ?`} confirmLabel="Effacer définitivement" busy={busy === "erase"} onCancel={() => setErasing(false)}
              onConfirm={async () => { setBusy("erase"); try { await api(`/clients/${id}`, { method: "DELETE" }); toast("Client effacé"); onChanged(); onClose(); } catch (e) { setErasing(false); setError(errorMessage(e)); } setBusy(""); }}>
              {c.next_visit && <strong className="mb-2 block text-ink">Attention : un rendez-vous est prévu le {new Date(c.next_visit).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}. Il disparaîtra de l&apos;agenda, sans message.</strong>}
              Ses rendez-vous, messages, photos, appels et sa carte de fidélité seront supprimés. C&apos;est irréversible. À faire si la personne demande l&apos;effacement de ses données.
            </ConfirmDialog>
          </>
        )}
      </div>
    </Sheet>
  );
}

function EventRow({ e, onRead }: { e: ClientEvent; onRead: () => void }) {
  const Icon = ICON[e.kind], d = new Date(e.at), href = e.href?.startsWith("/app/dossiers/") ? caseFilePath(e.href.split("/").pop()!) : e.href;
  const inner = (
    <>
      <span className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-full", LOOK[e.state])}><Icon aria-hidden className="h-4 w-4" strokeWidth={1.9} /></span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3"><span className="font-medium text-ink">{e.title}</span>
          <time dateTime={e.at} className="tabular shrink-0 text-xs text-ink-muted">{d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", ...(d.getFullYear() !== new Date().getFullYear() && { year: "2-digit" }) })}{e.kind === "booking" && ` à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`}</time></span>
        {e.text && <span className="line-clamp-3 whitespace-pre-line break-words text-ink-muted">{e.text}</span>}
      </span>
    </>);
  const cls = "-mx-2 flex items-start gap-3 rounded-control px-2 py-2 text-sm";
  if (e.message) return <li><button type="button" onClick={onRead} className={cx(cls, "w-[calc(100%+1rem)] text-left hover:bg-sunken")}>{inner}</button></li>;
  return <li>{href ? <Link href={href} className={cx(cls, "hover:bg-sunken")}>{inner}</Link> : <div className={cls}>{inner}</div>}</li>;
}

function EditForm({ c, busy, onCancel, onSave }: { c: ClientDetail; busy: boolean; onCancel: () => void; onSave: (b: object) => void }) {
  const [f, setF] = useState({ first_name: c.first_name, last_name: c.last_name ?? "", phone: showPhone(c.phone), email: c.email ?? "", address: c.address ?? "" });
  const [tags, setTags] = useState<string[]>(c.tags ?? []);
  const [tag, setTag] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const add = () => { const t = tag.trim(); if (t && tags.length < 20 && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) setTags([...tags, t]); setTag(""); };
  return (
    <form className="space-y-3 rounded-card bg-paper p-4" onSubmit={(e) => { e.preventDefault(); onSave({ ...f, tags: tag.trim() ? [...tags, tag.trim()] : tags }); }}>
      <div className="grid grid-cols-2 gap-3"><Field label="Prénom"><Input required maxLength={80} value={f.first_name} onChange={set("first_name")} autoComplete="off" /></Field><Field label="Nom"><Input maxLength={80} value={f.last_name} onChange={set("last_name")} autoComplete="off" /></Field></div>
      <Field label="Téléphone"><Input type="tel" inputMode="tel" maxLength={30} value={f.phone} onChange={set("phone")} autoComplete="off" /></Field>
      <Field label="E-mail"><Input type="email" inputMode="email" maxLength={200} value={f.email} onChange={set("email")} autoComplete="off" /></Field>
      <Field label="Adresse" optional hint="Reprise à chaque rendez-vous chez ce client."><Input maxLength={300} value={f.address} onChange={set("address")} autoComplete="off" /></Field>
      <div className="space-y-1.5">
        <label htmlFor="client-tag" className="text-sm font-medium">Étiquettes</label>
        {tags.length > 0 && <p className="flex flex-wrap gap-1.5">{tags.map((t) => <button key={t} type="button" onClick={() => setTags(tags.filter((x) => x !== t))} aria-label={`Retirer l'étiquette ${t}`} className="press inline-flex min-h-8 items-center gap-1 rounded-full bg-sunken px-3 text-xs font-medium">{t}<X aria-hidden className="h-3.5 w-3.5" /></button>)}</p>}
        <div className="flex gap-2"><Input id="client-tag" maxLength={30} value={tag} onChange={(e) => setTag(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} placeholder="VIP, allergie, facturation…" /><Button variant="secondary" disabled={!tag.trim()} onClick={add}>Ajouter</Button></div>
      </div>
      <p className="text-xs text-ink-muted">Les rappels déjà prévus partiront vers les nouvelles coordonnées.</p>
      <div className="flex gap-2"><Button type="submit" loading={busy}>Enregistrer</Button><Button variant="ghost" onClick={onCancel}>Annuler</Button></div>
    </form>
  );
}

function Identities({ list, busy, onSplit }: { list: Identity[]; busy: string; onSplit: (i: Identity) => void }) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">Coordonnées utilisées</h3>
      <p className="text-xs text-ink-muted">Telles que saisies à chaque demande. Si l&apos;une appartient à quelqu&apos;un d&apos;autre, séparez-la.</p>
      <ul className="space-y-2">{list.map((i) => (
        <li key={i.contact_ids[0]} className="flex items-center justify-between gap-3 text-sm"><span className="min-w-0"><span className="block truncate">{fullName(i)}</span><span className="block truncate text-xs text-ink-muted">{[showPhone(i.phone), i.email].filter(Boolean).join(", ") || "Sans coordonnée"}</span></span>
          <Button size="sm" variant="ghost" loading={busy === i.contact_ids[0]} onClick={() => onSplit(i)}>Séparer</Button></li>))}</ul>
    </div>
  );
}
