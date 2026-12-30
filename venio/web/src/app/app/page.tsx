"use client";
import { ArrowRight, CalendarPlus, Link2, MapPin, Palmtree, Phone, SlidersHorizontal, Tag } from "lucide-react";
import Link from "next/link";
import { useCallback, useContext, useEffect, useState } from "react";
import { ShellContext, useMe } from "@/components/AppShell";
import { PilotTeaser } from "@/components/ai/Pilot";
import { BookingRow, type Row } from "@/components/BookingRow";
import { Customize } from "@/components/dashboard/Customize";
import { DayThread } from "@/components/dashboard/DayThread";
import { GainCard, type Gain } from "@/components/dashboard/GainCard";
import { Unexpected } from "@/components/dashboard/Unexpected";
import { DEFAULT_STATS, STATS, type Home, type StatKey } from "@/components/dashboard/home";
import { Count, PageSkeleton } from "@/components/motion";
import { OnboardingCard } from "@/components/OnboardingCard";
import { ActivityRow } from "@/components/shell/ActivityList";
import { DEEP, navFor } from "@/components/shell/nav";
import { Alert, Button, Card, CardHeader, Skeleton, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useVeanio } from "@/lib/veanio";
import { euros, abrege, fmtDate, fmtTime, pct } from "@/lib/format";
import { DEMO, bookingPath, caseFilePath, withBase } from "@/lib/routes";
import { LANGUE } from "@/langues/langue";

type Dashboard = {
  today: Row[]; upcoming: Row[];
  new_cases: { id: string; created_at: string; summary: string; completeness: number; first_name: string; last_name: string | null; service_name: string }[];
  counts: Record<string, number>; home?: Partial<Home> | null; gain?: Gain | null; follow?: { owed: number; owed_cents: number; low: number } | null;
  rates_30d: { conversion: number | null; abandon: number | null; no_show: number | null; sample_size: number; reliable: boolean };
};
type Status = { services: { key: string; label: string; state: "on" | "off" | "warn"; text: string; href: string }[]; week: { day: string; count: number }[] };

const person = (b: Row) => [b.first_name, b.last_name].filter(Boolean).join(" ") || "Client";
/** « 25 min », « 1 h 10 » */
const span = (min: number) => (min < 60 ? `${min}\u00a0min` : `${Math.floor(min / 60)}\u00a0h${min % 60 ? `\u00a0${String(min % 60).padStart(2, "0")}` : ""}`);

