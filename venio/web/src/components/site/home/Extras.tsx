"use client";
// Petits effets de la page d'accueil : bandeau défilant, cartes qui suivent la souris, FAQ à onglets.
import { useState, type ReactNode } from "react";
import { cx } from "@/components/ui";

/** Bandeau qui défile en continu (s'arrête au survol ; immobile si les animations sont réduites). */
export function Marquee({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx("marquee group relative overflow-hidden", className)}>
      <div className="marquee-track flex w-max gap-3 group-hover:[animation-play-state:paused]">
        {children}
        <div aria-hidden className="contents">{children}</div>
      </div>
    </div>
  );
}

/** Grille dont les cartes s'éclairent légèrement sous la souris. */
export function SpotlightGrid({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={className} onPointerMove={(e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>("[data-spot]");
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    }}>
      {children}
    </div>
  );
}

export function FaqTabs({ groups }: { groups: { group: string; items: [string, string][] }[] }) {
  const [tab, setTab] = useState(0);
  return (
    <div>
      <div role="tablist" aria-label="Thèmes" className="flex flex-wrap gap-2">
        {groups.map((g, i) => (
          <button key={g.group} role="tab" type="button" aria-selected={i === tab} onClick={() => setTab(i)}
            className={cx("rounded-full border px-4 py-2 text-sm font-medium transition-colors",
              i === tab ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink-muted hover:border-ink/40")}>{g.group}</button>
        ))}
      </div>
      <div role="tabpanel" className="mt-6 divide-y divide-line rounded-frame border border-line bg-surface">
        {groups[tab].items.map(([q, a]) => (
          <details key={q} className="group px-5 py-4">
            <summary className="cursor-pointer list-none font-medium text-ink [&::-webkit-details-marker]:hidden">
              <span className="flex items-start justify-between gap-4">{q}<span aria-hidden className="text-xl leading-none text-ink-subtle transition-transform duration-300 group-open:rotate-45">+</span></span>
            </summary>
            <p className="faq-answer mt-3 text-ink-muted">{a}</p>
          </details>
        ))}
      </div>
    </div>
  );
}
