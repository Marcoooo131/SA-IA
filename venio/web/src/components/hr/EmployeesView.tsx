"use client";
// Employés : l'équipe, le planning des absences, les heures du mois et les réglages.
import { CalendarPlus, Check, ChevronRight, Clock, Download, UserPlus, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMe } from "@/components/AppShell";
import { TeamSettings } from "@/components/TeamSettings";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Select, Skeleton, Tabs, Td, Th, Table, cx, useToast } from "@/components/ui";
import { dayOf, shortDay, spanLabel } from "@/lib/agenda";
import { ApiError, api, errorMessage } from "@/lib/api";
import { useVeanio } from "@/lib/veanio";
import { type Absence, type AbsenceType, type Member, type Overview, type RecapRow, TYPES, counterLabel, daysLabel, monthDays, periodLabel } from "@/lib/hr";
import { DEMO } from "@/lib/routes";
import { Access } from "@/components/org/Access";
import { Activity } from "@/components/org/Activity";
import { MemberView } from "./MemberView";
import { Face, MonthNav } from "./parts";
import { AbsenceDetail, AbsenceRow, AbsenceSheet, EntryRow, HoursSheet } from "./Sheets";
import { StaffChoiceCard } from "./StaffChoiceCard";

type Tab = "equipe" | "planning" | "heures" | "activite" | "acces" | "reglages";
type Panel = { kind: "add" } | { kind: "absence"; who?: string; day?: string } | { kind: "hours" } | { kind: "detail"; a: Absence } | null;

