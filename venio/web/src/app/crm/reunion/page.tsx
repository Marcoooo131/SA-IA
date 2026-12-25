"use client";
// Synthèse de la semaine : chiffres calculés tout seuls, notes et actions de l'équipe, mode réunion plein écran.
import { ChevronLeft, ChevronRight, Copy, Mail, Plus, Presentation, Printer } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageTitle, useStaff } from "@/components/crm/CrmShell";
import { MeetingMode } from "@/components/pilot/MeetingMode";
import { TaskSheet, type TaskDraft, newTask } from "@/components/pilot/TaskSheet";
import { Actions, Highlights, Notes, Numbers } from "@/components/pilot/meeting";
import { GoalBars, NotReady } from "@/components/pilot/common";
import { Alert, Badge, Button, Card, CardHeader, IconButton, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { accountPath, eurExact } from "@/lib/crm";
import { CHANNELS, type Week, addDays, dayShort, signed } from "@/lib/pilot";
import { PageSkeleton } from "@/components/motion";

export default function MeetingPage() {
  const staff = useStaff(), toast = useToast();
  const [d, setD] = useState<Week | null>(null);
  const [error, setError] = useState("");
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const load = useCallback(async (du?: string | null) => {
    try { setD(await api<Week>(`/crm/pilotage/semaine${du ? `?du=${du}` : ""}`)); setError(""); } catch (e) { setError(errorMessage(e)); }
  }, []);
  useEffect(() => { load(new URLSearchParams(window.location.search).get("du")); }, [load]);
  if (error && !d) return <Alert>{error}</Alert>;
  if (!d) return <PageSkeleton />;
  if (!d.ready) return <><PageTitle title="Synthèse de la semaine" /><NotReady /></>;
  const go = (du: string) => { window.history.replaceState(null, "", `?du=${du}`); load(du); };
  const refresh = () => load(d.week);
  const copy = () => navigator.clipboard.writeText(d.text).then(() => toast("Synthèse copiée")).catch(() => toast("Copie impossible", "error"));
  const send = async () => { setBusy(true); try { const r = await api<{ sent: number }>(`/crm/pilotage/semaine/${d.week}/envoyer`, { method: "POST" }); toast(`Envoyée à ${r.sent} personne${r.sent > 1 ? "s" : ""}`); } catch (e) { toast(errorMessage(e), "error"); } setBusy(false); };
  const b = d.budget, L = d.lists;
  const people = ([["Nouvelles inscriptions", L.signups], ["Nouveaux abonnés", L.conversions], ["Résiliations", L.cancellations], ["Paiements en échec", L.past_due], ["Essais qui se terminent", L.trials_ending], ["Comptes à risque", L.at_risk]] as const).filter(([, l]) => l.length);
  return (
    <div className="space-y-6">
      <PageTitle title="Synthèse de la semaine" sub={<span className="first-letter:uppercase">{d.label}{d.current && ", en cours"}{d.meeting.held_at && ", réunion faite"}</span>} action={<div className="flex items-center gap-1 print:hidden"><IconButton label="Semaine précédente" onClick={() => go(addDays(d.week, -7))}><ChevronLeft className="h-5 w-5" /></IconButton><IconButton label="Semaine suivante" disabled={d.current} onClick={() => go(addDays(d.week, 7))}><ChevronRight className="h-5 w-5" /></IconButton></div>} />
      <div className="flex flex-wrap gap-2 print:hidden">
        <Button size="lg" className="w-full sm:w-auto" icon={<Presentation className="h-5 w-5" />} onClick={() => setLive(true)}>Lancer la réunion</Button>
        <Button size="lg" variant="secondary" className="flex-1 sm:flex-none" icon={<Copy className="h-4 w-4" />} onClick={copy}>Copier</Button>
        {staff.can.edit && <Button size="lg" variant="secondary" className="flex-1 sm:flex-none" loading={busy} icon={<Mail className="h-4 w-4" />} onClick={send}>Envoyer</Button>}
        <span className="hidden sm:block"><Button size="lg" variant="secondary" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>Imprimer</Button></span>
      </div>
      <Numbers d={d} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,21fr)_minmax(0,13fr)]">
        <Card><CardHeader title="Points à aborder" />{d.highlights.length ? <Highlights d={d} /> : <p className="text-sm text-ink-muted">Rien de particulier cette semaine.</p>}</Card>
        <div className="space-y-6">
          <Card><CardHeader title="Actions décidées" action={staff.can.edit && <Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setDraft(newTask({ area: "action" }))}>Ajouter</Button>} /><Actions d={d} canEdit={staff.can.edit} reload={refresh} onOpen={setDraft} /></Card>
          <Card><CardHeader title="Notes et décisions" /><Notes key={d.week} d={d} canEdit={staff.can.edit} onSaved={refresh} /></Card>
        </div>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {d.goals.length > 0 && <Card><CardHeader title="Objectifs du mois" /><GoalBars goals={d.goals} /></Card>}
        <Card><CardHeader title="Réseaux sociaux" action={<Link href="/crm/reseaux" className="text-sm underline underline-offset-2">Détail</Link>} />
          <ul className="divide-y divide-line">{d.social.map((s) => <li key={s.network} className="py-3 first:pt-0 last:pb-0"><div className="flex items-baseline justify-between gap-3"><span className="font-medium">{CHANNELS[s.network]}</span><span className="tabular text-sm">{s.current.followers === null ? <span className="text-ink-muted">pas de relevé</span> : <><strong>{s.current.followers.toLocaleString("fr-FR")}</strong> abonnés{s.current.gained !== null && <span className="text-ink-muted"> ({signed(s.current.gained)})</span>}</>}</span></div>
            <p className="mt-1 text-sm text-ink-muted">{s.posts} publication{s.posts > 1 ? "s" : ""}{s.current.views !== null && `, ${s.current.views.toLocaleString("fr-FR")} vues`}</p>{s.top?.caption && <p className="mt-1 truncate text-sm">La meilleure : {s.top.caption}</p>}</li>)}</ul></Card>
        <Card><CardHeader title="Budget" action={<Link href="/crm/budget" className="text-sm underline underline-offset-2">Détail</Link>} />
          <p className="text-sm"><strong className="text-lg">{eurExact(b.week_cents)}</strong> dépensés cette semaine, {eurExact(b.month_cents)} sur le mois{b.budget_cents ? ` pour ${eurExact(b.budget_cents)} prévus` : ""}.</p>
          {b.lines.length > 0 && <ul className="mt-3 divide-y divide-line text-sm">{b.lines.map((x, i) => <li key={i} className="flex justify-between gap-3 py-2"><span>{x.label} <span className="text-ink-muted">{dayShort(x.day)}</span></span><span className="tabular font-medium">{eurExact(x.amount_cents)}</span></li>)}</ul>}</Card>
        <Card><CardHeader title="Marketing" action={<Link href="/crm/marketing" className="text-sm underline underline-offset-2">Calendrier</Link>} />
          <p className="text-sm">{d.marketing.published} publication{d.marketing.published > 1 ? "s" : ""} cette semaine.</p>
          {d.marketing.next.length > 0 ? <ul className="mt-3 space-y-2 text-sm">{d.marketing.next.map((c) => <li key={c.id} className="flex gap-3"><span className="w-14 shrink-0 text-ink-muted">{dayShort(c.planned_on!)}</span><span>{c.title} <span className="text-ink-muted">{CHANNELS[c.channel]}{c.assignee && `, ${c.assignee}`}</span></span></li>)}</ul> : <p className="mt-2 text-sm text-ink-muted">Rien de prévu dans les 10 prochains jours.</p>}</Card>
        <Card><CardHeader title="Développement" action={<Link href="/crm/developpement" className="text-sm underline underline-offset-2">Tableau</Link>} />
          {([["Mis en ligne", d.dev.done], ["En cours", d.dev.doing], ["Bugs ouverts", d.dev.bugs], ["Ensuite", d.dev.next]] as const).filter(([, l]) => l.length).map(([t, l]) => <div key={t} className="mb-3 last:mb-0"><p className="text-sm text-ink-muted">{t}</p><ul className="mt-1 space-y-1 text-sm">{l.map((x) => <li key={x.id}>{x.title}</li>)}</ul></div>)}
          {!d.dev.done.length && !d.dev.doing.length && !d.dev.bugs.length && !d.dev.next.length && <p className="text-sm text-ink-muted">Le tableau est vide.</p>}</Card>
        {people.length > 0 && <Card><CardHeader title="Clients" /><div className="space-y-4">{people.map(([t, l]) => <div key={t}><p className="flex items-center gap-2 text-sm text-ink-muted">{t}<Badge>{l.length}</Badge></p><ul className="mt-1.5 space-y-1 text-sm">{l.slice(0, 6).map((a) => <li key={a.id}><Link className="font-medium hover:underline" href={accountPath(a.id)}>{a.name}</Link>{a.city && <span className="text-ink-muted"> {a.city}</span>}</li>)}</ul></div>)}</div></Card>}
      </div>
      {d.history.length > 1 && <Card className="print:hidden"><CardHeader title="Réunions précédentes" /><div className="flex flex-wrap gap-2">{d.history.map((h) => <Button key={h.week} size="sm" variant={h.week === d.week ? "primary" : "secondary"} onClick={() => go(h.week)}>Semaine du {dayShort(h.week)}</Button>)}</div></Card>}
      {live && <MeetingMode d={d} canEdit={staff.can.edit} reload={refresh} onAdd={() => setDraft(newTask({ area: "action" }))} onOpen={setDraft} onClose={() => { setLive(false); refresh(); }} />}
      {draft && <TaskSheet draft={draft} team={d.team} onClose={() => setDraft(null)} onDone={(m) => { setDraft(null); toast(m); refresh(); }} />}
    </div>
  );
}
