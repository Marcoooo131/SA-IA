"use client";
// Choix du métier : les vraies questions du modèle livré apparaissent, puis l'inscription s'ouvre sur ce métier.
import { Baby, Car, Dog, Gem, Hammer, KeyRound, School, Scissors, Sparkles, SprayCan, Truck, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { buttonClass, cx } from "@/components/ui";
import { SECTORS } from "@/content/secteurs";

const ICONS: Record<string, LucideIcon> = { coiffure: Scissors, ongles: Gem, artisans: Hammer, garages: Car, menage: SprayCan, "garde-enfants": Baby, creche: School, "pet-sitting": Dog, immobilier: KeyRound, demenagement: Truck, independants: Sparkles };
const ITEMS = Object.keys(ICONS).map((id) => SECTORS.find((s) => s.id === id)!);

export function MetierExplorer() {
  const [id, setId] = useState("coiffure");
  const s = ITEMS.find((x) => x.id === id)!;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr] lg:gap-10">
      <div role="group" aria-label="Choisissez votre métier" className="grid grid-cols-2 content-start gap-2">
        {ITEMS.map((x) => {
          const I = ICONS[x.id], on = x.id === id;
          return (
            <button key={x.id} type="button" aria-pressed={on} onClick={() => setId(x.id)}
              className={cx("flex min-h-14 items-center gap-3 rounded-card border px-3.5 py-3 text-left text-[15px] font-medium leading-tight transition-all duration-200", on ? "border-ink bg-ink text-white" : "border-line bg-paper text-ink hover:-translate-y-0.5 hover:border-ink/40")}>
              <I aria-hidden className={cx("h-5 w-5 shrink-0 transition-transform duration-300", on && "-rotate-12 scale-110 text-signal")} strokeWidth={1.5} />{x.short}
            </button>
          );
        })}
      </div>
      <div key={id} aria-live="polite" className="night rounded-frame p-5 text-white md:p-8">
        <p className="text-lg font-bold">Veanio demande à vos clients&nbsp;:</p>
        <ul className="mt-4 space-y-2.5">
          {s.questions.slice(0, 5).map((q, i) => (
            <li key={q} className="slab-in slab-light w-fit max-w-full rounded-2xl px-4 py-2.5 font-medium text-ink" style={{ animationDelay: `${i * 90}ms` }}>{q.replace(" ?", "\u00a0?")}</li>
          ))}
        </ul>
        <p className="slab-in ml-auto mt-5 w-fit max-w-[92%] rounded-2xl bg-signal px-4 py-2.5 font-semibold text-ink shadow-[4px_4px_0_#9c520c]" style={{ animationDelay: "520ms" }}>{s.appointments.replace(" ;", "\u00a0;").replace(" :", "\u00a0:")}</p>
        <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Link href={`/inscription?metier=${s.metier}`} className={buttonClass("secondary", "lg", "border-white")}>Partir de ce modèle</Link>
          <Link href={`/secteurs#${id}`} className="link-grow py-2 font-medium text-white">Voir le détail</Link>
        </div>
      </div>
    </div>
  );
}
