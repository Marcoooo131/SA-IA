"use client";
// Fiche d'un employé : prestations, horaires, congés et heures, informations du contrat.
import { ArrowLeft, Mail, Plus, UserMinus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Alert, Badge, Button, Card, CardHeader, Checkbox, Field, Input, Select, Switch, Tabs, Textarea, useToast, type BadgeTone } from "@/components/ui";
import { PALETTE } from "@/lib/agenda";
import { api, errorMessage } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { differs, mayLeave, usePending } from "@/lib/retour";
import { type Absence, CONTRACTS, type Entry, type Member, type Overview, type Profile, dateLabel, daysLabel } from "@/lib/hr";
import { Balances, Face, type Rule, WeekEditor } from "./parts";
import { AbsenceDetail, AbsenceRow, AbsenceSheet, EntryRow, HoursSheet } from "./Sheets";
import { PageSkeleton } from "@/components/motion";

const ACCESS: Record<string, [string, BadgeTone]> = { responsable: ["Responsable", "accent"], actif: ["Accès actif", "good"], "invité": ["Invitation envoyée", "warning"] };
type Tab = "prestations" | "horaires" | "conges" | "fiche";

export function MemberView({ m, data, onBack, onChanged }: { m: Member; data: Overview; onBack: () => void; onChanged: () => void }) {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("prestations");
  const team = async (body: Record<string, unknown>, done?: string) => {
    try { await api(`/team/${m.id}`, { method: "PATCH", body }); if (done) toast(done); onChanged(); } catch (e) { toast(errorMessage(e), "error"); }
  };
  const profile = async (body: Record<string, unknown>, done?: string) => {
    try { await api(`/hr/members/${m.id}`, { method: "PUT", body }); if (done) toast(done); onChanged(); return true; } catch (e) { toast(errorMessage(e), "error"); return false; }
  };
  return (
    <div className="space-y-5">
      <button type="button" onClick={() => { if (mayLeave()) onBack(); }} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-ink-muted hover:text-ink"><ArrowLeft aria-hidden className="h-4 w-4" />Tous les employés</button>
      <div className="flex items-center gap-4">
        <Face name={m.name} color={m.color} size="lg" />
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{m.name}</h1>
          <p className="text-sm text-ink-muted first-letter:uppercase">{[m.job_title, m.is_active ? m.today.label.toLowerCase() : "inactif"].filter(Boolean).join(", ")}</p>
        </div>
      </div>
      <Tabs<Tab> label="Fiche de l'employé" value={tab} onChange={(t) => { if (mayLeave()) setTab(t); }} items={[{ value: "prestations", label: "Prestations et agenda" }, { value: "horaires", label: "Horaires" }, { value: "conges", label: "Congés et heures" }, { value: "fiche", label: "Fiche" }]} />
      {tab === "prestations" && <ServicesTab m={m} data={data} team={team} profile={profile} onChanged={onChanged} />}
      {tab === "horaires" && <HoursTab m={m} onChanged={onChanged} />}
      {tab === "conges" && <LeaveTab m={m} data={data} onChanged={onChanged} />}
      {tab === "fiche" && <RecordTab key={m.id} m={m} others={data.members.filter((x) => x.is_active && x.id !== m.id)} team={team} profile={profile} onChanged={onChanged} onBack={onBack} />}
    </div>
  );
}

type Patch = (body: Record<string, unknown>, done?: string) => Promise<unknown>;

