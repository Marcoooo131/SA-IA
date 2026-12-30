"use client";
// Agenda du pro : jour, semaine, mois ou liste ; ajouter, déplacer, bloquer, et savoir à qui on a affaire.
import { ChevronLeft, ChevronRight, Plus, Search, Share2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useMe } from "@/components/AppShell";
import { BookingSheet, type Prefill } from "@/components/agenda/BookingSheet";
import { MoveSheet } from "@/components/agenda/MoveSheet";
import { NewSheet } from "@/components/agenda/NewSheet";
import { type Column, TimeGrid } from "@/components/agenda/TimeGrid";
import { FillSheet, SearchSheet, TimeOffSheet } from "@/components/agenda/Tools";
import { ListView, MonthView } from "@/components/agenda/Views";
import { Alert, Button, IconButton, Skeleton, cx, useToast } from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";
import { useVeanio } from "@/lib/veanio";
import { type Agenda, type Booking, type Service, type TimeOff, clientName, dayOf, hm, longDay, minutesOf, monday, monthName, plusDays, plusMonths, rangeLabel, shortDay, spanLabel, stats, withColors } from "@/lib/agenda";
import { euros } from "@/lib/format";

type View = "jour" | "semaine" | "mois" | "liste";
type Panel =
  | { kind: "booking"; b: Booking } | { kind: "new"; p: Prefill & { day: string; minutes: number; auto?: boolean } } | { kind: "off"; o: TimeOff }
  | { kind: "move"; b: Booking; target?: { day: string; minutes: number; resourceId?: string } } | { kind: "fill" } | { kind: "search" } | null;
const KEY = "veanio-agenda";
const VIEWS: { value: View; label: string }[] = [{ value: "jour", label: "Jour" }, { value: "semaine", label: "Semaine" }, { value: "mois", label: "Mois" }, { value: "liste", label: "Liste" }];

function useSmall() {
  const [small, setSmall] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(max-width: 767px)");
    const f = () => setSmall(m.matches);
    f(); m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return small;
}

/** On descend dans la liste : le bouton « + » s'écarte des prix, et revient dès qu'on remonte. */
function useAway() {
  useEffect(() => {
    let last = window.scrollY;
    const root = document.documentElement, on = () => { const y = window.scrollY; if (Math.abs(y - last) < 12) return; root.toggleAttribute("data-descend", y > last && y > 40); last = y; };
    window.addEventListener("scroll", on, { passive: true });
    return () => { window.removeEventListener("scroll", on); root.removeAttribute("data-descend"); };
  }, []);
}

