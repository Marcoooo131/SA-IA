"use client";
import { Check, Mail, MessageSquare, Phone, RotateCcw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Alert, Badge, Button, Card, ConfirmDialog, EmptyState, Skeleton, Tabs, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";

type Req = {
  id: string; kind: "sav" | "question" | "autre"; name: string; email: string | null; phone: string | null;
  message: string; status: "new" | "handled"; created_at: string; handled_at: string | null;
};
const KIND: Record<Req["kind"], { label: string; tone: "warning" | "info" | "neutral" }> = {
  sav: { label: "SAV", tone: "warning" }, question: { label: "Question", tone: "info" }, autre: { label: "Autre", tone: "neutral" },
};

export default function MessagesPage() {
  const me = useMe();
  const toast = useToast();
  const [items, setItems] = useState<Req[] | null>(null);
  const [filter, setFilter] = useState<"new" | "handled" | "all">("new");
  const [error, setError] = useState("");
  const [toDelete, setToDelete] = useState<Req | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setItems((await api<{ items: Req[] }>("/requests")).items); setError(""); }
    catch (e) { setError(errorMessage(e)); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function setStatus(r: Req, status: Req["status"]) {
    try {
      await api(`/requests/${r.id}`, { method: "PATCH", body: { status } });
      setItems((xs) => xs?.map((x) => (x.id === r.id ? { ...x, status } : x)) ?? null);
      toast(status === "handled" ? "Demande marquée comme traitée." : "Demande remise à traiter.");
    } catch (e) { toast(errorMessage(e), "error"); }
  }
  async function remove() {
    if (!toDelete) return;
    setBusy(true);
    try {
      await api(`/requests/${toDelete.id}`, { method: "DELETE" });
      setItems((xs) => xs?.filter((x) => x.id !== toDelete.id) ?? null);
      toast("Demande supprimée.");
    } catch (e) { toast(errorMessage(e), "error"); }
    setBusy(false); setToDelete(null);
  }

  const counts = { new: items?.filter((x) => x.status === "new").length ?? 0, handled: items?.filter((x) => x.status === "handled").length ?? 0 };
  const shown = items?.filter((x) => filter === "all" || x.status === filter) ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Messages</h1>
        <p className="mt-1 text-ink-muted">Demandes envoyées depuis votre page en dehors d&apos;une réservation : SAV, questions, autres demandes. Vous êtes aussi prévenu par email.</p>
      </div>
      <Tabs label="Filtrer les messages" value={filter} onChange={setFilter} items={[
        { value: "new", label: "À traiter", count: counts.new }, { value: "handled", label: "Traités", count: counts.handled },
        { value: "all", label: "Tous", count: items?.length ?? 0 }]} />
      {error && <Alert>{error}</Alert>}
      {!items && !error && <div className="space-y-3"><Skeleton className="h-28" /><Skeleton className="h-28" /></div>}
      {items && !shown.length && (
        <EmptyState icon={<MessageSquare className="h-6 w-6" strokeWidth={1.5} />} title={filter === "new" ? "Aucun message à traiter" : "Aucun message"}>
          Vos clients peuvent vous écrire depuis le bloc « SAV ou autre demande » de votre page de réservation (/r/{me.tenant.slug}).
        </EmptyState>
      )}
      <ul className="space-y-3">
        {shown.map((r) => (
          <li key={r.id}>
            <Card className={r.status === "handled" ? "opacity-75" : undefined}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                    {r.name} <Badge tone={KIND[r.kind].tone}>{KIND[r.kind].label}</Badge>
                    {r.status === "handled" && <Badge tone="good">Traité</Badge>}
                  </p>
                  <p className="text-xs text-ink-subtle">{fmtDateTime(r.created_at, me.tenant.timezone)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {r.status === "new"
                    ? <Button size="sm" variant="secondary" icon={<Check className="h-4 w-4" />} onClick={() => setStatus(r, "handled")}>Marquer traité</Button>
                    : <Button size="sm" variant="ghost" icon={<RotateCcw className="h-4 w-4" />} onClick={() => setStatus(r, "new")}>Remettre à traiter</Button>}
                  <Button size="sm" variant="ghost" aria-label="Supprimer" icon={<Trash2 className="h-4 w-4" />} onClick={() => setToDelete(r)} />
                </div>
              </div>
              <p className="mt-3 whitespace-pre-line text-sm text-ink">{r.message}</p>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {r.phone && <a className="inline-flex items-center gap-1.5 underline" href={`tel:${r.phone}`}><Phone aria-hidden className="h-4 w-4" />{r.phone}</a>}
                {r.email && <a className="inline-flex items-center gap-1.5 underline" href={`mailto:${r.email}?subject=${encodeURIComponent(`Votre demande à ${me.tenant.name}`)}`}><Mail aria-hidden className="h-4 w-4" />{r.email}</a>}
              </div>
            </Card>
          </li>
        ))}
      </ul>
      <ConfirmDialog open={!!toDelete} onCancel={() => setToDelete(null)} onConfirm={remove} busy={busy} title="Supprimer ce message ?" confirmLabel="Supprimer">
        Le message de {toDelete?.name} sera définitivement effacé.
      </ConfirmDialog>
    </div>
  );
}