function ServicesTab({ m, data, team, profile, onChanged }: { m: Member; data: Overview; team: Patch; profile: Patch; onChanged: () => void }) {
  const toast = useToast();
  const [ids, setIds] = useState(m.service_ids);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(m.profile.public_name);
  const all = data.services.every((s) => ids.includes(s.id));
  const set = (next: string[]) => { setIds(next); team({ service_ids: next }); };
  const access = m.access ? ACCESS[m.access] : null;
  const run = async (fn: () => Promise<unknown>, done: string) => { setBusy(true); try { await fn(); toast(done); setEmail(""); onChanged(); } catch (e) { toast(errorMessage(e), "error"); } setBusy(false); };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="Prestations réalisées" description="Seules les prestations cochées peuvent être réservées avec cette personne."
          action={data.services.length > 1 && <button type="button" className="shrink-0 text-sm underline underline-offset-2" onClick={() => set(all ? [] : data.services.map((s) => s.id))}>{all ? "Tout décocher" : "Tout cocher"}</button>} />
        <div className="divide-y divide-line">
          {data.services.map((s) => <Checkbox key={s.id} className="py-3" checked={ids.includes(s.id)} label={s.name} onChange={(e) => set(e.target.checked ? [...ids, s.id] : ids.filter((x) => x !== s.id))} />)}
        </div>
        {ids.length === 0 && <div className="mt-3"><Alert kind="warning">Aucune prestation cochée : aucun client ne peut réserver avec cette personne.</Alert></div>}
      </Card>

      <div className="space-y-5">
        <Card className="space-y-4">
          <CardHeader title="Accès à l'agenda" description="Avec son accès, l'employé consulte ses rendez-vous, reçoit ses notifications et demande ses congés." action={access && <Badge tone={access[1]}>{access[0]}</Badge>} />
          {m.access === "responsable" ? <p className="text-sm text-ink-muted">Ce compte voit et gère tout.</p> : m.access ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-sunken px-3 py-2 text-sm">
              <span className="flex min-w-0 items-center gap-2"><Mail aria-hidden className="h-4 w-4 shrink-0" /><span className="truncate">{m.email}</span></span>
              <Button variant="ghost" size="sm" onClick={() => confirm(`Retirer l'accès de ${m.name} ? Ses rendez-vous restent dans l'agenda.`) && run(() => api(`/team/${m.id}/access`, { method: "DELETE" }), "Accès retiré.")}><UserMinus aria-hidden className="h-4 w-4" />Retirer</Button>
            </div>
          ) : (
            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run(() => api(`/team/${m.id}/access`, { method: "POST", body: { email: email.trim() } }), `Invitation envoyée à ${email.trim()}`); }}>
              <Field label="Son adresse e-mail" className="min-w-52 flex-1"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="sarah@exemple.fr" /></Field>
              <Button type="submit" variant="secondary" loading={busy} disabled={!email.includes("@")}>Inviter</Button>
            </form>
          )}
          {m.access !== "responsable" && (
            <Field label="Ce qu'il ou elle voit" hint="Dans les deux cas, impossible de modifier les rendez-vous des collègues ou de voir les prix.">
              <Select value={m.profile.agenda_scope} onChange={(e) => profile({ agenda_scope: e.target.value }, "Accès mis à jour.")}>
                <option value="own">Agenda personnel : seulement ses rendez-vous</option>
                <option value="team">Agenda commun : les rendez-vous de toute l&apos;équipe</option>
              </Select>
            </Field>
          )}
          <div role="group" aria-label="Couleur dans l'agenda">
            <p className="mb-2 text-sm font-medium">Couleur dans l&apos;agenda</p>
            <div className="flex flex-wrap gap-3">{PALETTE.map((c, i) => <button key={c} type="button" aria-label={`Couleur ${i + 1}`} aria-pressed={m.color === c} onClick={() => team({ color: c })} className="h-7 w-7 rounded-full" style={{ background: c, boxShadow: m.color === c ? `0 0 0 2px #fff, 0 0 0 4px ${c}` : undefined }} />)}</div>
          </div>
        </Card>
        <Card className="space-y-4">
          <CardHeader title="Dans votre formulaire de réservation" description={data.settings.staff_choice === "off" ? "Le choix de la personne n'est pas activé pour vos clients. Il s'active dans Employés, onglet Réglages." : undefined} />
          <Switch checked={m.profile.public_visible} onChange={(v) => profile({ public_visible: v })} label="Proposer aux clients" description="Sinon, cette personne reçoit des rendez-vous sans apparaître dans la liste." />
          <Field label="Nom affiché" hint="Vide : seulement le prénom."><Input maxLength={60} value={name} placeholder={m.name.split(" ")[0]} onChange={(e) => setName(e.target.value)} onBlur={() => name !== m.profile.public_name && profile({ public_name: name }, "Nom affiché enregistré.")} /></Field>
        </Card>
      </div>
    </div>
  );
}

