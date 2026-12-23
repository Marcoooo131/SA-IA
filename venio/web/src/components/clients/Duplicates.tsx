"use client";
// Doublons possibles : deux fiches côte à côte, une décision. Une fusion reste annulable depuis la fiche.
import { useCallback, useEffect, useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Button, EmptyState, Spinner, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { type Pair, type PairCard, fullName, showDay, showPhone } from "@/lib/clients";

const lines = (c: PairCard) => [showPhone(c.phone), c.email, c.visits ? `${c.visits} visite${c.visits > 1 ? "s" : ""}, ${showDay(c.last_visit)}` : c.next_visit ? `Rendez-vous le ${showDay(c.next_visit)}` : "Pas encore venu"].filter(Boolean);

/** `onDone` reçoit l'identifiant de la fiche gardée, ou null si les deux restent séparées. */
export function DuplicatePair({ pair, current, onDone }: { pair: Pair; current?: string; onDone: (key: string | null) => void }) {
  const toast = useToast();
  const cards = current ? [...pair.clients].sort((a) => (a.id === current ? -1 : 1)) : pair.clients;   // la fiche ouverte est gardée par défaut
  const [keep, setKeep] = useState(cards[0].id);
  const [busy, setBusy] = useState("");
  const drop = cards.find((c) => c.id !== keep)!;
  const send = async (path: "merge" | "distinct") => {
    setBusy(path);
    try {
      await api(`/clients/${path}`, { method: "POST", body: { keep, drop: drop.id } });
      toast(path === "merge" ? "Fiches réunies. Vous pouvez annuler depuis la fiche." : "Noté : ce sont deux personnes");
      onDone(path === "merge" ? keep : null);
    } catch (e) { toast(errorMessage(e), "error"); setBusy(""); }
  };
  return (
    <section aria-label="Doublon possible" className="space-y-3 rounded-card border border-warning/30 bg-warning-soft/50 p-4">
      <p className="text-sm font-semibold">Est-ce la même personne ? <span className="font-normal text-ink-muted">{pair.reason}</span></p>
      <div role="radiogroup" aria-label="Fiche à garder" className="grid grid-cols-2 gap-2">{cards.map((c) => (
        <button key={c.id} type="button" role="radio" aria-checked={keep === c.id} onClick={() => setKeep(c.id)}
          className={cx("press flex min-w-0 flex-col rounded-control border bg-surface p-3 text-left text-xs", keep === c.id ? "border-ink ring-1 ring-ink" : "border-line-strong")}>
          <span className="block break-words text-sm font-medium text-ink">{fullName(c)}</span>
          {lines(c).map((t) => <span key={t} className="mt-0.5 block break-words text-ink-muted">{t}</span>)}
          <span className={cx("mt-auto block pt-1.5 font-medium", keep === c.id ? "text-ink" : "text-ink-subtle")}>{keep === c.id ? "Nom gardé" : "Garder ce nom"}</span>
        </button>))}</div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" loading={busy === "merge"} disabled={!!busy} onClick={() => send("merge")}>Oui, réunir</Button>
        <Button size="sm" variant="secondary" loading={busy === "distinct"} disabled={!!busy} onClick={() => send("distinct")}>Non, deux personnes</Button>
      </div>
    </section>
  );
}

export function DuplicatesSheet({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const [pairs, setPairs] = useState<Pair[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => api<{ pairs: Pair[] }>("/clients/duplicates").then((r) => setPairs(r.pairs)).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);
  return (
    <Sheet title="Doublons possibles" subtitle="Réunir deux fiches ne supprime aucun rendez-vous." onClose={onClose}>
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {!pairs ? !error && <Spinner label="Comparaison des fiches…" /> : pairs.length === 0 ? <EmptyState title="Aucun doublon">Vos fiches sont en ordre.</EmptyState>
          : pairs.map((p) => <DuplicatePair key={p.clients.map((c) => c.id).join()} pair={p} onDone={() => { load(); onChanged(); }} />)}
      </div>
    </Sheet>
  );
}