export function EmployeesView() {
  const me = useMe();
  const toast = useToast();
  const [today] = useState(() => dayOf(new Date(), me.tenant.timezone));
  const [month, setMonth] = useState(today.slice(0, 7));
  const [d, setD] = useState<Overview | null>(null);
  const [error, setError] = useState<{ code: string; text: string } | null>(null);
  const [tab, setTab] = useState<Tab>("equipe");
  const [panel, setPanel] = useState<Panel>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const load = useCallback(() => api<Overview>(`/hr/overview?month=${month}`).then((x) => { setD(x); setError(null); setVersion((v) => v + 1); })
    .catch((e) => setError({ code: e instanceof ApiError ? e.code : "", text: errorMessage(e) })), [month]);
  useEffect(() => { load(); }, [load]);
  useVeanio(load);
  useEffect(() => { const q = new URLSearchParams(window.location.search); if (q.get("fiche")) setOpen(q.get("fiche")); const t = q.get("onglet"); if (t === "planning" || t === "heures" || t === "activite" || t === "acces" || t === "reglages") setTab(t); }, []);
  const show = (id: string | null) => { setOpen(id); window.history.replaceState(null, "", `${window.location.pathname}${id ? `?fiche=${id}` : ""}`); window.scrollTo({ top: 0 }); };

  if (error && !d) return error.code === "migration_needed"
    ? <div className="space-y-5"><h1 className="text-2xl font-semibold tracking-tight">Employés</h1><Alert kind="info">Les congés, les absences et les heures arrivent dans cette rubrique. En attendant, vous pouvez déjà gérer votre équipe.</Alert><TeamSettings /></div>
    : <Alert>{error.text}</Alert>;
  if (!d) return <div className="space-y-4"><Skeleton className="h-9 w-48" /><Skeleton className="h-64" /></div>;

  const current = open ? d.members.find((m) => m.id === open) : undefined;
  if (current) return <MemberView key={current.id} m={current} data={d} onBack={() => show(null)} onChanged={load} />;

  const active = d.members.filter((m) => m.is_active), gone = d.members.filter((m) => !m.is_active);
  const waiting = d.pending.absences.length + d.pending.entries.length;
  const decide = async (id: string, status: string) => {
    try { await api(`/hr/entries/${id}`, { method: "PATCH", body: { status } }); toast(status === "approved" ? "Heures validées." : "Heures refusées."); load(); } catch (e) { toast(errorMessage(e), "error"); }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold tracking-tight max-md:w-full">Employés</h1>
        <Button variant="secondary" icon={<CalendarPlus className="h-4 w-4" />} onClick={() => setPanel({ kind: "absence" })}>Absence</Button>
        <Button variant="secondary" icon={<Clock className="h-4 w-4" />} onClick={() => setPanel({ kind: "hours" })}>Heures</Button>
        <Button icon={<UserPlus className="h-4 w-4" />} onClick={() => setPanel({ kind: "add" })}>Employé</Button>
      </div>

      {waiting > 0 && (
        <Card>
          <CardHeader title={waiting > 1 ? `${waiting} demandes à valider` : "1 demande à valider"} />
          <ul className="divide-y divide-line">
            {d.pending.absences.map((a) => <AbsenceRow key={a.id} a={a} showName bare onOpen={() => setPanel({ kind: "detail", a })} action={<ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-ink-subtle" />} />)}
            {d.pending.entries.map((w) => (
              <li key={w.id} className="flex items-center gap-1"><ul className="min-w-0 flex-1"><EntryRow w={w} showName bare /></ul>
                <button type="button" aria-label={`Valider les heures de ${w.name}`} onClick={() => decide(w.id, "approved")} className="rounded-control p-2 text-success hover:bg-success-soft"><Check className="h-5 w-5" /></button>
                <button type="button" aria-label={`Refuser les heures de ${w.name}`} onClick={() => decide(w.id, "refused")} className="rounded-control p-2 text-danger hover:bg-danger-soft"><X className="h-5 w-5" /></button></li>
            ))}
          </ul>
        </Card>
      )}

      <Tabs<Tab> label="Employés" value={tab} onChange={setTab} items={[{ value: "equipe", label: "Équipe", count: active.length }, { value: "planning", label: "Planning" }, { value: "heures", label: "Heures du mois" }, ...(DEMO ? [] : [{ value: "activite" as const, label: "Activité" }, { value: "acces" as const, label: "Accès" }]), { value: "reglages", label: "Réglages" }]} />

      {tab === "equipe" && (
        <div className="space-y-5">
          <PeopleList people={active} total={d.services.length} onOpen={show} />
          {active.length === 1 && <p className="text-sm text-ink-muted">Ajoutez vos employés : chacun a ses prestations, ses horaires et sa colonne dans l&apos;agenda.</p>}
          {gone.length > 0 && <details><summary className="cursor-pointer text-sm font-medium text-ink-muted">{gone.length} {gone.length > 1 ? "personnes inactives" : "personne inactive"}</summary><div className="mt-3"><PeopleList people={gone} total={d.services.length} onOpen={show} /></div></details>}
        </div>
      )}
      {tab === "planning" && <Planning d={d} people={active} month={month} today={today} onMonth={setMonth} onAdd={(who, day) => setPanel({ kind: "absence", who, day })} onOpen={(a) => setPanel({ kind: "detail", a })} />}
      {tab === "heures" && <Recap d={d} month={month} version={version} onMonth={setMonth} onChanged={load} />}
      {tab === "activite" && <Activity />}
      {tab === "acces" && <Access />}
      {tab === "reglages" && (
        <div className="space-y-5">
          <StaffChoiceCard value={d.settings.staff_choice} onChange={(v) => setD({ ...d, settings: { ...d.settings, staff_choice: v } })}>
            <p className="mt-4 text-sm text-ink-muted">{active.length < 2 ? "Il faut au moins deux personnes sur une prestation pour que le choix s'affiche." : <>Proposés aux clients : {active.filter((m) => m.profile.public_visible).map((m) => m.profile.public_name || m.name.split(" ")[0]).join(", ") || "personne"}. Pour masquer quelqu&apos;un, ouvrez sa fiche.</>}</p>
          </StaffChoiceCard>
          <Card className="max-w-xl">
            <CardHeader title="Période des congés payés" description="Le compteur de congés repart au début de chaque période. En cas de doute, demandez à votre comptable." />
            <Select aria-label="Période des congés payés" value={d.settings.leave_period_month} onChange={async (e) => { try { await api("/hr/settings", { method: "PUT", body: { leave_period_month: Number(e.target.value) } }); toast("Période enregistrée."); load(); } catch (x) { toast(errorMessage(x), "error"); } }}>
              <option value={6}>Du 1er juin au 31 mai (cas général)</option><option value={4}>Du 1er avril au 31 mars (bâtiment, caisse de congés)</option><option value={1}>Du 1er janvier au 31 décembre (accord d&apos;entreprise)</option>
            </Select>
          </Card>
          <p className="max-w-2xl text-sm text-ink-muted">Veanio vous aide à suivre les congés et les heures. Il ne calcule ni la paie, ni les majorations d&apos;heures supplémentaires : votre comptable s&apos;en charge à partir du récapitulatif du mois. Pensez à informer vos employés que vous suivez ces informations ici.</p>
        </div>
      )}

      {panel?.kind === "add" && <AddSheet onClose={() => setPanel(null)} onDone={async (id) => { setPanel(null); await load(); show(id); }} />}
      {panel?.kind === "absence" && <AbsenceSheet people={active} who={panel.who} day={panel.day} onClose={() => setPanel(null)} onDone={load} />}
      {panel?.kind === "hours" && <HoursSheet people={active} onClose={() => setPanel(null)} onDone={load} />}
      {panel?.kind === "detail" && <AbsenceDetail a={panel.a} onClose={() => setPanel(null)} onDone={load} />}
    </div>
  );
}

function PeopleList({ people, total, onOpen }: { people: Member[]; total: number; onOpen: (id: string) => void }) {
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card">
      {people.map((m) => (
        <li key={m.id}>
          <button type="button" onClick={() => onOpen(m.id)} className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 px-4 py-3.5 text-left hover:bg-sunken/50 md:grid-cols-[auto_1.6fr_1fr_1fr_1fr_auto] md:gap-x-5">
            <Face name={m.name} color={m.color} />
            <span className="min-w-0"><span className="block truncate font-medium">{m.name}</span><span className="block truncate text-sm text-ink-muted first-letter:uppercase">{[m.job_title, m.access === "responsable" ? "Responsable".toLowerCase() : null].filter(Boolean).join(", ") || "poste à renseigner"}</span></span>
            <span className="max-md:order-last max-md:col-start-2">{m.is_active ? <Badge dot tone={m.today.key === "present" ? "good" : m.today.key === "absent" ? "warning" : "neutral"}>{m.today.label}</Badge> : <Badge>Inactif</Badge>}</span>
            <span className="text-sm max-md:hidden"><span className="tabular block font-medium">{daysLabel(m.balance.leave_left)}</span><span className="text-ink-muted">de congés</span></span>
            <span className="text-sm max-md:hidden"><span className="tabular block font-medium">{m.service_ids.length} sur {total}</span><span className="text-ink-muted">prestation{total > 1 && "s"}</span></span>
            <ChevronRight aria-hidden className="h-4 w-4 text-ink-subtle max-md:row-start-1 max-md:col-start-3" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Une ligne par personne, une case par jour. Toucher une case vide ajoute une absence. */
function Planning({ d, people, month, today, onMonth, onAdd, onOpen }: { d: Overview; people: Member[]; month: string; today: string; onMonth: (m: string) => void; onAdd: (who: string, day: string) => void; onOpen: (a: Absence) => void }) {
  const days = useMemo(() => monthDays(month), [month]);
  const fresh = d.month === month;
  const used = [...new Set(d.absences.map((a) => a.type))];
  const cell = "h-11 w-9 min-w-9 border-b border-l border-line text-center align-middle p-0";
  return (
    <div className="space-y-4">
      <MonthNav month={month} onChange={onMonth} />
      <div key={month} className={cx("overflow-x-auto rounded-card bg-surface shadow-card", !fresh && "opacity-50")} role="region" aria-label="Planning du mois" tabIndex={0}
        ref={(el) => {   // le mois en cours s'ouvre sur aujourd'hui, un autre mois sur sa première absence
          if (!el || el.dataset.placed || !fresh) return;
          el.dataset.placed = "1";
          const first = today.startsWith(month) ? today : d.absences.map((a) => a.start_date).filter((x) => x.startsWith(month)).sort()[0];
          el.scrollLeft = first ? Math.max(0, (Number(first.slice(8)) - 3) * 36) : 0;
        }}>
        <table className="border-separate border-spacing-0 text-sm">
          <thead><tr>
            <th scope="col" className="sticky left-0 z-10 border-b border-line bg-surface px-3 text-left font-medium">Équipe</th>
            {days.map((x) => <th key={x} scope="col" className={cx("border-b border-l border-line px-0 py-1.5 text-center text-xs font-normal", x === today ? "bg-ink text-white" : d.holidays.includes(x) ? "bg-sunken text-ink-muted" : "text-ink-muted")} title={d.holidays.includes(x) ? "Jour férié" : undefined}>
              <span className="block">{shortDay(x).slice(0, 2)}</span><span className="tabular block text-sm font-semibold">{Number(x.slice(8))}</span></th>)}
          </tr></thead>
          <tbody>
            {people.map((m) => (
              <tr key={m.id}>
                <th scope="row" className="sticky left-0 z-10 border-b border-line bg-surface px-3 text-left font-normal"><span className="flex w-24 items-center gap-2 md:w-40"><Face name={m.name} color={m.color} size="sm" /><span className="truncate">{m.name.split(" ")[0]}</span></span></th>
                {days.map((x) => {
                  const a = fresh ? d.absences.find((y) => y.resource_id === m.id && y.start_date <= x && x <= y.end_date) : undefined;
                  const off = d.days_off[m.id]?.includes(x);
                  if (a && !off) {
                    const from = x === a.start_date && a.start_noon ? 50 : 0, to = x === a.end_date && a.end_noon ? 50 : 100;
                    return <td key={x} className={cell}><button type="button" onClick={() => onOpen(a)} aria-label={`${m.name}, ${a.label}, ${periodLabel(a)}${a.status === "pending" ? ", en attente" : ""}`} className="relative block h-full w-full text-xs font-semibold text-ink">
                      <span aria-hidden className={cx("absolute inset-y-1.5", a.status === "pending" && "hr-pending")} style={{ left: `${from}%`, right: `${100 - to}%`, ["--c" as string]: m.color, background: a.status === "pending" ? undefined : `color-mix(in srgb, ${m.color} 26%, white)` }} /><span className="relative">{TYPES[a.type].short}</span></button></td>;
                  }
                  return <td key={x} className={cx(cell, off && "bg-sunken")}><button type="button" onClick={() => onAdd(m.id, x)} aria-label={`Ajouter une absence à ${m.name} le ${Number(x.slice(8))}`} className="block h-full w-full hover:bg-ink/5" /></td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-ink-muted">{used.some((t) => t !== "rtt") && `${used.filter((t) => t !== "rtt").map((t) => `${TYPES[t].short} : ${TYPES[t].label.toLowerCase()}`).join(", ")}. `}Case grise : jour non travaillé. Hachures : en attente. Touchez une case pour ajouter une absence.</p>
      {fresh && (d.absences.length ? <Card><CardHeader title="Absences du mois" /><ul className="divide-y divide-line">{d.absences.map((a) => <AbsenceRow key={a.id} a={a} showName onOpen={() => onOpen(a)} />)}</ul></Card> : <p className="text-sm text-ink-muted">Aucune absence ce mois-ci.</p>)}
    </div>
  );
}

function Recap({ d, month, version, onMonth, onChanged }: { d: Overview; month: string; version: number; onMonth: (m: string) => void; onChanged: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<RecapRow[] | null>(null);
  useEffect(() => { let on = true; api<{ rows: RecapRow[] }>(`/hr/recap?month=${month}`).then((r) => { if (on) setRows(r.rows); }).catch((e) => toast(errorMessage(e), "error")); return () => { on = false; }; }, [month, version, toast]);
  const away = (r: RecapRow) => Object.entries(r.absences).map(([k, n]) => `${TYPES[k as AbsenceType].label} : ${daysLabel(n!)}`).join(", ");
  const h = (n: number) => (n ? spanLabel(n) : "0 h");
  return (
    <div className="space-y-4">
      <MonthNav month={month} onChange={onMonth}>
        {DEMO ? <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={() => toast("L'export se télécharge dans votre vrai espace.")}>Exporter pour le comptable</Button>
          : <a href={`/api/hr/export?month=${month}`} className="inline-flex h-10 items-center gap-2 rounded-control border border-line-strong bg-surface px-4 text-sm font-medium hover:bg-sunken/60"><Download aria-hidden className="h-4 w-4" />Exporter pour le comptable</a>}
      </MonthNav>
      {!rows ? <Skeleton className="h-40" /> : (
        <>
          <Table className="max-md:hidden">
            <thead><tr><Th>Employé</Th><Th>Prévu</Th><Th>Absences</Th><Th>Heures supp.</Th><Th>Récupérées</Th><Th>Total du mois</Th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.id}><Td className="font-medium">{r.name}</Td><Td>{h(r.planned_minutes)}</Td><Td>{away(r) || "Aucune"}</Td><Td>{h(r.overtime_minutes)}</Td><Td>{h(r.recovered_minutes)}</Td><Td className="font-semibold">{h(r.worked_minutes)}</Td></tr>)}</tbody>
          </Table>
          <ul className="space-y-3 md:hidden">{rows.map((r) => (
            <li key={r.id} className="rounded-card bg-surface shadow-card p-4 text-sm">
              <p className="flex items-baseline justify-between gap-3"><span className="font-medium">{r.name}</span><span className="tabular text-lg font-semibold">{h(r.worked_minutes)}</span></p>
              <p className="mt-1 text-ink-muted">{h(r.planned_minutes)} prévues{r.overtime_minutes > 0 && `, + ${h(r.overtime_minutes)} supplémentaires`}{r.recovered_minutes > 0 && `, − ${h(r.recovered_minutes)} récupérées`}</p>
              {away(r) && <p className="mt-1 text-ink-muted">{away(r)}</p>}
            </li>))}</ul>
          <p className="text-xs text-ink-muted">Prévu : d&apos;après les horaires actuels de chacun, hors jours fériés. Total : prévu, moins les absences et les récupérations, plus les heures supplémentaires validées.</p>
        </>
      )}
      <Card>
        <CardHeader title="Heures saisies ce mois-ci" />
        {d.month === month && d.entries.length ? <ul className="divide-y divide-line">{d.entries.map((w) => <EntryRow key={w.id} w={w} showName onDelete={async () => { if (!confirm("Supprimer ces heures ? Le compteur est recalculé.")) return; try { await api(`/hr/entries/${w.id}`, { method: "DELETE" }); onChanged(); } catch (e) { toast(errorMessage(e), "error"); } }} />)}</ul>
          : <p className="text-sm text-ink-muted">Rien de saisi. Ajoutez des heures avec le bouton « Heures » en haut, ou laissez vos employés les déclarer depuis leur accès.</p>}
      </Card>
      <p className="text-sm text-ink-muted">Compteurs à ce jour : {d.members.filter((m) => m.is_active).map((m) => `${m.name.split(" ")[0]} ${counterLabel(m.balance.overtime_minutes)}`).join(", ")}.</p>
    </div>
  );
}

function AddSheet({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: "", job_title: "", email: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const add = async () => {
    setBusy(true); setError("");
    try {
      const r = await api<{ id: string }>("/team", { method: "POST", body: { name: f.name.trim(), job_title: f.job_title.trim() || null, email: f.email.trim() || null } });
      toast(f.email ? `Employé ajouté, invitation envoyée à ${f.email.trim()}` : "Employé ajouté."); onDone(r.id);
    } catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  return (
    <Sheet guard title="Nouvel employé" onClose={onClose} footer={<Button className="w-full" loading={busy} disabled={!f.name.trim()} onClick={add}>Ajouter l&apos;employé</Button>}>
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label="Prénom et nom"><Input autoFocus maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Sarah Lemoine" /></Field>
        <Field label="Poste (facultatif)"><Input maxLength={60} value={f.job_title} onChange={(e) => setF({ ...f, job_title: e.target.value })} placeholder="Ex. assistante" /></Field>
        <Field label="E-mail pour son accès (facultatif)" hint="Il ou elle reçoit une invitation pour voir ses rendez-vous et demander ses congés."><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="sarah@exemple.fr" /></Field>
        <p className="text-sm text-ink-muted">Ses horaires reprennent ceux de la première personne de l&apos;équipe et toutes les prestations sont cochées. Sa fiche s&apos;ouvre ensuite pour ajuster.</p>
      </div>
    </Sheet>
  );
}
