"use client";
// « Un imprévu ? » : malade, en retard, fermer plus tôt. Un appui, et Veanio prépare une carte par personne. Rien ne part sans accord.
import { ChevronDown, Siren } from "lucide-react";
import { useState } from "react";
import { tell } from "@/lib/veanio";

/** `when` : le jour des prochains rendez-vous, dit comme on le dirait. `today` : ils sont aujourd'hui. */
export function Unexpected({ when, today }: { when: string; today: boolean }) {
  const [open, setOpen] = useState(false);
  const says = [...(today ? ["Je suis en retard, préviens tout le monde"] : []), `Je suis malade ${when}, préviens tout le monde`, `Ferme ${when} après-midi`];
  const label = (s: string) => (s.startsWith("Ferme") ? "Je ferme l'après-midi" : s.split(",")[0]);
  return (
    <div className="border-t border-white/10 text-sm">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="press-soft flex min-h-12 w-full items-center gap-3 px-5 py-2 text-left md:px-8"><Siren aria-hidden className="h-4 w-4 shrink-0 text-white/65" /><span className="flex-1 font-medium">Un imprévu ?</span><ChevronDown aria-hidden className={`h-4 w-4 text-white/65 transition-transform ${open ? "rotate-180" : ""}`} /></button>
      {open && <div className="flex flex-wrap gap-2 px-5 pb-4 md:px-8">
        {says.map((s) => <button key={s} type="button" onClick={() => { setOpen(false); tell(s); }} className="press min-h-11 rounded-full border border-white/25 px-4 font-medium hover:bg-white/10">{label(s)}</button>)}
        <p className="w-full text-white/65">Je prépare un message par personne. Rien ne part sans votre accord.</p>
      </div>}
    </div>
  );
}
