"use client";
// Ce que coûte un rendez-vous : son prix, ses suppléments, son carnet, et ce que le client doit encore.
import { Pencil, Ticket } from "lucide-react";
import { useState } from "react";
import { ExtraPicker } from "@/components/ExtraPicker";
import { PriceInput } from "@/components/SettingsFields";
import { Alert, Button, Field, useToast } from "@/components/ui";
import type { Detail } from "@/lib/agenda";
import { ApiError, api, errorMessage } from "@/lib/api";
import { euros, fmtDate } from "@/lib/format";

export function BookingMoney({ d, tz, onChanged }: { d: Detail; tz: string; onChanged: () => Promise<unknown> | void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(""), [error, setError] = useState<{ text: string; retry?: () => void } | null>(null);
  const [price, setPrice] = useState<number | null | undefined>(undefined), [picking, setPicking] = useState(false);
  const live = d.status === "confirmed" || d.status === "completed", chosen = (d.extras ?? []).map((x) => x.id), started = Date.parse(d.starts_at) <= Date.now();
  const run = async (name: string, fn: (force: boolean) => Promise<unknown>, done: string, force = false): Promise<void> => {
    setBusy(name); setError(null);
    try { await fn(force); await onChanged(); toast(done); setPrice(undefined); } catch (e) {
      setError({ text: errorMessage(e), retry: e instanceof ApiError && e.extra.forceable ? () => run(name, fn, done, true) : undefined });
    }
    setBusy("");
  };
  const pick = (ids: string[]) => run("extras", (force) => api(`/agenda/bookings/${d.id}/extras`, { method: "PUT", body: { extras: ids, force } }), "Rendez-vous mis à jour.");
  const offered = [...(d.extras ?? []).filter((x) => !d.offered?.some((o) => o.id === x.id)), ...(d.offered ?? [])];
  const noted = !!d.dues?.some((x) => x.booking_id === d.id);
  return (
    <section className="space-y-3" aria-label="Prix et règlement">
      {d.pack && !d.missed && (
        <p className="flex items-start gap-2.5 rounded-control bg-signal-soft p-3 text-sm"><Ticket aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-signal-strong" />
          <span><strong className="font-semibold">Séance {d.pack.number} sur {d.pack.total}</strong> de son carnet.{d.pack.after === 0 ? " C'est la dernière : proposez-lui d'en reprendre un." : d.pack.after <= 2 ? ` Il en restera ${d.pack.after}.` : ""}</span></p>
      )}
      {d.missed && (
        <div className="flex items-center justify-between gap-3 rounded-control bg-paper p-3 text-sm">
          <p className="min-w-0"><strong className="font-semibold">{d.missed.counted ? "Séance manquée, décomptée" : "Séance manquée, non décomptée"}</strong><span className="block text-ink-muted">Carnet « {d.missed.name} »</span></p>
          <Button size="sm" variant="secondary" className="min-h-11 shrink-0" loading={busy === "missed"} onClick={() => run("missed", () => api(`/carnets/manquee/${d.id}`, { method: "PUT", body: { count: !d.missed!.counted } }), d.missed!.counted ? "Séance rendue." : "Séance comptée sur son carnet.")}>{d.missed.counted ? "La rendre" : "La compter"}</Button>
        </div>
      )}
      {d.dues?.map((x) => (
        <div key={x.id} className="flex items-center justify-between gap-3 rounded-control bg-warning-soft p-3 text-sm">
          <p className="min-w-0"><strong className="font-semibold">Doit encore {x.cents ? euros(x.cents) : "une somme"}</strong>{x.what && <span className="block text-ink-muted">{x.what}</span>}</p>
          <Button size="sm" variant="secondary" className="min-h-11 shrink-0" loading={busy === x.id} onClick={() => run(x.id, () => api(`/carnets/doit/${x.id}`, { method: "DELETE" }), "Réglé : c'est effacé.")}>C&apos;est réglé</Button>
        </div>
      ))}
      {error && <Alert kind={error.retry ? "warning" : "error"}>{error.text}{error.retry && <button type="button" className="ml-1 font-semibold underline" onClick={error.retry}>Faire quand même</button>}</Alert>}
      {live && (picking || chosen.length > 0) && offered.length > 0 && <ExtraPicker title="Suppléments" offered={offered} value={chosen} onChange={pick} disabled={busy === "extras"} />}
      {price !== undefined ? (
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (price !== null) run("price", () => api(`/agenda/bookings/${d.id}/price`, { method: "PUT", body: { cents: price } }), "Prix changé, pour ce rendez-vous seulement."); }}>
          <Field label="Prix de ce rendez-vous (€)" className="min-w-0 flex-1"><PriceInput cents={price} onChange={setPrice} placeholder="60" /></Field>
          <Button type="submit" loading={busy === "price"} disabled={price === null}>Garder</Button>
          <Button variant="ghost" onClick={() => setPrice(undefined)}>Annuler</Button>
        </form>
      ) : live && (
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <button type="button" className="inline-flex min-h-11 items-center gap-1.5 font-medium underline underline-offset-2" onClick={() => setPrice(d.price_cents ?? null)}><Pencil aria-hidden className="h-4 w-4" />{d.price_cents == null ? "Donner un prix" : "Changer le prix"}</button>
          {!picking && chosen.length === 0 && offered.length > 0 && <button type="button" className="inline-flex min-h-11 items-center font-medium underline underline-offset-2" onClick={() => setPicking(true)}>Ajouter un supplément</button>}
          {started && !noted && !d.pack && !!d.client_id && !!d.price_cents && <button type="button" disabled={busy === "due"} className="inline-flex min-h-11 items-center font-medium underline underline-offset-2"
            onClick={() => run("due", () => api(`/carnets/client/${d.client_id}/doit`, { method: "POST", body: { cents: d.price_cents, what: `${d.service_name}, ${fmtDate(d.starts_at, tz)}`.slice(0, 120), booking_id: d.id } }), "Noté : je vous le rappelle à sa prochaine visite.")}>Pas encore payé</button>}
        </div>
      )}
    </section>
  );
}
