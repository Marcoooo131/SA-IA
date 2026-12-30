"use client";
// Les suppléments d'une prestation : nom, prix, durée. Trois champs par ligne, rien de plus.
import { Plus, Trash2 } from "lucide-react";
import { useMe } from "@/components/AppShell";
import { PriceInput } from "@/components/SettingsFields";
import { Button, Field, Input } from "@/components/ui";
import type { Extra } from "@/lib/extras";

export type Draft = Omit<Extra, "id"> & { id?: string };

// Un exemple de son métier, pas de celui du voisin.
const EXAMPLE: Record<string, string> = { ongles: "Nail art", coiffure: "Soin profond", bien_etre: "Huiles chaudes", sport: "Programme écrit", coaching: "Compte rendu écrit", menage: "Repassage", garde_enfants: "Aide aux devoirs",
  creche: "Goûter", garage: "Nettoyage intérieur", pet_sitting: "Brossage", demenagement: "Démontage de meubles", renovation: "Évacuation des gravats", immobilier: "Photos du bien" };

export function ExtraEditor({ list, onChange }: { list: Draft[]; onChange: (l: Draft[]) => void }) {
  const example = EXAMPLE[useMe().tenant.vertical] ?? "Déplacement";
  const set = (i: number, patch: Partial<Draft>) => onChange(list.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  return (
    <fieldset className="space-y-3 rounded-control border border-line p-3">
      <legend className="px-1 text-sm font-medium">Suppléments</legend>
      {list.length === 0 && <p className="text-sm text-ink-muted">Par exemple « {example}, 15 €, 30 minutes ». Vos clients le cochent en réservant : le prix et la durée s'ajoutent tout de suite.</p>}
      {list.map((x, i) => (
        <div key={x.id ?? i} className="grid grid-cols-[1fr_1fr_44px] items-end gap-2 border-b border-line pb-3 last:border-0 last:pb-0 md:grid-cols-[1fr_120px_120px_44px]">
          <Field label="Nom" className="col-span-3 md:col-span-1"><Input required maxLength={60} value={x.name} placeholder={example} onChange={(e) => set(i, { name: e.target.value })} /></Field>
          <Field label="Prix (€)"><PriceInput cents={x.price_cents} placeholder="0" onChange={(c) => set(i, { price_cents: c ?? 0 })} /></Field>
          <Field label="Durée (min)"><Input type="number" inputMode="numeric" min={0} max={240} step={5} value={x.minutes} onChange={(e) => set(i, { minutes: Math.round(Number(e.target.value)) })} /></Field>
          <button type="button" aria-label={`Retirer ${x.name || "ce supplément"}`} className="press grid h-11 w-11 place-items-center rounded-full text-ink-muted hover:text-danger" onClick={() => onChange(list.filter((_, k) => k !== i))}><Trash2 aria-hidden className="h-4 w-4" /></button>
        </div>
      ))}
      {list.length < 12 && <Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => onChange([...list, { name: "", price_cents: 0, minutes: 0 }])}>Ajouter un supplément</Button>}
    </fieldset>
  );
}
