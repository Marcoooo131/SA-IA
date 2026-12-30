import { Phone } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui";
import { bookingPath, caseFilePath } from "@/lib/routes";
import { BOOKING_STATUS, fmtDateTime, fmtTime } from "@/lib/format";

export type Row = { id: string; starts_at: string; ends_at?: string; status: string; case_file_id: string | null; service_name: string; first_name: string | null;
  last_name: string | null; phone: string | null; summary?: string | null; resource_name: string; resource_id?: string; resource_color?: string | null; source?: string; location?: { line?: string; postal_code?: string; city?: string } | null };
export type TeamMember = { id: string; name: string; color: string | null; is_active: boolean };

/** Un rendez-vous ; avec `team` et `onAssign`, un menu permet de l'attribuer à un autre collaborateur. */
export function BookingRow({ b, tz, timeOnly, team, onAssign, hideCase }: {
  b: Row; tz: string; timeOnly?: boolean; team?: TeamMember[]; onAssign?: (b: Row, resourceId: string) => void; hideCase?: boolean;
}) {
  const canAssign = !!team && team.length > 1 && !!onAssign && b.status === "confirmed" && !b.source && !!b.resource_id;
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <div className="flex min-w-0 items-start gap-2.5">
        <span aria-hidden className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: b.resource_color ?? "var(--color-line-strong)" }} />
        <div className="min-w-0">
          <p className="text-sm font-medium">{b.source ? <>{b.first_name} {b.last_name}</> : <Link className="hover:underline" href={bookingPath(b.id)}>{b.first_name} {b.last_name}</Link>}</p>
          <p className="text-sm first-letter:uppercase">{timeOnly ? fmtTime(b.starts_at, tz) : fmtDateTime(b.starts_at, tz)}</p>
          <p className="text-[13px] leading-snug text-ink-muted">{b.service_name}{!canAssign && `, avec ${b.resource_name}`}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {canAssign && (
          <select aria-label="Attribuer à" value={b.resource_id} onChange={(e) => onAssign!(b, e.target.value)}
            className="max-w-36 rounded-control border border-line bg-surface px-2 py-1 text-xs">
            {team!.filter((m) => m.is_active || m.id === b.resource_id).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        )}
        {b.status !== "confirmed" && <Badge>{BOOKING_STATUS[b.status]}</Badge>}
        {b.phone && b.status === "confirmed" && <a href={`tel:${b.phone.replace(/\s/g, "")}`} aria-label={`Appeler ${[b.first_name, b.last_name].filter(Boolean).join(" ") || "ce client"}`} className="press grid h-11 w-11 place-items-center rounded-full bg-sunken text-ink"><Phone aria-hidden className="h-[18px] w-[18px]" /></a>}
        {b.case_file_id && !hideCase && <Link className="inline-flex min-h-11 items-center px-1 text-xs underline" href={caseFilePath(b.case_file_id)}>Dossier</Link>}
      </div>
    </li>
  );
}
