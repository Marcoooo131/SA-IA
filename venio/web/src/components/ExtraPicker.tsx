"use client";
// Suppléments à cocher : page de réservation, nouveau rendez-vous, fiche d'un rendez-vous.
import { Checkbox } from "@/components/ui";
import { type Extra, extraText } from "@/lib/extras";

export function ExtraPicker({ title, hint, offered, value, onChange, disabled }: { title: string; hint?: string; offered: Extra[]; value: string[]; onChange: (ids: string[]) => void; disabled?: boolean }) {
  if (!offered.length) return null;
  return (
    <fieldset className="space-y-2.5" disabled={disabled}>
      <legend className="mb-2 text-sm font-semibold">{title}</legend>
      {hint && <p className="text-sm text-ink-muted">{hint}</p>}
      {offered.map((x) => <Checkbox key={x.id} checked={value.includes(x.id)} label={x.name} description={extraText(x) || undefined}
        onChange={(e) => onChange(e.target.checked ? [...value, x.id] : value.filter((i) => i !== x.id))} />)}
    </fieldset>
  );
}
