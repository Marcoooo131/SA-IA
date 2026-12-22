"use client";
// « Quel est votre métier ? » : montre les vraies questions du modèle livré, puis ouvre l'inscription déjà réglée sur ce métier.
import Link from "next/link";
import { useState } from "react";
import { buttonClass, cx } from "@/components/ui";
import { fr } from "@/lib/typo";
import { LANDING, SECTORS } from "@/content/secteurs";

const ORDER = ["coiffure", "ongles", "artisans", "garages", "menage", "garde-enfants", "creche", "pet-sitting", "demenagement", "immobilier", "independants"];
const ITEMS = ORDER.map((id) => SECTORS.find((s) => s.id === id)!);

export function MetierPicker() {
  const [id, setId] = useState("coiffure");
  const s = ITEMS.find((x) => x.id === id)!;
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
      <div role="group" aria-label="Choisissez votre métier" className="flex flex-wrap content-start gap-2 lg:flex-col lg:gap-0">
        {ITEMS.map((x) => (
          <button key={x.id} type="button" aria-pressed={x.id === id} onClick={() => setId(x.id)}
            className={cx("rounded-control border px-3.5 py-2.5 text-left font-medium transition-colors lg:rounded-none lg:border-0 lg:border-l-[3px] lg:px-5 lg:py-1.5 lg:font-display lg:text-[1.375rem] lg:font-semibold lg:tracking-tight",
              x.id === id ? "border-ink bg-ink text-white lg:border-signal lg:bg-transparent lg:text-ink" : "border-line-strong text-ink lg:border-line lg:text-ink-subtle lg:hover:text-ink")}>{x.short}</button>
        ))}
      </div>
      <div key={id} className="panel-in rounded-frame bg-surface p-5 md:p-9" aria-live="polite">
        <h3 className="t-h3">Ce que Veanio demande avant le rendez-vous</h3>
        <ol className="mt-5 divide-y divide-line">
          {s.questions.slice(0, 5).map((q, i) => (
            <li key={q} className="flex gap-4 py-3 text-ink"><span className="tabular w-4 shrink-0 text-ink-subtle">{i + 1}</span>{fr(q)}</li>
          ))}
        </ol>
        <p className="mt-4 border-t border-line pt-5 text-ink-muted"><span className="font-medium text-ink">Ce qu&apos;il propose ensuite. </span>{fr(s.appointments)}</p>
        <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-4">
          <Link href={`/inscription?metier=${s.metier}`} className={buttonClass("primary", "lg")}>Partir de ce modèle</Link>
          <Link href={LANDING[id] ? `/${LANDING[id]}` : `/secteurs#${id}`} className="link">Voir le détail pour ce métier</Link>
        </div>
      </div>
    </div>
  );
}
