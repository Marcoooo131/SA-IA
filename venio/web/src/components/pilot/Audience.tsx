"use client";
// Fréquentation du site : totaux par jour, sans cookie ni visiteur identifié (backend/venio/modules/audience.py).
import { useEffect, useState } from "react";
import { Alert, Card, CardHeader, Select, Table, Td, Th } from "@/components/ui";
import { PageSkeleton } from "@/components/motion";
import { api, errorMessage } from "@/lib/api";

type Line = { key: string; label: string; count: number };
type Data = { ready: boolean; days: number; steps: { key: string; label: string; count: number; before: number }[]; sources: { key: string; label: string; visits: number; signups: number }[]; pages: { page: string; count: number }[]; path?: Line[]; demo?: Line[]; clicks?: { page: string; count: number }[]; accounts?: { steps: Line[]; booked_7d: number } | null; daily: { day: string; count: number }[] };
const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

export function Audience() {
  const [days, setDays] = useState(30);
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<Data>(`/crm/audience?jours=${days}`).then(setD).catch((e) => setError(errorMessage(e))); }, [days]);
  if (error) return <Alert>{error}</Alert>;
  if (!d) return <PageSkeleton rows={2} />;
  if (!d.ready) return null;
  const top = Math.max(1, ...d.daily.map((x) => x.count)), visits = d.steps[0].count;
  return (
    <Card>
      <CardHeader title="Fréquentation du site" description="Des compteurs, sans cookie : on sait combien de visites arrivent, jamais qui. Une même personne peut compter plusieurs fois ; l'équipe connectée et les robots ne comptent pas."
        action={<Select aria-label="Période" value={days} onChange={(e) => setDays(Number(e.target.value))} className="!w-auto"><option value={7}>7 jours</option><option value={30}>30 jours</option><option value={90}>90 jours</option></Select>} />
      {visits === 0 && d.steps.every((s) => !s.count) ? <p className="text-sm text-ink-muted">Aucune visite comptée pour l&apos;instant. Le comptage commence à la mise en ligne de cette version.</p> : (
        <div className="space-y-6">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">{d.steps.map((s) => <div key={s.key}><dt className="text-sm text-ink-muted">{s.label}</dt><dd className="tabular mt-1 text-2xl font-semibold">{s.count.toLocaleString("fr-FR")}</dd><dd className="text-xs text-ink-muted">{s.before ? `${s.before.toLocaleString("fr-FR")} sur la période d'avant` : "Pas de période d'avant"}</dd></div>)}</dl>
          <figure>
            <div role="img" aria-label={`Visites par jour, de ${day(d.daily[0].day)} à ${day(d.daily.at(-1)!.day)}, maximum ${top}`} className="flex h-24 items-end gap-0.5 border-b border-line">
              {d.daily.map((x) => <span key={x.day} title={`${day(x.day)} : ${x.count} visite${x.count > 1 ? "s" : ""}`} className="flex h-full flex-1 items-end"><span className="block w-full rounded-t-[3px] bg-ink" style={{ height: `${(x.count / top) * 100}%`, minHeight: x.count ? 2 : 0 }} /></span>)}
            </div>
            <figcaption className="mt-1 flex justify-between text-xs text-ink-muted"><span>{day(d.daily[0].day)}</span><span>Visites par jour, {top} au plus</span><span>{day(d.daily.at(-1)!.day)}</span></figcaption>
          </figure>
          {d.path && <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
            <Funnel title="Du site au compte" lines={d.path} note="Des passages, pas des personnes. Le métier déjà choisi sur une page compte aussi." />
            {d.accounts ? <Funnel title="Du compte au paiement" lines={d.accounts.steps} note={d.accounts.steps[0].count ? `Comptes créés sur la période, hors démonstrations. Premier rendez-vous en ligne en moins de 7 jours : ${d.accounts.booked_7d} sur ${d.accounts.steps[0].count}.` : "Aucun compte créé sur la période."} />
              : <p className="self-start text-sm text-ink-muted">Le suivi après l&apos;inscription apparaîtra après le passage du SQL 0041.</p>}
          </div>}
          {d.demo && <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2"><Funnel title="La démonstration" lines={d.demo} note="Comptée étape par étape depuis la mise en ligne de cette version. Ceux qui laissent leurs coordonnées sont dans Contacts du site." /></div>}
          <div className="grid gap-6 lg:grid-cols-2">
            <Table><thead><tr><Th>Origine</Th><Th className="text-right">Visites</Th><Th className="text-right">Inscriptions</Th></tr></thead><tbody>{d.sources.map((s) => <tr key={s.key}><Td>{s.label}</Td><Td className="text-right">{s.visits}</Td><Td className="text-right font-medium">{s.signups}</Td></tr>)}</tbody></Table>
            <Table><thead><tr><Th>Page</Th><Th className="text-right">Vues</Th></tr></thead><tbody>{d.pages.map((p) => <tr key={p.page}><Td className="break-all">{p.page === "/" ? "Accueil" : p.page}</Td><Td className="text-right">{p.count}</Td></tr>)}</tbody></Table>
            {!!d.clicks?.length && <Table><thead><tr><Th>Clic vers l&apos;inscription depuis</Th><Th className="text-right">Clics</Th></tr></thead><tbody>{d.clicks.map((p) => <tr key={p.page}><Td className="break-all">{p.page === "/" ? "Accueil" : p.page}</Td><Td className="text-right">{p.count}</Td></tr>)}</tbody></Table>}
          </div>
        </div>)}
    </Card>
  );
}

/** Une ligne par étape, à l'échelle de la première : on voit où ça s'arrête. */
function Funnel({ title, lines, note }: { title: string; lines: Line[]; note: string }) {
  const base = Math.max(1, ...lines.map((l) => l.count));
  return (
    <section>
      <h3 className="font-semibold">{title}</h3>
      <ol className="mt-3 space-y-3">{lines.map((l) => (
        <li key={l.key}><div className="flex items-baseline justify-between gap-3 text-sm"><span>{l.label}</span><span className="tabular font-semibold">{l.count.toLocaleString("fr-FR")}</span></div>
          <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded-full bg-sunken"><span className="block h-full rounded-full bg-ink" style={{ width: `${(l.count / base) * 100}%` }} /></div></li>))}</ol>
      <p className="mt-3 text-xs text-ink-muted">{note}</p>
    </section>
  );
}
