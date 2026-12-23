"use client";
import { Gift, PhoneMissed, Share2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { type Row } from "@/components/BookingRow";
import { BookingItem, Empty, List, Section } from "@/components/mobile/parts";
import { Alert, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { caseFilePath } from "@/lib/routes";
import { PageSkeleton } from "@/components/motion";

type Dashboard = {
  today: Row[]; upcoming: Row[];
  new_cases: { id: string; created_at: string; first_name: string; last_name: string | null; service_name: string }[];
  counts: Record<string, number>;
};

export default function MobileHome() {
  const me = useMe();
  const toast = useToast();
  const [d, setD] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<Dashboard>("/dashboard").then(setD).catch((e) => setError(errorMessage(e))); }, []);
  const tz = me.tenant.timezone;
  const first = me.user.full_name.split(" ")[0] || me.tenant.name;

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: me.tenant.name, text: "Réservez votre rendez-vous en ligne :", url: me.public_url });
      else { await navigator.clipboard.writeText(me.public_url); toast("Lien copié"); }
    } catch { /* partage annulé */ }
  };
  const action = "press flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-card bg-surface px-2 py-3 shadow-card text-xs font-medium text-ink active:bg-sunken";

  return (
    <div className="space-y-6">
      <div>
        <p className="font-display text-3xl font-semibold tracking-tight text-ink">Bonjour {first}</p>
        <p className="text-sm text-ink-muted">{me.tenant.name}</p>
      </div>

      {me.role !== "employee" && <div className="grid grid-cols-3 gap-2">
        <button type="button" onClick={share} className={action}><Share2 aria-hidden className="h-5 w-5" />Partager ma page</button>
        <Link href="/app/fidelite" className={action}><Gift aria-hidden className="h-5 w-5" />Fidélité</Link>
        <Link href="/app/appels" className={action}><PhoneMissed aria-hidden className="h-5 w-5" />Appels manqués</Link>
      </div>}

      {error && <Alert>{error}</Alert>}
      {!d ? <PageSkeleton rows={3} /> : (
        <>
          <Section title={`Aujourd'hui · ${d.today.length} rendez-vous`} action={<Link href="/m/agenda" className="text-xs font-medium text-ink-muted underline">Agenda</Link>}>
            {d.today.length === 0 ? <Empty>Aucun rendez-vous aujourd&apos;hui.</Empty>
              : <List>{d.today.map((b) => <BookingItem key={b.id} b={b} tz={tz} />)}</List>}
          </Section>

          {!me.tenant.complement?.enabled && me.role !== "employee" && <Section title={`Nouvelles demandes${d.counts.new_requests ? ` · ${d.counts.new_requests}` : ""}`}
            action={<Link href="/m/demandes" className="text-xs font-medium text-ink-muted underline">Tout voir</Link>}>
            {d.new_cases.length === 0 ? <Empty>Pas de nouvelle demande.</Empty> : (
              <List>
                {d.new_cases.slice(0, 4).map((c) => (
                  <li key={c.id}>
                    <Link href={caseFilePath(c.id)} className="flex items-center justify-between gap-3 px-4 py-3 active:bg-sunken">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-ink">{c.first_name} {c.last_name}</span>
                        <span className="block truncate text-xs text-ink-muted">{c.service_name}</span>
                      </span>
                      <span className="shrink-0 text-xs text-ink-subtle">{fmtDate(c.created_at, tz)}</span>
                    </Link>
                  </li>
                ))}
              </List>
            )}
          </Section>}

          {d.upcoming.length > 0 && (
            <Section title="Prochains jours">
              <List>{d.upcoming.slice(0, 5).map((b) => <BookingItem key={b.id} b={b} tz={tz} withDate />)}</List>
            </Section>
          )}
        </>
      )}
    </div>
  );
}