export default function DashboardPage() {
  const me = useMe(), toast = useToast(), { activity, seen, openActivity } = useContext(ShellContext);
  const [d, setD] = useState<Dashboard | null>(null);
  const [st, setSt] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [custom, setCustom] = useState(false), [all, setAll] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const load = useCallback(() => {
    api<Dashboard>("/dashboard").then((r) => { setD(r); setError(""); }).catch((e) => setError(errorMessage(e)));
    api<Status>("/activity/status").then(setSt).catch(() => {});
  }, []);
  useEffect(() => { load(); const t = setInterval(() => setNow(Date.now()), 20_000); return () => clearInterval(t); }, [load]);
  useVeanio(load);
  // Une nouveauté dans le fil d'activité rafraîchit les chiffres sans recharger la page.
  const latest = activity?.[0]?.id;
  useEffect(() => { if (latest) load(); }, [latest, load]);

  const home: Home = { stats: d?.home?.stats ?? [], hidden: d?.home?.hidden ?? [], shortcuts: d?.home?.shortcuts ?? [] }, shows = (k: string) => !home.hidden.includes(k);
  const links = [...navFor(me).flatMap((g) => g.items), ...DEEP], shortcuts = home.shortcuts.map((h) => links.find((n) => n.href === h)).filter((n) => !!n);
  const tz = me.tenant.timezone, planity = !!me.tenant.complement?.enabled;
  const hour = parseInt(new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", hourCycle: "h23", timeZone: tz }).format(now), 10);   // « 18 h » → 18
  const share = async () => {
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) await navigator.share({ title: me.tenant.name, text: "Réservez votre rendez-vous en ligne :", url: me.public_url });
      else { await navigator.clipboard.writeText(me.public_url); toast("Lien de réservation copié"); }
    } catch { /* partage annulé */ }
  };
  const live = (d?.today ?? []).filter((b) => b.status !== "cancelled");
  const next = live.find((b) => b.status === "confirmed" && Date.parse(b.starts_at) > now), wait = next ? Math.max(1, Math.round((Date.parse(next.starts_at) - now) / 60_000)) : 0;
  // Rien d'autre aujourd'hui : le prochain rendez-vous, quel que soit le jour, reste sur le premier écran.
  const later = next ? undefined : d?.upcoming[0], soon = next ?? later, calls = d?.counts.to_answer ?? 0;
  const where = [soon?.location?.line, [soon?.location?.postal_code, soon?.location?.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const left = live.filter((b) => Date.parse(b.starts_at) > now).length;
  const line = !d ? "" : live.length === 0 ? "Rien de prévu aujourd'hui. Partagez votre lien pour remplir la journée."
    : next ? `${left === live.length ? `${live.length} rendez-vous aujourd'hui` : `Encore ${left} rendez-vous`}, le prochain dans ${span(wait)}.` : `Journée terminée : ${live.length} rendez-vous.`;

  return (
    <div className="space-y-6 md:space-y-8">
      {error && <Alert>{error}</Alert>}
      <section className="bureau-tete rounded-frame text-white shadow-float" aria-label="Aujourd'hui">
        <Bureau hour={hour} />
        <div className="px-5 pb-3 pt-6 md:px-8 md:pt-8">
          <h1 className="font-display text-3xl font-semibold tracking-tight md:text-[2.6rem]">{hour < 5 || hour >= 18 ? "Bonsoir" : "Bonjour"} {me.user.full_name.split(" ")[0]}</h1>
          <p className="mt-2 min-h-6 text-white/75 md:text-lg" aria-live="polite">{line}</p>
        </div>
        <div className={cx("px-1 md:px-4", d && live.length === 0 && "max-md:hidden")}>{d ? <DayThread tz={tz} now={now} stops={live.map((b) => ({ id: b.id, at: b.starts_at, name: b.first_name ?? "Client", what: b.service_name, done: b.status === "completed", missed: b.status === "no_show", href: b.source ? "/app/agenda" : bookingPath(b.id) }))} /> : <div className="h-[132px]" />}</div>
        <div className="mt-2 flex flex-col gap-3 border-t border-white/10 bg-white/[0.05] px-5 py-4 backdrop-blur-md md:flex-row md:items-center md:px-8">
          {soon ? (
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
              <p className="shrink-0 leading-tight">{!next && <span className="block text-sm text-white/65 first-letter:uppercase">{fmtDate(soon.starts_at, tz)}</span>}<span className="tabular text-2xl font-semibold">{fmtTime(soon.starts_at, tz)}</span></p>
              <p className="min-w-[min(100%,7.5rem)] flex-1 leading-tight"><Link href={soon.source ? "/app/agenda" : bookingPath(soon.id)} className="block py-1 font-medium break-words hover:underline">{person(soon)}</Link><span className="block truncate text-sm text-white/65">{soon.service_name}</span></p>
              {where && <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(where)}`} target="_blank" rel="noreferrer" aria-label={`Y aller : ${where}`} className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/12 hover:bg-white/20"><MapPin aria-hidden className="h-5 w-5" /></a>}
              {soon.phone && <a href={`tel:${soon.phone.replace(/\s/g, "")}`} aria-label={`Appeler ${person(soon)}`} className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/12 hover:bg-white/20"><Phone aria-hidden className="h-5 w-5" /></a>}
            </div>
          ) : <p className="flex-1 text-sm text-white/65">{d && live.length > 0 ? "Vous pouvez souffler." : "Votre lien de réservation est prêt à être partagé."}</p>}
          <div className="flex flex-wrap gap-2">
            <Link href="/app/agenda?nouveau=1" className="press sheen inline-flex min-h-11 min-w-fit flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-signal px-4 text-sm font-semibold md:flex-none"><CalendarPlus aria-hidden className="h-4 w-4" />Rendez-vous</Link>
            <button type="button" onClick={share} className="press inline-flex min-h-11 min-w-fit flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-control border border-white/20 px-4 text-sm font-medium hover:bg-white/10 md:flex-none"><Link2 aria-hidden className="h-4 w-4" />Mon lien</button>
          </div>
        </div>
        {soon && LANGUE === "fr" && !DEMO && me.role !== "employee" && <Unexpected today={!!next} when={next ? "aujourd'hui" : `le ${new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", timeZone: tz }).format(new Date(soon.starts_at))}`} />}
        {calls > 0 && <Link href="/app/messages" className="press-soft flex min-h-12 items-center gap-3 border-t border-white/10 px-5 py-2 text-sm md:px-8"><span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-signal" /><span className="flex-1 font-medium">{calls > 1 ? `${calls} personnes attendent une réponse` : "1 personne attend une réponse"}</span><ArrowRight aria-hidden className="h-4 w-4 text-white/65" /></Link>}
        {([[d?.follow?.owed, "a_regler", `On vous doit ${euros(d?.follow?.owed_cents ?? 0)}`], [d?.follow?.low, "carnets", (d?.follow?.low ?? 0) > 1 ? `${d?.follow?.low} carnets presque finis` : "1 carnet presque fini"]] as const).map(([n, k, text]) => !!n && (
          <Link key={k} href={`/app/clients?segment=${k}`} className="press-soft flex min-h-12 items-center gap-3 border-t border-white/10 px-5 py-2 text-sm md:px-8"><span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-white/50" /><span className="flex-1 font-medium">{text}</span><ArrowRight aria-hidden className="h-4 w-4 text-white/65" /></Link>))}
      </section>

      <OnboardingCard />
      {d && shows("prochains") && d.upcoming.length > 0 && <Card>
        <CardHeader title="Prochains rendez-vous" action={<More href="/app/agenda">Agenda</More>} />
        <ul className="-my-1 divide-y divide-line">{d.upcoming.slice(0, all ? 10 : 3).map((b) => <BookingRow key={b.id} b={b} tz={tz} />)}</ul>
        {d.upcoming.length > 3 && !all && <button type="button" onClick={() => setAll(true)} className="press -mb-2 mt-1 min-h-11 text-sm text-ink-muted underline underline-offset-2 hover:text-ink">Voir les suivants</button>}
      </Card>}
      {d?.gain && shows("gain") && <GainCard g={d.gain} tz={tz} onShare={share} />}

      {!DEMO && me.role !== "employee" && <PilotTeaser />}
      {shortcuts.length > 0 && (
        <nav aria-label="Mes raccourcis"><ul className="stagger grid grid-cols-3 gap-2.5 lg:grid-cols-6">{shortcuts.map(({ href, label, Icon }) => (
          <li key={href}><Link href={href} className="press-soft icon-live flex h-full min-h-20 flex-col items-center justify-center gap-2 rounded-card bg-surface px-2 py-3 text-center text-sm font-medium leading-tight shadow-card"><Icon aria-hidden className="h-5 w-5 text-signal-strong" strokeWidth={1.9} />{label}</Link></li>))}</ul></nav>)}

      {st && shows("services") && (
        <ul className="stagger -mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0" aria-label="État des services">
          {st.services.map((s) => (
            <li key={s.key} className="shrink-0"><Link href={s.href} className="press flex min-h-11 items-center gap-2.5 rounded-full bg-surface px-4 text-sm shadow-card">
              <span aria-hidden className={cx("h-2 w-2 rounded-full", s.state === "on" ? "bg-success" : s.state === "warn" ? "bg-danger" : "bg-line-strong")} /><span className="font-medium">{s.label}</span><span className={s.state === "warn" ? "text-danger" : "text-ink-muted"}>{s.text}</span></Link></li>))}
          <li className="shrink-0"><Link href="/app/parametres?onglet=absences" className="press flex min-h-11 items-center gap-2 rounded-full px-3 text-sm text-ink-muted hover:text-ink"><Palmtree aria-hidden className="h-4 w-4" />Bloquer une période</Link></li>
          <li className="shrink-0"><Link href="/app/promotions" className="press flex min-h-11 items-center gap-2 rounded-full px-3 text-sm text-ink-muted hover:text-ink"><Tag aria-hidden className="h-4 w-4" />Promotion</Link></li>
        </ul>
      )}

      {!d ? !error && <PageSkeleton cards={4} rows={3} /> : (
        <>
          <div className="stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
            {((home.stats.length ? home.stats : DEFAULT_STATS) as StatKey[]).filter((k) => STATS[k] && !(planity && STATS[k].form) && d.counts[k] !== undefined).map((k) => <Stat key={k} label={STATS[k].label} value={d.counts[k]} href={STATS[k].href} hot={STATS[k].hot && d.counts[k] > 0} />)}
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,21fr)_minmax(0,13fr)]">
            <div className="min-w-0 space-y-6">
              {st && shows("semaine") && <WeekBars week={st.week} tz={tz} now={now} />}
              {!planity && shows("demandes") && d.new_cases.length > 0 && (
                <Card>
                  <CardHeader title="Nouvelles demandes" action={<More href="/app/dossiers?status=new">Toutes</More>} />
                  <ul className="-my-2 divide-y divide-line">{d.new_cases.slice(0, 5).map((c) => (
                    <li key={c.id}><Link href={caseFilePath(c.id)} className="press-soft group -mx-2 flex items-center gap-3 rounded-control px-2 py-3 hover:bg-sunken/60"><span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.first_name} {c.last_name}</span><span className="block truncate text-sm text-ink-muted">{c.service_name}{c.summary && c.summary !== c.service_name && `, ${c.summary}`}</span></span><ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-1" /></Link></li>))}</ul>
                </Card>
              )}
            </div>
            <div className="min-w-0 space-y-6">
              {shows("activite") && <Card>
                <CardHeader title="Activité" action={activity && activity.length > 0 && <button type="button" onClick={openActivity} className="press -my-2 inline-flex min-h-10 items-center text-sm text-ink-muted underline underline-offset-2 hover:text-ink">Tout voir</button>} />
                {!activity ? <Skeleton className="h-40" /> : activity.length === 0 ? <p className="text-sm text-ink-muted">Les réservations, appels manqués, messages et avis s&apos;afficheront ici dès le premier.</p>
                  : <ul className="stagger -my-2">{activity.slice(0, 5).map((a) => <ActivityRow key={a.id} a={a} fresh={Date.parse(a.at) > seen} />)}</ul>}
              </Card>}
              {!planity && shows("formulaire") && <Funnel r={d.rates_30d} />}
            </div>
          </div>
          {d.home && <div className="text-center"><Button variant="ghost" icon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => setCustom(true)}>Personnaliser mon accueil</Button></div>}
        </>
      )}
      {custom && <Customize home={home} planity={planity} onClose={() => setCustom(false)} onSaved={(h) => { setCustom(false); setD((x) => x && { ...x, home: h }); window.scrollTo({ top: 0 }); }} />}
    </div>
  );
}

/** Le bureau du site, à la même heure que le pro : la lumière du jour, ou la ville la nuit. */
function Bureau({ hour }: { hour: number }) {
  const vue = hour >= 7 && hour < 18 ? "aube" : "tout";
  return (
    <picture aria-hidden>
      <source type="image/avif" srcSet={withBase(`/decor/bureau-${vue}.avif`)} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={withBase(`/decor/bureau-${vue}.webp`)} alt="" decoding="async" fetchPriority="high" />
    </picture>
  );
}

const More = ({ href, children }: { href: string; children: React.ReactNode }) => <Link href={href} className="press -my-2 inline-flex min-h-10 items-center text-sm text-ink-muted underline underline-offset-2 hover:text-ink">{children}</Link>;

function Stat({ label, value, href, hot }: { label: string; value: number; href?: string; hot?: boolean }) {
  const body = <><p className="tabular flex items-center gap-2 text-3xl font-semibold tracking-tight"><Count value={value} />{hot && <span aria-hidden className="pulse-ring h-2 w-2 rounded-full bg-signal" />}</p><p className="mt-1 text-sm text-ink-muted">{label}</p></>;
  const cls = "block h-full rounded-card bg-surface p-5 shadow-card";
  return href ? <Link href={href} className={cx(cls, "lift")}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** Les sept prochains jours, une barre par jour ; toucher un jour ouvre l'agenda dessus. */
function WeekBars({ week, tz, now }: { week: Status["week"]; tz: string; now: number }) {
  const days = Array.from({ length: 7 }, (_, i) => { const t = now + i * 86_400_000, day = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(t); return { day, count: week.find((w) => w.day === day)?.count ?? 0, name: i === 0 ? "auj." : abrege(new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: tz }).format(t)) }; });
  const max = Math.max(4, ...days.map((x) => x.count));
  return (
    <Card>
      <CardHeader title="Les sept prochains jours" action={<span className="tabular text-sm text-ink-muted">{days.reduce((s, x) => s + x.count, 0)} rendez-vous</span>} />
      <div className="grid grid-cols-7 gap-1.5 md:gap-3">{days.map((x, i) => (
        <Link key={x.day} href={`/app/agenda?jour=${x.day}`} aria-label={`${x.name} ${Number(x.day.slice(8))} : ${x.count} rendez-vous`} className="press group flex flex-col items-center gap-1.5 rounded-control py-1">
          <span className={cx("tabular text-sm font-semibold", x.count ? "text-ink" : "text-ink-subtle")}>{x.count}</span>
          <span className="flex h-20 w-full max-w-10 items-end overflow-hidden rounded-lg bg-sunken"><span className={cx("grow-y block w-full rounded-lg transition-colors", i === 0 ? "bg-signal" : "bg-line-strong group-hover:bg-ink")} style={{ height: `${(x.count / max) * 100}%`, animationDelay: `${i * 50}ms` }} /></span>
          <span className="text-xs text-ink-muted">{x.name}</span>
        </Link>))}</div>
    </Card>
  );
}

function Funnel({ r }: { r: Dashboard["rates_30d"] }) {
  if (r.sample_size < 5) return (
    <Card>
      <CardHeader title="Votre formulaire, 30 jours" action={<More href="/app/parcours">Détail</More>} />
      <p className="text-sm text-ink-muted">Pas encore assez de visites pour en tirer un chiffre. Les vrais taux apparaîtront ici après quelques clients.</p>
    </Card>
  );
  const rows = [["Vont jusqu'au rendez-vous", r.conversion], ["S'arrêtent en route", r.abandon], ["Ne viennent pas", r.no_show]] as const;
  return (
    <Card>
      <CardHeader title="Votre formulaire, 30 jours" action={<More href="/app/parcours">Détail</More>} />
      <ul className="space-y-4">{rows.map(([l, v], i) => (
        <li key={l}><div className="flex items-baseline justify-between gap-3 text-sm"><span className="text-ink-muted">{l}</span><span className="tabular font-semibold">{pct(v)}</span></div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken"><span className={cx("grow-x block h-full rounded-full", i === 0 ? "bg-success" : "bg-line-strong")} style={{ width: `${(v ?? 0) * 100}%` }} /></div></li>))}</ul>
      <p className="mt-4 text-xs text-ink-muted">{r.reliable ? `Calculé sur ${r.sample_size} parcours démarrés.` : `Seulement ${r.sample_size} parcours démarrés : ces taux sont indicatifs.`}</p>
    </Card>
  );
}
