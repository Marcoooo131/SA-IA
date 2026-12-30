"use client";
import { ChevronRight, MessageSquare, Phone } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { useMe } from "@/components/AppShell";
import { type Row } from "@/components/BookingRow";
import { Badge, cx } from "@/components/ui";
import { abrege, BOOKING_STATUS, fmtTime } from "@/lib/format";
import { bookingPath } from "@/lib/routes";

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-line stagger overflow-hidden rounded-card bg-surface shadow-card">{children}</ul>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-card border border-dashed border-line px-4 py-6 text-center text-sm text-ink-muted">{children}</p>;
}

/** Boutons d'appel et de SMS, assez grands pour le pouce. */
export function ContactButtons({ phone }: { phone: string | null }) {
  if (!phone) return null;
  const tel = phone.replace(/\s/g, "");
  const cls = "press flex h-11 w-11 items-center justify-center rounded-full";
  return (
    <span className="flex shrink-0 gap-2">
      <a href={`sms:${tel}`} aria-label={`Envoyer un SMS au ${phone}`} className={cx(cls, "bg-sunken text-ink")}><MessageSquare aria-hidden className="h-4 w-4" /></a>
      <a href={`tel:${tel}`} aria-label={`Appeler le ${phone}`} className={cx(cls, "bg-ink text-white")}><Phone aria-hidden className="h-4 w-4" /></a>
    </span>
  );
}

/** Un rendez-vous : l'heure en grand, le client, la prestation, puis appeler ou écrire. */
export function BookingItem({ b, tz, withDate }: { b: Row; tz: string; withDate?: boolean }) {
  const me = useMe();
  const name = [b.first_name, b.last_name].filter(Boolean).join(" ") || "Client";
  const employee = me.role === "employee";
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="w-14 shrink-0">
        {withDate && <span className="block text-[11px] font-medium text-ink-muted first-letter:uppercase">{abrege(new Date(b.starts_at).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", timeZone: tz }))}</span>}
        <span className="block text-base font-semibold tabular-nums text-ink">{fmtTime(b.starts_at, tz)}</span>
      </span>
      <span className="min-w-0 flex-1">
        {b.case_file_id
          ? <Link href={bookingPath(b.id)} className="block truncate text-sm font-medium text-ink">{name}</Link>
          : <span className="block truncate text-sm font-medium text-ink">{name}</span>}
        <span className="flex items-center gap-1.5 truncate text-xs text-ink-muted">
          {!employee && b.resource_color && <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: b.resource_color }} />}
          {b.service_name}{!employee && b.resource_name ? ` · ${b.resource_name}` : ""}
        </span>
        {b.status !== "confirmed" && <span className="mt-1 inline-block"><Badge>{BOOKING_STATUS[b.status] ?? b.status}</Badge></span>}
      </span>
      <ContactButtons phone={b.phone} />
    </li>
  );
}

export function LinkItem({ href, icon, title, text, external }: { href: string; icon: ReactNode; title: string; text?: string; external?: boolean }) {
  const inner = (
    <>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sunken text-ink">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-ink">{title}</span>
        {text && <span className="block truncate text-xs text-ink-muted">{text}</span>}
      </span>
      <ChevronRight aria-hidden className="h-4 w-4 text-ink-subtle" />
    </>
  );
  const cls = "press-soft icon-live flex min-h-14 items-center gap-3 px-4 py-3 active:bg-sunken";
  return <li>{external ? <a href={href} target="_blank" rel="noreferrer" className={cls}>{inner}</a> : <Link href={href} className={cls}>{inner}</Link>}</li>;
}
