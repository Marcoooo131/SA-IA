"use client";
import { CalendarCheck, CalendarClock, CalendarX, Headset, Hourglass, MessageSquare, MessageSquareWarning, Palmtree, PhoneMissed, Star, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { EmptyState, cx } from "@/components/ui";
import type { Activity } from "./useActivity";

const LOOK: Record<Activity["kind"], [LucideIcon, string]> = {
  confirmed: [CalendarCheck, "bg-success-soft text-success"], rescheduled: [CalendarClock, "bg-info-soft text-info"], cancelled: [CalendarX, "bg-danger-soft text-danger"], call: [PhoneMissed, "bg-signal-soft text-signal-strong"],
  message: [MessageSquare, "bg-info-soft text-info"], review: [Star, "bg-signal-soft text-signal-strong"], waitlist: [Hourglass, "bg-sunken text-ink-muted"], absence: [Palmtree, "bg-warning-soft text-warning"], support: [Headset, "bg-ink text-white"], failure: [MessageSquareWarning, "bg-danger-soft text-danger"] };

/** « il y a 5 min », « hier à 14:20 », « 12 déc. » */
export function ago(iso: string, now = Date.now()) {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60000)), d = new Date(iso);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  if (min < 360) return `il y a ${Math.round(min / 60)} h`;
  const day = (x: Date) => x.toDateString(), hour = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (day(d) === day(new Date(now))) return `à ${hour}`;
  if (day(d) === day(new Date(now - 86_400_000))) return `hier à ${hour}`;
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

export function ActivityRow({ a, fresh, onPick }: { a: Activity; fresh?: boolean; onPick?: () => void }) {
  const [Icon, look] = LOOK[a.kind] ?? LOOK.message;
  return (
    <li>
      <Link href={a.href} onClick={onPick} className="press-soft icon-live -mx-2 flex items-start gap-3 rounded-control px-2 py-3 hover:bg-sunken/70">
        <span className={cx("grid h-10 w-10 shrink-0 place-items-center rounded-full", look)}><Icon aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.9} /></span>
        <span className="min-w-0 flex-1"><span className="flex items-baseline justify-between gap-3"><span className="truncate font-medium text-ink">{a.title}</span><span className="shrink-0 text-xs text-ink-subtle">{ago(a.at)}</span></span><span className="line-clamp-2 text-sm text-ink-muted">{a.text}</span></span>
        {fresh && <span aria-label="Nouveau" className="pop mt-1.5 h-2 w-2 shrink-0 rounded-full bg-signal" />}
      </Link>
    </li>
  );
}

/** Ce qui attend une réponse d'abord, puis l'historique du plus récent au plus ancien. */
export function ActivityList({ items, seen, onPick }: { items: Activity[]; seen: number; onPick: () => void }) {
  if (!items.length) return <EmptyState title="Rien pour l'instant" icon={<CalendarCheck className="h-7 w-7" />}>Les rendez-vous, appels manqués, messages et avis des 30 derniers jours s&apos;afficheront ici.</EmptyState>;
  const today = new Date().toDateString(), rest = items.filter((i) => !i.todo);
  const groups: [string, Activity[]][] = [["À traiter", items.filter((i) => i.todo)], ["Aujourd'hui", rest.filter((i) => new Date(i.at).toDateString() === today)], ["Plus tôt", rest.filter((i) => new Date(i.at).toDateString() !== today)]];
  return <div className="space-y-6">{groups.filter(([, l]) => l.length).map(([t, l]) => <section key={t}><h3 className="mb-1 text-sm font-semibold text-ink-muted">{t}</h3><ul className="stagger">{l.map((a) => <ActivityRow key={a.id} a={a} fresh={Date.parse(a.at) > seen} onPick={onPick} />)}</ul></section>)}</div>;
}