function HoursTab({ m, onChanged }: { m: Member; onChanged: () => void }) {
  const toast = useToast();
  const [rules, setRules] = useState<Rule[] | null>(null), kept = useRef<Rule[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  usePending(!!rules && !!kept.current && differs(rules, kept.current));   // des horaires changés ne se perdent pas en silence
  useEffect(() => { api<{ id: string; rules: Rule[] }[]>("/settings/resources").then((l) => { kept.current = l.find((r) => r.id === m.id)?.rules ?? []; setRules(kept.current); }).catch((e) => setError(errorMessage(e))); }, [m.id]);
  if (!rules) return error ? <Alert>{error}</Alert> : <PageSkeleton />;
  const minutes = rules.reduce((n, r) => { const f = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5)); return n + Math.max(0, f(r.end_time) - f(r.start_time)); }, 0);
  const save = async () => {
    setBusy(true); setError("");
    try { await api(`/settings/resources/${m.id}/availability`, { method: "PUT", body: { rules } }); kept.current = rules; toast("Horaires enregistrés."); onChanged(); } catch (e) { setError(errorMessage(e)); }
    setBusy(false);
  };
  return (
    <Card className="max-w-2xl">
      <CardHeader title="Semaine type" description={`${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, "0")}` : ""} par semaine. Ces horaires servent aux créneaux proposés et au décompte des congés.`} />
      <WeekEditor rules={rules} onChange={setRules} />
      {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      <Button className="mt-5" loading={busy} onClick={save}>Enregistrer les horaires</Button>
    </Card>
  );
}

function LeaveTab({ m, data, onChanged }: { m: Member; data: Overview; onChanged: () => void }) {
  const toast = useToast();
  const [h, setH] = useState<{ absences: Absence[]; entries: Entry[] } | null>(null);
  const [panel, setPanel] = useState<"absence" | "hours" | Absence | null>(null);
  const load = useCallback(() => api<{ absences: Absence[]; entries: Entry[] }>(`/hr/members/${m.id}`).then(setH).catch((e) => toast(errorMessage(e), "error")), [m.id, toast]);
  useEffect(() => { load(); }, [load]);
  const done = () => { load(); onChanged(); };
  const who = [{ id: m.id, name: m.name }];
  return (
    <div className="space-y-5">
      <Balances b={m.balance} period={data.period} />
      {!h ? <PageSkeleton rows={3} /> : (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader title="Congés et absences" action={<Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setPanel("absence")}>Ajouter</Button>} />
            {h.absences.length ? <ul className="divide-y divide-line">{h.absences.map((a) => <AbsenceRow key={a.id} a={a} onOpen={() => setPanel(a)} />)}</ul> : <p className="text-sm text-ink-muted">Aucune absence enregistrée.</p>}
          </Card>
          <Card>
            <CardHeader title="Heures" action={<Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setPanel("hours")}>Ajouter</Button>} />
            {h.entries.length ? <ul className="divide-y divide-line">{h.entries.map((w) => <EntryRow key={w.id} w={w} onDelete={async () => { if (!confirm("Supprimer ces heures ? Le compteur est recalculé.")) return; try { await api(`/hr/entries/${w.id}`, { method: "DELETE" }); done(); } catch (e) { toast(errorMessage(e), "error"); } }} />)}</ul> : <p className="text-sm text-ink-muted">Aucune heure supplémentaire enregistrée.</p>}
          </Card>
        </div>
      )}
      {panel === "absence" && <AbsenceSheet people={who} who={m.id} onClose={() => setPanel(null)} onDone={done} />}
      {panel === "hours" && <HoursSheet people={who} who={m.id} onClose={() => setPanel(null)} onDone={done} />}
      {panel && typeof panel === "object" && <AbsenceDetail a={panel} onClose={() => setPanel(null)} onDone={done} />}
    </div>
  );
}

function RecordTab({ m, others, team, profile, onChanged, onBack }: { m: Member; others: Member[]; team: Patch; profile: (b: Record<string, unknown>, done?: string) => Promise<boolean>; onChanged: () => void; onBack: () => void }) {
  const toast = useToast();
  const p: Profile = m.profile;
  const [f, setF] = useState({ name: m.name, job_title: m.job_title ?? "", phone: p.phone ?? "", contract_type: p.contract_type ?? "", start_date: p.start_date ?? "", end_date: p.end_date ?? "",
    weekly: p.weekly_minutes == null ? "" : String(p.weekly_minutes / 60).replace(".", ","), allowance: m.balance.leave_auto ? "" : String(m.balance.leave_allowance).replace(".", ","), adjust: String(m.balance.leave_adjust).replace(".", ","), note: p.note ?? "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const on = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const num = (s: string) => Number(s.trim().replace(",", ".").replace("−", "-"));
  const save = async () => {
    setError("");
    if (!f.name.trim()) return setError("Le nom est obligatoire.");
    if ([f.weekly || "0", f.allowance || "0", f.adjust || "0"].some((x) => Number.isNaN(num(x)))) return setError("Un nombre n'est pas valide : écrivez par exemple 35 ou 2,5.");
    setBusy(true);
    try {
      if (f.name.trim() !== m.name || f.job_title.trim() !== (m.job_title ?? "")) await api(`/team/${m.id}`, { method: "PATCH", body: { name: f.name.trim(), job_title: f.job_title.trim() } });
    } catch (e) { setError(errorMessage(e)); setBusy(false); return; }
    await profile({ phone: f.phone, contract_type: f.contract_type || null, start_date: f.start_date || null, end_date: f.end_date || null, weekly_minutes: f.weekly ? Math.round(num(f.weekly) * 60) : null,
      leave_allowance: f.allowance.trim() ? num(f.allowance) : null, ...(num(f.adjust || "0") !== m.balance.leave_adjust ? { leave_adjust: num(f.adjust || "0") } : {}), note: f.note }, "Fiche enregistrée.");
    setBusy(false);
  };
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,21fr)_minmax(0,13fr)]">
      <Card className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Prénom et nom"><Input maxLength={120} value={f.name} onChange={on("name")} /></Field>
          <Field label="Poste"><Input maxLength={60} value={f.job_title} onChange={on("job_title")} /></Field>
          <Field label="Téléphone"><Input type="tel" maxLength={30} value={f.phone} onChange={on("phone")} /></Field>
          <Field label="Contrat"><Select value={f.contract_type} onChange={on("contract_type")}><option value="">Non renseigné</option>{Object.entries(CONTRACTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Date d'entrée"><Input type="date" value={f.start_date} onChange={on("start_date")} /></Field>
          <Field label="Date de sortie"><Input type="date" value={f.end_date} onChange={on("end_date")} /></Field>
          <Field label="Heures par semaine au contrat"><Input inputMode="decimal" value={f.weekly} onChange={on("weekly")} placeholder="35" /></Field>
          <Field label="Congés payés par an" hint={`En jours travaillés. Vide : 5 semaines, d'après ses horaires${m.balance.leave_auto ? ` (${daysLabel(m.balance.leave_allowance)})` : ""}.`}><Input inputMode="decimal" value={f.allowance} onChange={on("allowance")} placeholder={m.balance.leave_auto ? String(m.balance.leave_allowance) : "Automatique"} /></Field>
          <Field label="Correction pour cette période" hint="Report ou jours déjà pris avant Veanio : 3 ou -4,5."><Input value={f.adjust} onChange={on("adjust")} /></Field>
        </div>
        <Field label="Note interne" hint="Visible par les responsables uniquement. Pas d'information médicale ni de numéro de sécurité sociale."><Textarea rows={3} maxLength={2000} value={f.note} onChange={on("note")} /></Field>
        {error && <Alert>{error}</Alert>}
        <Button loading={busy} onClick={save}>Enregistrer la fiche</Button>
      </Card>
      <Card className="space-y-4">
        <Switch checked={m.is_active} onChange={(v) => { if (v || confirm(`Désactiver ${m.name} ? Plus aucun client ne pourra réserver avec cette personne. Ses rendez-vous restent dans l'agenda.`)) team({ is_active: v }, v ? "Employé réactivé." : "Employé désactivé."); }} label="Dans l'équipe" description="Désactivez une personne partie : son historique est gardé." />
        <Handover m={m} team={others} />
        {!m.is_active && (
          <div className="border-t border-line pt-4 text-sm">
            <p className="text-ink-muted">Ses absences et ses heures s&apos;effacent toutes seules après 5 ans. Vous pouvez tout effacer avant.</p>
            <Button className="mt-3" size="sm" variant="danger" onClick={async () => {
              if (!confirm(`Effacer définitivement la fiche, les congés et les heures de ${m.name} ? Gardez d'abord ce dont votre comptable a besoin.`)) return;
              try { await api(`/hr/members/${m.id}/data`, { method: "DELETE" }); toast("Données effacées."); onChanged(); onBack(); } catch (e) { toast(errorMessage(e), "error"); }
            }}>Effacer ses données RH</Button>
          </div>
        )}
        {p.start_date && <p className="text-sm text-ink-muted">Dans l&apos;équipe depuis le {dateLabel(p.start_date)}.</p>}
        <p className="text-sm text-ink-muted">Congés restants : {daysLabel(m.balance.leave_left)}.</p>
      </Card>
    </div>
  );
}

