"use client";
// Liste des métiers en accordéon. Un lien /secteurs#coiffure ouvre directement le bon métier.
import Link from "next/link";
import { useEffect } from "react";
import { buttonClass } from "@/components/ui";
import { fr } from "@/lib/typo";
import { LANDING, SECTORS } from "@/content/secteurs";

export function SectorList() {
  useEffect(() => {
    const open = () => {
      const el = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
      if (el instanceof HTMLDetailsElement) { el.open = true; el.scrollIntoView(); }
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  return (
    <div className="wrap py-8 md:py-14">
      <div className="divide-y divide-line">
        {SECTORS.map(({ id, name, who, questions, appointments, example, metier }, i) => (
          <details key={id} id={id} open={i === 0} className="scroll-mt-20">
            <summary className="grid grid-cols-[1fr_auto] items-center gap-x-8 gap-y-1 py-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)_auto] md:py-6">
              <h2 className="t-h3">{name}</h2>
              <span aria-hidden className="plus text-ink-muted lg:order-last" />
              <span className="col-span-2 text-ink-muted lg:col-span-1">{who}</span>
            </summary>
            <div className="answer grid gap-8 pb-12 pt-2 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-8">
              <div className="max-w-md">
                <p className="text-lg text-ink">{fr(example)}</p>
                <p className="mt-4 text-ink-muted"><span className="font-medium text-ink">Rendez-vous proposés. </span>{fr(appointments)}</p>
                <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-4">
                  <Link href={`/inscription?metier=${metier}`} className={buttonClass("primary", "lg")}>Partir de ce modèle</Link>
                  {LANDING[id] && <Link href={`/${LANDING[id]}`} className="link">Tout savoir pour ce métier</Link>}
                </div>
              </div>
              <div className="rounded-frame bg-paper p-5 md:p-8">
                <h3 className="font-semibold text-ink">Les questions posées à vos clients</h3>
                <ol className="mt-3 divide-y divide-line">
                  {questions.map((q, n) => <li key={q} className="flex gap-4 py-3 text-ink"><span className="tabular w-4 shrink-0 text-ink-subtle">{n + 1}</span>{fr(q)}</li>)}
                </ol>
                <p className="mt-3 border-t border-line pt-4 text-sm text-ink-muted">Puis le client choisit son créneau, laisse ses coordonnées et reçoit sa confirmation.</p>
              </div>
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
