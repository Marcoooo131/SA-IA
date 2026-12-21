"use client";
// « Une journée avec Veanio » : quatre moments concrets, chacun avec sa conversation d'exemple.
// Les onglets avancent seuls (barre de progression), jusqu'à ce que le visiteur en choisisse un.
import { Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cx } from "@/components/ui";
import { SCENES } from "@/content/scenes";
import { PhoneChat } from "./PhoneChat";

const AUTO_MS = 11000;

export function Scenes() {
  const [active, setActive] = useState(0);
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    if (!auto || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setActive((a) => (a + 1) % SCENES.length), AUTO_MS);
    return () => clearTimeout(t);
  }, [active, auto]);

  const s = SCENES[active];
  return (
    <div>
      <div role="tablist" aria-label="Moments de la journée" className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {SCENES.map((sc, i) => (
          <button key={sc.key} role="tab" type="button" aria-selected={i === active} aria-controls="scene-panel"
            onClick={() => { setActive(i); setAuto(false); }}
            className={cx("relative overflow-hidden rounded-card border px-4 py-3 text-left transition-colors",
              i === active ? "border-ink bg-surface" : "border-line bg-transparent hover:border-ink/40")}>
            <span className="tabular block text-xs text-ink-subtle">{sc.time}</span>
            <span className="block font-semibold text-ink">{sc.label}</span>
            {i === active && auto && <span aria-hidden key={`${active}`} className="scene-progress absolute bottom-0 left-0 h-0.5 bg-signal" style={{ animationDuration: `${AUTO_MS}ms` }} />}
          </button>
        ))}
      </div>
      <div id="scene-panel" role="tabpanel" className="mt-10 grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
        <div key={`texte-${s.key}`} className="scene-in">
          <h3 className="font-display text-3xl font-semibold leading-tight text-ink md:text-4xl">{s.title}</h3>
          <p className="mt-4 text-lg text-ink-muted">{s.text}</p>
          <ul className="mt-6 space-y-3">
            {s.points.map((p) => (
              <li key={p} className="flex items-start gap-3 text-ink">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-success/15 text-success"><Check aria-hidden className="h-3.5 w-3.5" strokeWidth={2.5} /></span>{p}
              </li>
            ))}
          </ul>
          <Link href={s.href} className="link-grow mt-7 inline-block font-medium text-ink">En savoir plus</Link>
          <p className="mt-6 text-xs text-ink-subtle">Conversation d&apos;exemple, avec des noms fictifs.</p>
        </div>
        <PhoneChat key={`tel-${s.key}`} lines={s.lines} contact={s.contact} time={s.time} />
      </div>
    </div>
  );
}