type Coming = { id: string; starts_at: string; service_name: string; client: string };
/** Une personne partie laisse des rendez-vous : on les confie à quelqu'un, sans changer les heures et sans déranger les clients. */
function Handover({ m, team }: { m: Member; team: Member[] }) {
  const toast = useToast(), zone = useMe().tenant.timezone, [rows, setRows] = useState<Coming[]>([]), [to, setTo] = useState(""), [busy, setBusy] = useState(false), [kept, setKept] = useState<string | null>(null);
  const load = useCallback(() => api<{ bookings: Coming[] }>(`/team/${m.id}/coming`).then((r) => setRows(r.bookings)).catch(() => {}), [m.id]);
  useEffect(() => { load(); }, [load]);
  if (m.is_active || !rows.length) return null;
  const give = async () => {
    setBusy(true);
    try { const r = await api<{ given: number; stay: Coming[] }>(`/team/${m.id}/handover`, { method: "POST", body: { to } }), who = team.find((x) => x.id === to)?.name ?? "";
      if (r.given) toast(r.given > 1 ? `${r.given} rendez-vous confiés à ${who}.` : `Rendez-vous confié à ${who}.`);
      setKept(r.stay.length ? who : null); await load(); } catch (e) { toast(errorMessage(e), "error"); }
    setBusy(false);
  };
  return (
    <div className="space-y-3 rounded-control bg-warning-soft/60 p-4">
      <p className="font-semibold">{rows.length > 1 ? `${rows.length} rendez-vous à venir sont encore à son nom` : "Un rendez-vous à venir est encore à son nom"}</p>
      <ul className="space-y-1 text-sm">{rows.slice(0, 5).map((b) => <li key={b.id}><Link href={`/app/agenda?rdv=${b.id}`} className="underline underline-offset-2">{b.client || "Sans nom"}, {fmtDateTime(b.starts_at, zone)}</Link></li>)}{rows.length > 5 && <li className="text-ink-muted">{`et ${rows.length - 5} de plus`}</li>}</ul>
      {kept && <Alert kind="warning">{`${kept} n'est pas libre à ces heures. Choisissez quelqu'un d'autre, ou déplacez ces rendez-vous depuis l'agenda.`}</Alert>}
      {team.length > 0 && <div className="flex flex-wrap gap-2"><Select aria-label="Confier à" value={to} onChange={(e) => setTo(e.target.value)} className="sm:!w-auto"><option value="">Confier à…</option>{team.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select><Button disabled={!to} loading={busy} onClick={give}>Confier</Button></div>}
      <p className="text-sm text-ink-muted">Les heures ne changent pas et aucun message ne part.</p>
    </div>
  );
}