export function AgendaView() {
  const me = useMe();
  const tz = me.tenant.timezone;
  const toast = useToast();
  const employee = me.role === "employee";
  const small = useSmall();
  const [now, setNow] = useState(() => new Date());
  const today = dayOf(now, tz);
  const [view, setViewState] = useState<View | null>(null);
  const [skipped, setSkipped] = useState<{ start: string; reason: string }[]>([]);   // répétition : les dates laissées de côté, et pourquoi
  const [day, setDay] = useState(today);
  const [who, setWho] = useState<string | null>(null);
  useAway();
  const [cancelled, setCancelled] = useState(false);
  const [data, setData] = useState<{ key: string; a: Agenda } | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [error, setError] = useState("");
  const [panel, setPanel] = useState<Panel>(null);

  // Vue préférée de cet appareil ; sur téléphone, la journée par défaut.
  useEffect(() => {
    let v: View | null = null;
    try { v = localStorage.getItem(KEY) as View | null; } catch { /* navigation privée */ }
    setViewState(v && VIEWS.some((x) => x.value === v) ? v : window.matchMedia("(max-width: 767px)").matches ? "jour" : "semaine");
    const q = new URLSearchParams(window.location.search);
    const d = q.get("jour");
    const start = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : dayOf(new Date(), tz);
    setDay(start);
    if (q.has("nouveau") && !employee) {
      const p = { day: start, minutes: nextQuarter(tz), auto: true }, key = q.get("client");
      if (!key) setPanel({ kind: "new", p });
      else api<{ first_name: string; last_name: string | null; phone: string | null; email: string | null }>(`/clients/detail?key=${encodeURIComponent(key)}`)
        .then((c) => setPanel({ kind: "new", p: { ...p, client: { key, name: [c.first_name, c.last_name].filter(Boolean).join(" "), phone: c.phone, email: c.email } } })).catch(() => setPanel({ kind: "new", p }));
    }
    const id = q.get("rdv");
    if (id) api<Booking>(`/agenda/bookings/${encodeURIComponent(id)}`).then((b) => { setDay(dayOf(b.starts_at, tz)); setPanel({ kind: "booking", b }); }).catch(() => {});
  }, [tz, employee]);
  const setView = (v: View) => { setViewState(v); try { localStorage.setItem(KEY, v); } catch { /* sans mémoire */ } };

  const days = useMemo(() => {
    if (view === "jour") return [day];
    if (view === "mois") {
      const first = monday(`${day.slice(0, 7)}-01`), last = plusDays(plusMonths(`${day.slice(0, 7)}-01`, 1), -1);
      const n = Math.ceil((Date.parse(last) - Date.parse(first)) / 86400000 + 1);
      return Array.from({ length: Math.ceil(n / 7) * 7 }, (_, i) => plusDays(first, i));
    }
    if (view === "semaine" && small) return [0, 1, 2].map((i) => plusDays(day, i));
    return Array.from({ length: 7 }, (_, i) => plusDays(monday(day), i));
  }, [view, day, small]);
  // En vue Jour, on charge la semaine : passer d'un jour à l'autre est immédiat.
  const load = useMemo(() => (view === "jour" ? [monday(day), plusDays(monday(day), 6)] : [days[0], days[days.length - 1]]), [view, day, days]);
  const range = `from=${load[0]}&to=${load[1]}`;

  const reload = useCallback(async () => {
    try { const a = await api<Agenda>(`/agenda?${range}`); setData({ key: range, a: withColors(a) }); setError(""); } catch (e) { setError(errorMessage(e)); }
  }, [range]);
  useEffect(() => { if (view) reload(); }, [reload, view]);
  useVeanio(reload);
  useEffect(() => { if (!employee) api<Service[]>("/settings/services").then(setServices).catch(() => {}); }, [employee]);
  // Les réservations en ligne apparaissent toutes seules.
  useEffect(() => {
    const tick = () => { if (document.visibilityState === "visible") { setNow(new Date()); reload(); } };
    const t = setInterval(tick, 60000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", tick); };
  }, [reload]);

  const a = data?.key === range ? data.a : null;
  // Une personne partie garde sa colonne tant qu'il lui reste des rendez-vous sur la période affichée.
  const people = a?.resources.filter((r) => r.is_active || a.bookings.some((b) => b.resource_id === r.id && b.status === "confirmed" && days.includes(dayOf(b.starts_at, tz)))) ?? [];
  const team = people.length > 1;
  const go = useCallback((n: number) => setDay((d) => (view === "jour" ? plusDays(d, n) : view === "mois" ? plusMonths(d, n) : plusDays(d, n * (view === "semaine" && small ? 3 : 7)))), [view, small]);
  const startNew = useCallback((d?: string, minutes?: number, resourceId?: string) => {
    const target = d ?? (view === "jour" ? day : today);
    setPanel({ kind: "new", p: { day: target, minutes: minutes ?? (target === today ? nextQuarter(tz) : 600), auto: minutes === undefined, resourceId: resourceId ?? who ?? undefined } });
  }, [view, day, today, tz, who]);

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (panel || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return;
      const k = e.key.toLowerCase();
      if (e.key === "ArrowLeft") go(-1); else if (e.key === "ArrowRight") go(1); else if (k === "a") setDay(today);
      else if (k === "j") setView("jour"); else if (k === "s") setView("semaine"); else if (k === "m") setView("mois"); else if (k === "l") setView("liste");
      else if (k === "n" && !employee) startNew(); else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [panel, go, today, employee, startNew]);

  const columns: Column[] = useMemo(() => {
    if (!a) return [];
    if (view === "jour") {
      const shown = who ? people.filter((r) => r.id === who) : people;
      const ext = !who && a.bookings.some((b) => b.external && dayOf(b.starts_at, tz) === day);
      const cols: Column[] = shown.length > 1 ? shown.map((r) => ({ id: r.id, day, resource: r, title: small && people.filter((x) => x.name.split(" ")[0] === r.name.split(" ")[0]).length === 1 ? r.name.split(" ")[0] : r.name, sub: r.is_active ? undefined : "à confier" }))
        : [{ id: day, day, resource: shown[0] && !ext ? shown[0] : null, title: longDay(day) }];
      return ext && shown.length > 1 ? [...cols, { id: "ext", day, resource: null, external: true, title: me.tenant.complement?.provider ?? "Import" }] : cols;
    }
    return days.map((d) => ({ id: d, day: d, resource: who ? people.find((r) => r.id === who) ?? null : null, title: `${shortDay(d)} ${Number(d.slice(8))}`, sub: people.some((r) => (!who || r.id === who) && r.special?.some((s) => s.day === d)) ? "horaires exceptionnels" : a.holidays.includes(d) ? "férié" : undefined }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a, view, day, days, who, tz]);
  const gridColumns = columns.map((c) => (view === "semaine" && c.resource ? { ...c, resource: { ...c.resource, color: null } } : c));

  const resize = async (b: Booking, minutes: number) => {
    const call = (force: boolean) => api(`/agenda/bookings/${b.id}`, { method: "PATCH", body: { duration_min: minutes, notify: false, force } });
    try { await call(false); toast(`${clientName(b)} : ${spanLabel(minutes)}`); } catch (e) {
      if (e instanceof ApiError && e.extra.forceable) { if (window.confirm(`${e.message} Garder cette durée quand même ?`)) { try { await call(true); } catch (x) { toast(errorMessage(x), "error"); } } } else toast(errorMessage(e), "error");
    }
    reload();
  };
  const title = view === "mois" ? monthName(day) : small && view === "jour" ? fmtDay(day) : rangeLabel(days[0], days[days.length - 1]);
  const sum = a && view !== "mois" ? stats(a, days, tz, who) : a ? stats(a, days.filter((d) => d.slice(0, 7) === day.slice(0, 7)), tz, who) : null;
  const next = a?.bookings.filter((b) => b.status === "confirmed" && Date.parse(b.starts_at) > now.getTime() && dayOf(b.starts_at, tz) === today && (!who || b.resource_id === who))[0];
  const free = sum ? sum.open - sum.booked : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
        <h1 className="order-1 mr-auto text-lg font-semibold tracking-tight first-letter:uppercase max-md:w-0 max-md:min-w-0 max-md:flex-1 max-md:leading-tight max-md:text-base md:text-2xl">{title}</h1>
        <div className="order-2 flex shrink-0 items-center">
          <IconButton label="Précédent" onClick={() => go(-1)}><ChevronLeft className="h-5 w-5" /></IconButton>
          <Button size="sm" variant="secondary" disabled={days.includes(today) && view !== "mois"} onClick={() => setDay(today)}>Aujourd&apos;hui</Button>
          <IconButton label="Suivant" onClick={() => go(1)}><ChevronRight className="h-5 w-5" /></IconButton>
        </div>
        <div className="order-3 flex w-full flex-wrap items-center gap-2 md:w-auto md:flex-nowrap">
          <div role="group" aria-label="Affichage" className="flex flex-1 rounded-control bg-sunken p-0.5 md:flex-none">
            {VIEWS.map((v) => <button key={v.value} type="button" aria-pressed={view === v.value} onClick={() => setView(v.value)}
              className={cx("press min-h-10 flex-1 whitespace-nowrap rounded-lg px-2.5 text-sm font-medium md:min-h-9 md:flex-none", view === v.value ? "bg-surface text-ink shadow-sm" : "text-ink-muted hover:text-ink")}>{v.value === "semaine" && small ? "3 jours" : v.label}</button>)}
          </div>
          {!employee && <IconButton label="Retrouver un rendez-vous" onClick={() => setPanel({ kind: "search" })}><Search className="h-5 w-5" /></IconButton>}
          {!employee && <Button className="max-md:hidden" icon={<Plus className="h-4 w-4" />} onClick={() => startNew()}>Rendez-vous</Button>}
        </div>
      </div>

      {small && view === "jour" && (
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: 7 }, (_, i) => plusDays(monday(day), i)).map((d) => {
            const s = a ? stats(a, [d], tz, who) : null;
            return (
              <button key={d} type="button" onClick={() => setDay(d)} aria-pressed={d === day} aria-label={`${longDay(d)}${s ? `, ${s.count} rendez-vous` : ""}`}
                className={cx("flex flex-col items-center rounded-control pb-1.5 pt-1 text-xs", d === day ? "bg-ink text-white" : "text-ink-muted active:bg-sunken", s && s.open === 0 && s.count === 0 && d !== day && "opacity-75")}>
                <span>{shortDay(d)}</span><span className={cx("tabular text-lg font-semibold", d !== day && (d === today ? "text-signal-strong" : "text-ink"))}>{Number(d.slice(8))}</span>
                <span aria-hidden className={cx("mt-0.5 h-1 w-7 overflow-hidden rounded-full", d === day ? "bg-white/25" : "bg-sunken")}><span className="block h-full rounded-full bg-signal" style={{ width: `${s?.fill ?? 0}%` }} /></span>
              </button>
            );
          })}
        </div>
      )}

      {team && (
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Collaborateur">
          {[{ id: null as string | null, name: "Toute l'équipe", color: null as string | null }, ...people].map((m) => (
            <button key={m.id ?? "tous"} type="button" onClick={() => setWho(m.id)} aria-pressed={who === m.id}
              className={cx("press flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm", who === m.id ? "border-ink bg-ink text-white" : "border-line bg-surface")}>
              {m.color && <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />}{m.name}
            </button>
          ))}
        </div>
      )}

      {error && <Alert>{error}</Alert>}
      {skipped.length > 0 && <Alert kind="warning">
        <p className="font-medium">{skipped.length > 1 ? `${skipped.length} dates n'ont pas été ajoutées` : "Une date n'a pas été ajoutée"}</p>
        <ul className="mt-1">{skipped.map((x) => <li key={x.start}><span className="inline-block first-letter:uppercase">{longDay(dayOf(x.start, tz))}</span> : {x.reason}</li>)}</ul>
        <button type="button" className="mt-1 min-h-11 font-semibold underline underline-offset-2" onClick={() => setSkipped([])}>J&apos;ai compris</button>
      </Alert>}
      {!a || !view ? !error && <Skeleton className="h-96" /> : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm md:gap-x-6">
            <span><strong className="tabular font-semibold">{sum!.count}</strong> rendez-vous</span>
            {!employee && sum!.priced && <span><strong className="tabular font-semibold">{euros(sum!.revenue)}</strong> prévus</span>}
            {sum!.fill !== null && <span className="flex items-center gap-2"><span aria-hidden className="h-1.5 w-16 overflow-hidden rounded-full bg-sunken max-md:hidden"><span className="block h-full rounded-full bg-signal" style={{ width: `${sum!.fill}%` }} /></span>rempli à <strong className="tabular font-semibold">{sum!.fill} %</strong></span>}
            {next && days.includes(today) && view !== "mois" && <button type="button" className="py-2 underline decoration-line-strong underline-offset-4 md:py-0" onClick={() => setPanel({ kind: "booking", b: next })}>Prochain : {clientName(next)} à {hm(minutesOf(next.starts_at, tz))}</button>}
            {view === "liste" && <label className="flex items-center gap-2 text-ink-muted"><input type="checkbox" className="h-4 w-4 accent-[var(--color-ink)]" checked={cancelled} onChange={(e) => setCancelled(e.target.checked)} />Voir les annulés</label>}
            {!employee && !me.tenant.complement?.enabled && free >= 30 && days[days.length - 1] >= today && view !== "mois" && (
              <button type="button" className="inline-flex items-center gap-1.5 py-2 font-medium text-signal-strong md:ml-auto md:py-0" onClick={() => setPanel({ kind: "fill" })}><Share2 aria-hidden className="h-4 w-4" />Remplir mes créneaux libres</button>
            )}
          </div>

          {view === "mois" ? <MonthView data={a} days={days} month={day} today={today} tz={tz} who={who} onDay={(d) => { setDay(d); setView("jour"); }} />
            : view === "liste" ? <ListView data={a} days={days} today={today} tz={tz} who={who} cancelled={cancelled} onOpen={(b) => setPanel({ kind: "booking", b })} />
              : <TimeGrid data={a} columns={gridColumns} tz={tz} today={today} now={now} editable={!employee}
                  onOpen={(b) => setPanel({ kind: "booking", b })} onAdd={startNew} onTimeOff={async (o) => { if (!o.booking_id || employee) return setPanel({ kind: "off", o }); try { setPanel({ kind: "booking", b: await api<Booking>(`/agenda/bookings/${o.booking_id}`) }); } catch { setPanel({ kind: "off", o }); } }} onResize={resize}
                  onMove={(b, d, minutes, resourceId) => setPanel({ kind: "move", b, target: { day: d, minutes, resourceId } })} />}
          {!employee && !small && (view === "semaine" || view === "jour") && <p className="text-xs text-ink-muted">Cliquez sur un vide pour ajouter, glissez un rendez-vous pour le déplacer, tirez son bord bas pour l&apos;allonger.</p>}
        </>
      )}
      {!employee && small && <><div className="h-16" />{createPortal(<button type="button" onClick={() => startNew()} aria-label="Nouveau rendez-vous" className="fab press pop grid h-14 w-14 place-items-center rounded-full bg-ink text-white shadow-float"><Plus className="h-6 w-6" /></button>, document.querySelector(".espace") ?? document.body)}</>}

      {panel?.kind === "booking" && <BookingSheet key={panel.b.id} booking={panel.b} team={team} resources={a?.resources ?? []} onClose={() => setPanel(null)} onChanged={reload}
        onMove={(b) => setPanel({ kind: "move", b })}
        onRebook={(p) => { const d = p.day! > today ? p.day! : today; setPanel({ kind: "new", p: { ...p, day: plusDays(p.day!, Math.max(28, 7 * Math.ceil((Date.parse(d) - Date.parse(p.day!)) / 604800000 + 1))), minutes: p.minutes! } }); }} />}
      {panel?.kind === "new" && a && services.length > 0 && <NewSheet key={JSON.stringify(panel.p)} prefill={panel.p} services={services} resources={a?.resources ?? []} onClose={() => setPanel(null)}
        onCreated={async (r) => {
          setSkipped(r.skipped);
          toast(r.created.length > 1 ? `${r.created.length} rendez-vous ajoutés.` : r.emailed ? "Rendez-vous ajouté, client prévenu." : "Rendez-vous ajouté.");
          reload();
          try { const b = await api<Booking>(`/agenda/bookings/${r.created[0].id}`); setDay(dayOf(b.starts_at, tz)); setPanel({ kind: "booking", b }); } catch { setPanel(null); }
        }} onBlocked={() => { toast("Période bloquée."); setPanel(null); reload(); }} />}
      {panel?.kind === "move" && <MoveSheet booking={panel.b} target={panel.target} resources={a?.resources ?? []} onClose={() => setPanel(null)} onMoved={() => { setPanel(null); reload(); }} />}
      {panel?.kind === "off" && <TimeOffSheet off={panel.o} resources={a?.resources ?? []} editable={!employee} onClose={() => setPanel(null)} onRemoved={() => { toast("Période débloquée."); setPanel(null); reload(); }} />}
      {panel?.kind === "fill" && <FillSheet from={days[0] > today ? days[0] : today} services={services} onClose={() => setPanel(null)} />}
      {panel?.kind === "search" && <SearchSheet onClose={() => setPanel(null)} onPick={(b) => { setDay(dayOf(b.starts_at, tz)); setPanel({ kind: "booking", b }); }} />}
    </div>
  );
}

/** « Mer. 30 déc. » : une seule ligne sur téléphone, les flèches ne bougent pas d'un jour à l'autre. */
function fmtDay(d: string) { return new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`)); }

/** Prochain quart d'heure, dans l'heure de l'entreprise. */
function nextQuarter(tz: string) { return Math.min(1425, Math.ceil(minutesOf(new Date(), tz) / 15) * 15); }
