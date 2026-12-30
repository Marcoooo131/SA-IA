"use client";
// Grille horaire : une colonne par jour (semaine) ou par personne (jour en équipe).
// Souris : cliquer un vide pour ajouter, glisser pour déplacer, tirer le bas pour allonger. Doigt : toucher ouvre la fiche.
import { Check, CircleAlert, Euro, Heart, Sparkles, Star, StickyNote } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cx } from "@/components/ui";
import { type Agenda, type Booking, type Resource, type Span, type TimeOff, clientName, clientTags, clip, colorOf, dayOf, hm, lanes, minutesOf, openSpans, serviceTitle, shortDay, subtract } from "@/lib/agenda";

export type Column = { id: string; day: string; resource: Resource | null; external?: boolean; title: string; sub?: string };
type Drag = { b: Booking; mode: "move" | "resize"; col: number; start: number; end: number; grab: number; x: number; y: number; on: boolean };
const SNAP = 15;

export function TimeGrid({ data, columns, tz, today, now, onOpen, onAdd, onMove, onResize, onTimeOff, editable }: {
  data: Agenda; columns: Column[]; tz: string; today: string; now: Date; editable: boolean;
  onOpen: (b: Booking) => void; onAdd: (day: string, minutes: number, resourceId?: string) => void;
  onMove: (b: Booking, day: string, minutes: number, resourceId?: string) => void; onResize: (b: Booking, minutes: number) => void; onTimeOff: (o: TimeOff) => void;
}) {
  const body = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const moved = useRef(false);
  const [hover, setHover] = useState<{ col: number; at: number } | null>(null);
  const PX = 1.15;   // pixels par minute

  const cols = useMemo(() => columns.map((c) => {
    const rows = data.bookings.filter((b) => b.status !== "cancelled" && dayOf(b.starts_at, tz) === c.day
      && (c.external ? b.external : c.resource ? b.resource_id === c.resource.id : true));
    const people = c.resource ? [c.resource] : data.resources.filter((r) => r.is_active);
    const offs = data.time_off.filter((o) => (c.resource ? !o.resource_id || o.resource_id === c.resource.id : true))
      .map((o) => ({ o, span: clip(o.starts_at, o.ends_at, c.day, tz) })).filter((x): x is { o: TimeOff; span: Span } => !!x.span)
      // Toute l'équipe dans une colonne : l'absence de Karim est une fine bande à son nom, pas une journée fermée.
      .map((x) => ({ ...x, one: !c.resource && people.length > 1 && x.o.resource_id ? data.resources.find((r) => r.id === x.o.resource_id)?.name ?? null : null }))
      .filter((x) => !(x.one && x.o.booking_id));
    // Ouvert dès qu'une des personnes affichées travaille.
    const open = people.flatMap((r) => openSpans(r, c.day, data.holidays));
    return { ...c, open, closed: c.external ? [] : subtract([[0, 1440]], open), offs,
      events: lanes(rows.map((b) => ({ b, span: clip(b.starts_at, b.ends_at, c.day, tz) ?? ([0, 30] as Span) }))) };
  }), [columns, data, tz]);

  const [from, to] = useMemo(() => {
    const all = cols.flatMap((c) => [...c.open, ...c.events.map((e) => e.span)]);
    const a = all.length ? Math.min(...all.map((s) => s[0])) : 540, b = all.length ? Math.max(...all.map((s) => s[1])) : 1080;
    return [Math.max(0, Math.floor(Math.min(a, 540) / 60) * 60 - 0), Math.min(1440, Math.ceil(Math.max(b, 1080) / 60) * 60 + 30)];
  }, [cols]);
  const y = (min: number) => (min - from) * PX;
  const hours = Array.from({ length: Math.ceil((to - from) / 60) }, (_, i) => from + i * 60);
  const nowMin = minutesOf(now, tz);
  const showNow = columns.some((c) => c.day === today) && nowMin >= from && nowMin <= to;

  // À l'ouverture, on arrive sur l'heure qu'il est (ou le premier rendez-vous).
  const first = columns[0]?.id;
  useEffect(() => {
    const s = scroller.current;
    if (!s || s.scrollHeight <= s.clientHeight) return;
    s.scrollTop = Math.max(0, (showNow ? y(nowMin) : 0) - s.clientHeight / 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first]);

  const at = (clientX: number, clientY: number) => {
    const box = body.current!.getBoundingClientRect();
    const w = box.width / columns.length;
    return { col: Math.min(columns.length - 1, Math.max(0, Math.floor((clientX - box.left) / w))), min: from + (clientY - box.top) / PX };
  };
  const snap = (m: number) => Math.round(m / SNAP) * SNAP;

  useEffect(() => {
    if (!drag) return;
    const update = (d: Drag | null) => { dragRef.current = d; setDrag(d); };
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
      moved.current = true;
      const p = at(e.clientX, e.clientY);
      if (d.mode === "resize") { update({ ...d, on: true, end: Math.min(1440, Math.max(d.start + SNAP, snap(p.min))) }); return; }
      const len = d.end - d.start;
      const start = Math.min(1440 - len, Math.max(0, snap(p.min - d.grab)));
      update({ ...d, on: true, col: columns[p.col].external ? d.col : p.col, start, end: start + len });
    };
    const up = () => {
      const d = dragRef.current;
      update(null);
      if (!d?.on) return;
      setTimeout(() => { moved.current = false; }, 0);
      const c = columns[d.col];
      if (d.mode === "resize") onResize(d.b, d.end - d.start);
      else if (d.start !== minutesOf(d.b.starts_at, tz) || c.day !== dayOf(d.b.starts_at, tz) || (c.resource && c.resource.id !== d.b.resource_id)) onMove(d.b, c.day, d.start, c.resource?.id);
    };
    const cancel = (e: KeyboardEvent) => { if (e.key === "Escape") update(null); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("keydown", cancel);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("keydown", cancel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!drag, columns]);

  const grab = (e: React.PointerEvent, b: Booking, span: Span, col: number, mode: Drag["mode"]) => {
    if (!editable || e.pointerType !== "mouse" || e.button !== 0 || b.status !== "confirmed" || b.external) return;
    e.stopPropagation(); e.preventDefault();
    const d: Drag = { b, mode, col, start: span[0], end: span[1], grab: at(e.clientX, e.clientY).min - span[0], x: e.clientX, y: e.clientY, on: false };
    dragRef.current = d; setDrag(d); setHover(null);
  };

  const template = { gridTemplateColumns: `repeat(${columns.length}, minmax(${columns.length > 3 ? (columns[0]?.resource ? 62 : 104) : 88}px, 1fr))` };
  return (
    <div ref={scroller} className="overflow-auto rounded-card bg-surface shadow-card md:max-h-[calc(100dvh-13rem)]" role="region" aria-label="Grille de l'agenda">
      <div className="min-w-fit">
        <div className="sticky top-0 z-20 flex border-b border-line bg-surface">
          <div className="sticky left-0 z-10 w-12 shrink-0 bg-surface" />
          <div className="grid flex-1" style={template}>
            {columns.map((c) => (
              <div key={c.id} className="border-l border-line px-2 py-2 text-center">
                <p className={cx("flex items-center justify-center gap-1.5 truncate text-sm font-semibold", c.day === today && !c.resource && "text-signal-strong")}>
                  {c.resource?.color && <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.resource.color }} />}
                  <span className="truncate first-letter:uppercase">{c.title}</span>
                </p>
                {c.sub && <p className="truncate text-xs text-ink-muted">{c.sub}</p>}
              </div>
            ))}
          </div>
        </div>
        <div className="flex">
          <div className="sticky left-0 z-10 w-12 shrink-0 bg-surface" style={{ height: (to - from) * PX }} aria-hidden>
            {hours.map((h, i) => !(showNow && Math.abs(h - nowMin) < 14) && <span key={h} className="tabular absolute right-2 text-xs text-ink-subtle" style={{ top: i === 0 ? 2 : y(h) - 8 }}>{Math.floor(h / 60)} h</span>)}
            {showNow && <span className="tabular absolute right-0.5 z-10 rounded bg-signal-strong px-1 text-[11px] font-semibold text-white" style={{ top: y(nowMin) - 8 }}>{hm(nowMin)}</span>}
          </div>
          <div ref={body} className="relative grid flex-1" style={{ ...template, height: (to - from) * PX }}>
            {cols.map((c, ci) => (
              <div key={c.id} className={cx("relative border-l border-line", editable && !c.external && "cursor-cell")}
                onMouseMove={(e) => { if (!editable || c.external || drag || e.target !== e.currentTarget) { if (hover) setHover(null); return; } setHover({ col: ci, at: Math.floor(at(e.clientX, e.clientY).min / SNAP) * SNAP }); }}
                onMouseLeave={() => setHover(null)}
                onClick={(e) => { if (!editable || c.external || moved.current || e.target !== e.currentTarget) return; onAdd(c.day, Math.floor(at(e.clientX, e.clientY).min / SNAP) * SNAP, c.resource?.id); }}>
                {c.closed.map(([a, b]) => { const s = Math.max(a, from), e = Math.min(b, to); return e > s && <div key={a} aria-hidden className="agenda-closed pointer-events-none absolute inset-x-0" style={{ top: y(s), height: (e - s) * PX }} />; })}
                {hours.map((h) => <div key={h} aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-line" style={{ top: y(h) }} />)}
                {hours.map((h) => <div key={`d${h}`} aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dotted border-line" style={{ top: y(h + 30) }} />)}
                {c.offs.map(({ o, one, span: [a, b] }, i) => { const s = Math.max(a, from), e = Math.min(b, to); return e > s && (
                  <button key={o.id} type="button" onClick={() => onTimeOff(o)} aria-label={one ? `${one} : ${o.reason || "absence"}` : undefined} className={cx("absolute flex items-start overflow-hidden rounded-control text-left text-xs font-medium", !o.booking_id && "text-ink-muted", one ? "z-[1] w-max max-w-[calc(100%-4px)] border-l-4 border-line-strong bg-sunken px-1.5 py-1" : o.booking_id ? "inset-x-0.5 border border-line-strong bg-surface p-1.5 text-ink" : "agenda-off inset-x-0.5 p-1")}
                    style={one ? { top: y(s) + 1 + 26 * c.offs.slice(0, i).filter((x) => x.one && x.span[0] === a).length, left: 2 } : { top: y(s) + 1, height: (e - s) * PX - 2 }}>
                    <span className="truncate rounded bg-surface/85 px-1">{one ? `${one.split(" ")[0]} : ${o.reason || "absence"}` : o.reason || "Bloqué"}</span>
                  </button>); })}
                {hover?.col === ci && <div aria-hidden className="pointer-events-none absolute inset-x-1 rounded-control border border-dashed border-ink/40 bg-surface/80 px-1.5 text-xs font-medium text-ink-muted" style={{ top: y(hover.at), height: 30 * PX }}>+ {hm(hover.at)}</div>}
                {c.events.map(({ b, span, lane, of }) => (
                  <Event key={b.id} b={b} color={colorOf(b, data)} tz={tz} top={y(span[0])} height={Math.max(22, (span[1] - span[0]) * PX - 2)} left={(100 * lane) / of} width={100 / of}
                    dragging={!!drag?.on && drag.b.id === b.id} movable={editable && b.status === "confirmed" && !b.external} who={!c.resource && data.resources.length > 1 ? [b.resource_name, ...(b.people ?? []).map((x) => x.name)].map((x, _, l) => (l.length > 1 ? x.split(" ")[0] : x)).join(" + ") : null}
                    onOpen={() => { if (!moved.current) onOpen(b); moved.current = false; }}
                    onGrab={(e) => grab(e, b, span, ci, "move")} onResize={(e) => grab(e, b, span, ci, "resize")} />
                ))}
              </div>
            ))}
            {showNow && columns.map((c, i) => c.day === today && <div key={`n${c.id}`} aria-hidden className="pointer-events-none absolute z-10 h-0.5 bg-signal-strong" style={{ top: y(nowMin), left: `${(100 * i) / columns.length}%`, width: `${100 / columns.length}%` }} />)}
            {drag?.on && (
              <div aria-hidden className="agenda-ghost pointer-events-none absolute z-20 rounded-control px-2 py-1 text-xs font-semibold"
                style={{ ["--c" as string]: colorOf(drag.b, data), top: y(drag.start), height: (drag.end - drag.start) * PX, left: `calc(${(100 * drag.col) / columns.length}% + 3px)`, width: `calc(${100 / columns.length}% - 6px)` }}>
                {hm(drag.start)} – {hm(drag.end)}<span className="block truncate font-normal">{clientName(drag.b)}{columns.length > 1 && !columns[drag.col].resource ? ` · ${shortDay(columns[drag.col].day)}` : ""}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const ICON = { favorite: Heart, loyal: Star, new: Sparkles, no_show: CircleAlert, deposit: Euro } as const;

function Event({ b, color, tz, top, height, left, width, dragging, movable, who, onOpen, onGrab, onResize }: {
  b: Booking; color: string; tz: string; top: number; height: number; left: number; width: number; dragging: boolean; movable: boolean; who: string | null;
  onOpen: () => void; onGrab: (e: React.PointerEvent) => void; onResize: (e: React.PointerEvent) => void;
}) {
  const tags = clientTags(b).filter((t) => t.key in ICON);
  const time = `${hm(minutesOf(b.starts_at, tz))}`;
  const off = b.status === "no_show";
  return (
    <div className="agenda-event absolute overflow-hidden rounded-control" data-status={b.status} data-dragging={dragging || undefined}
      style={{ ["--c" as string]: color, top: top + 1, height, left: `calc(${left}% + 2px)`, width: `calc(${width}% - 4px)` }}>
      <button type="button" onClick={onOpen} onPointerDown={onGrab} className={cx("flex h-full w-full flex-col items-stretch justify-start overflow-hidden px-1.5 text-left [&>span]:shrink-0", height < 58 ? "py-[3px] [&_span]:!leading-[1.15]" : "py-1 leading-tight", movable && "md:cursor-grab")}
        aria-label={`${time}, ${clientName(b)}, ${serviceTitle(b)}${tags.length ? `, ${tags.map((t) => t.label).join(", ")}` : ""}`}>
        <span className="flex items-center gap-1 text-xs font-semibold">
          <span className="tabular shrink-0">{time}</span>
          {height < 34 && <span className={cx("truncate font-medium", off && "line-through")}>{clientName(b)}<span className="text-ink-muted">, {serviceTitle(b)}</span></span>}
          <span className="ml-auto flex shrink-0 items-center gap-0.5 text-ink-muted">
            {b.status === "completed" && <Check aria-hidden className="h-3.5 w-3.5 text-success" />}
            {b.note && <StickyNote aria-hidden className="h-3 w-3" />}
            {tags.slice(0, 2).map((t) => { const I = ICON[t.key as keyof typeof ICON]; return <I key={t.key} aria-hidden className={cx("h-3 w-3", t.key === "no_show" ? "text-warning" : t.key === "new" ? "text-info" : t.key === "deposit" ? "text-success" : "fill-signal text-signal")} />; })}
          </span>
        </span>
        {height >= 34 && <span className={cx("block truncate text-[13px] font-medium", off && "text-ink-muted line-through")}>{clientName(b)}</span>}
        {height >= 46 && <span className="block truncate text-xs text-ink-muted">{off ? "Absent" : serviceTitle(b)}{who && ` · ${who}`}</span>}
        {height >= 78 && b.note && <span className="mt-0.5 line-clamp-2 text-xs italic text-ink-muted">{b.note}</span>}
      </button>
      {movable && height >= 34 && <span aria-hidden onPointerDown={onResize} className="absolute inset-x-0 bottom-0 hidden h-1.5 cursor-ns-resize md:block" />}
    </div>
  );
}
