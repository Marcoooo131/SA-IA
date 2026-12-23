"use client";
import { useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Button, Field, Input } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { GOALS } from "@/lib/pilot";

export function GoalsSheet({ values, onClose, onDone }: { values: Record<string, number>; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(values).map(([k, n]) => [k, String(k === "revenue" ? n / 100 : n)])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    setBusy(true); setError("");
    const goals = Object.fromEntries(Object.keys(GOALS).map((k) => [k, Math.round(Number(v[k] || 0) * (k === "revenue" ? 100 : 1))]));
    try { await api("/crm/pilotage/reglages", { method: "PUT", body: { goals } }); onDone(); } catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  return (
    <Sheet title="Objectifs du mois" onClose={onClose} footer={<div className="space-y-2">{error && <Alert>{error}</Alert>}<Button form="goals" type="submit" size="lg" className="w-full" loading={busy}>Enregistrer</Button></div>}>
      <form id="goals" className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <p className="text-sm text-ink-muted">Laissez vide ce que vous ne suivez pas. Les objectifs restent les mêmes chaque mois tant que vous ne les changez pas.</p>
        {Object.entries(GOALS).map(([k, label]) => <Field key={k} label={label} hint={k.startsWith("followers") ? "Nombre total à atteindre" : "Par mois"}><Input type="number" inputMode="numeric" min={0} value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>)}
      </form>
    </Sheet>
  );
}
