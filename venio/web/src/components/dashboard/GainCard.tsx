"use client";
// Ce que Veanio a amené, en face de ce qu'il coûte. Uniquement les rendez-vous venus de la page en ligne ou d'un appel manqué, nom par nom.
import { ChevronDown, PhoneMissed, Share2, Store } from "lucide-react";
import Link from "next/link";
import { Button, Card } from "@/components/ui";
import { euros, fmtDateTime } from "@/lib/format";
import { bookingPath } from "@/lib/routes";

export type Gain = { count: number; calls: number; page: number; cents: number; priced: number; cost_cents: number; bookings: { id: string; name: string; service: string; starts_at: string; cents: number | null; call: boolean }[] };

export function GainCard({ g, tz, onShare }: { g: Gain; tz: string; onShare: () => void }) {
  const many = g.count > 1;
  return (
    <Card aria-labelledby="gain">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0"><h2 id="gain" className="text-sm text-ink-muted">Ce que Veanio vous a amené en 30 jours</h2>
          <p className="mt-1 text-2xl font-semibold tracking-tight">{g.count ? <>{g.count} rendez-vous{g.cents > 0 && <>, {euros(g.cents)}</>}</> : "Aucun rendez-vous pour l'instant"}</p></div>
        <p className="text-sm text-ink-muted">Veanio vous coûte<span className="tabular block text-lg font-semibold text-ink">{euros(g.cost_cents)} par mois</span></p>
      </div>
      {g.count > 0 ? <>
        <p className="mt-3 text-sm text-ink-muted">{g.page} par votre page en ligne, {g.calls} après un appel manqué. {g.priced < g.count ? `${g.count - g.priced} sans prix, non ${g.count - g.priced > 1 ? "comptés" : "compté"} dans le total. ` : ""}Ceux que vous avez posés vous-même ne sont pas comptés.</p>
        <details className="group mt-1">
          <summary className="press flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-medium [&::-webkit-details-marker]:hidden">{many ? "Voir lesquels" : "Voir lequel"}<ChevronDown aria-hidden className="h-4 w-4 transition-transform group-open:rotate-180" /></summary>
          <ul className="divide-y divide-line">{g.bookings.map((b) => (
            <li key={b.id}><Link href={bookingPath(b.id)} className="press-soft flex min-h-12 items-center gap-3 py-2">
              {b.call ? <PhoneMissed aria-label="Après un appel manqué" className="h-4 w-4 shrink-0 text-signal-strong" /> : <Store aria-label="Par votre page en ligne" className="h-4 w-4 shrink-0 text-ink-muted" />}
              <span className="min-w-0 flex-1"><span className="block font-medium">{b.name}</span><span className="block text-sm text-ink-muted">{fmtDateTime(b.starts_at, tz)}, {b.service}</span></span>
              <span className="tabular shrink-0 text-sm font-medium">{b.cents === null ? "Sans prix" : euros(b.cents)}</span></Link></li>))}</ul>
        </details></>
        : <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3"><p className="min-w-[14rem] flex-1 text-sm text-ink-muted">Dès qu&apos;un client réserve sur votre page ou après un appel manqué, il apparaît ici avec son montant.</p>
          <Button variant="secondary" icon={<Share2 className="h-4 w-4" />} onClick={onShare}>Partager mon lien</Button></div>}
    </Card>
  );
}
