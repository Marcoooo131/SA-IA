"use client";
// Mode réunion : une étape par écran, à projeter ou à suivre sur téléphone. Flèches du clavier, chronomètre.
import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button, IconButton, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { eurExact } from "@/lib/crm";
import { CHANNELS, type Week, dayShort, signed } from "@/lib/pilot";
import type { TaskDraft } from "./TaskSheet";
import { GoalBars } from "./common";
import { Actions, Highlights, Notes, Numbers } from "./meeting";

const Empty = ({ children }: { children: ReactNode }) => <p className="text-lg text-ink-muted">{children}</p>;
const List = ({ title, items }: { title: string; items: ReactNode[] }) => items.length ? <div><h3 className="font-semibold">{title}</h3><ul className="mt-2 divide-y divide-line border-y border-line">{items.map((x, i) => <li key={i} className="flex justify-between gap-4 py-3">{x}</li>)}</ul></div> : null;

export function MeetingMode({ d, canEdit, reload, onAdd, onOpen, onClose }: { d: Week; canEdit: boolean; reload: () => Promise<unknown>; onAdd: () => void; onOpen: (t: TaskDraft) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), toast = useToast();
  const [i, setI] = useState(0);
  const [sec, setSec] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const el = ref.current!;
    if (!el.open) el.showModal();
    title.current?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    const t0 = Date.now(), t = setInterval(() => setSec(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => { clearInterval(t); document.body.style.overflow = overflow; };
  }, []);
  const b = d.budget, L = d.lists;
  const steps: [string, ReactNode][] = [
    ["Les chiffres", <Numbers key="n" d={d} big />],
    ["Points à aborder", d.highlights.length ? <Highlights key="h" d={d} big onLeave={onClose} /> : <Empty key="h">Rien de particulier cette semaine.</Empty>],
    ["Clients", <div key="c" className="grid gap-8 md:grid-cols-2 md:text-lg">
      <List title="Nouveaux abonnés" items={L.conversions.map((a) => <span key={a.id}>{a.name}</span>)} /><List title="Inscriptions" items={L.signups.map((a) => <span key={a.id}>{a.name}</span>)} />
      <List title="Demandes sans réponse" items={L.tickets.map((t) => <span key={t.id}>{t.subject} <span className="text-ink-muted">{t.name}</span></span>)} /><List title="À appeler" items={[...L.past_due.map((a) => <span key={`p${a.id}`}>{a.name} <span className="text-danger">paiement en échec</span></span>), ...L.trials_ending.map((a) => <span key={`t${a.id}`}>{a.name} <span className="text-ink-muted">fin d&apos;essai</span></span>)]} />
      <List title="Résiliations" items={L.cancellations.map((a) => <span key={a.id}>{a.name}</span>)} />
      {![L.conversions, L.signups, L.tickets, L.past_due, L.trials_ending, L.cancellations].some((l) => l.length) && <Empty>Pas de mouvement cette semaine.</Empty>}</div>],
    ["Marketing et réseaux", <div key="m" className="grid gap-8 md:grid-cols-2 md:text-lg">
      <List title="Réseaux" items={d.social.map((s) => <><span key="a">{CHANNELS[s.network]}</span><span key="b" className="tabular text-right">{s.current.followers === null ? <span className="text-ink-muted">pas de relevé</span> : <>{s.current.followers.toLocaleString("fr-FR")} abonnés{s.current.gained !== null && ` (${signed(s.current.gained)})`}</>}{s.current.views !== null && <span className="block text-sm text-ink-muted">{s.current.views.toLocaleString("fr-FR")} vues</span>}</span></>)} />
      <List title="À publier" items={[...d.marketing.late, ...d.marketing.next].filter((c, k, a) => a.findIndex((z) => z.id === c.id) === k).map((c) => <><span key="a">{c.title} <span className="text-ink-muted">{CHANNELS[c.channel]}</span></span><span key="b" className={c.planned_on! < d.today ? "shrink-0 text-danger" : "shrink-0 text-ink-muted"}>{dayShort(c.planned_on!)}</span></>)} />
      {!d.marketing.next.length && !d.marketing.late.length && <Empty>Rien de prévu : on choisit les prochaines publications maintenant ?</Empty>}</div>],
    ["Budget et objectifs", <div key="b" className="grid gap-8 md:grid-cols-2 md:text-lg"><div><p><strong className="tabular text-3xl md:text-4xl">{eurExact(b.month_cents)}</strong></p><p className="mt-1 text-ink-muted">dépensés ce mois-ci{b.budget_cents ? ` sur ${eurExact(b.budget_cents)} prévus` : ""}, pour {eurExact(b.revenue_month_cents)} encaissés.</p>
      <div className="mt-6"><List title="Cette semaine" items={b.lines.map((x) => <><span key="a">{x.label}</span><span key="b" className="tabular">{eurExact(x.amount_cents)}</span></>)} /></div></div>{d.goals.length ? <GoalBars goals={d.goals} /> : <Empty>Pas d&apos;objectif fixé pour ce mois-ci.</Empty>}</div>],
    ["Développement", <div key="d" className="grid gap-8 md:grid-cols-2 md:text-lg"><List title="Mis en ligne" items={d.dev.done.map((t) => <span key={t.id}>{t.title}</span>)} /><List title="En cours" items={d.dev.doing.map((t) => <span key={t.id}>{t.title}</span>)} /><List title="Bugs ouverts" items={d.dev.bugs.map((t) => <span key={t.id}>{t.title}</span>)} /><List title="Ensuite" items={d.dev.next.map((t) => <span key={t.id}>{t.title}</span>)} />
      {![d.dev.done, d.dev.doing, d.dev.bugs, d.dev.next].some((l) => l.length) && <Empty>Le tableau de développement est vide.</Empty>}</div>],
    ["Décisions et actions", <div key="a" className="grid gap-8 md:grid-cols-2"><div><h3 className="mb-3 font-semibold">Notes et décisions</h3><Notes d={d} canEdit={canEdit} onSaved={reload} rows={9} /></div>
      <div><div className="mb-3 flex items-center justify-between"><h3 className="font-semibold">Qui fait quoi</h3>{canEdit && <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={onAdd}>Ajouter une action</Button>}</div><Actions d={d} canEdit={canEdit} reload={reload} onOpen={onOpen} /></div></div>],
  ];
  const last = i === steps.length - 1, move = (n: number) => setI((x) => Math.min(steps.length - 1, Math.max(0, x + n)));
  const finish = async () => {
    if (canEdit) try { await api(`/crm/pilotage/semaine/${d.week}`, { method: "PUT", body: { held: true } }); toast("Réunion terminée"); } catch (e) { toast(errorMessage(e), "error"); return; }
    onClose();
  };
  return (
    <dialog ref={ref} aria-label="Mode réunion" onCancel={(e) => { e.preventDefault(); onClose(); }} className="m-0 h-dvh max-h-none w-dvw max-w-none bg-paper p-0 text-ink"
      onKeyDown={(e) => { if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)) return; if (e.key === "ArrowRight" || e.key === "PageDown") move(1); if (e.key === "ArrowLeft" || e.key === "PageUp") move(-1); }}>
      <div className="mx-auto flex h-full max-w-6xl flex-col px-5 md:px-12">
        <header className="flex items-center justify-between gap-4 py-4 text-sm text-ink-muted"><span className="truncate">Semaine {d.label}</span><span className="flex items-center gap-3"><span className="tabular" aria-label="Durée de la réunion">{String(Math.floor(sec / 60)).padStart(2, "0")}:{String(sec % 60).padStart(2, "0")}</span><IconButton label="Quitter le mode réunion" onClick={onClose}><X className="h-5 w-5" /></IconButton></span></header>
        <div className="flex gap-1.5" aria-hidden>{steps.map((_, k) => <span key={k} className={`h-1 flex-1 rounded-full ${k <= i ? "bg-signal" : "bg-line"}`} />)}</div>
        <div className="min-h-0 flex-1 overflow-y-auto py-6 md:py-10"><h2 ref={title} tabIndex={-1} className="mb-6 outline-none font-display text-3xl font-semibold md:mb-10 md:text-5xl" aria-live="polite">{steps[i][0]}</h2>{steps[i][1]}</div>
        <footer className="flex items-center justify-between gap-3 border-t border-line py-4"><Button size="lg" variant="secondary" disabled={i === 0} icon={<ChevronLeft className="h-5 w-5" />} onClick={() => move(-1)}>Avant</Button><span className="tabular hidden text-sm text-ink-muted sm:block">{i + 1} sur {steps.length}</span>
          {last ? <Button size="lg" onClick={finish}>Terminer la réunion</Button> : <Button size="lg" onClick={() => move(1)}>{steps[i + 1][0]}<ChevronRight aria-hidden className="h-5 w-5" /></Button>}</footer>
      </div>
    </dialog>
  );
}
