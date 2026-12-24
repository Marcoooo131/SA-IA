"use client";
// Petits effets de la page d'accueil : bandeau défilant, FAQ à onglets.
import { useState, type ReactNode } from "react";
import { Pills } from "@/components/motion";
import { cx } from "@/components/ui";

/** Bandeau qui défile en continu (s'arrête au survol ; immobile si les animations sont réduites). */
export function Marquee({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx("marquee group relative overflow-hidden", className)}>
      <div className="marquee-track flex w-max gap-3 group-hover:[animation-play-state:paused]">
        {children}
        <div aria-hidden inert className="contents">{children}</div>
      </div>
    </div>
  );
}

export function FaqTabs({ groups }: { groups: { group: string; items: [string, string][] }[] }) {
  const [tab, setTab] = useState(0);
  return (
    <div>
      <Pills label="Thèmes" value={String(tab)} onChange={(v) => setTab(Number(v))} items={groups.map((g, i) => [String(i), g.group] as const)} />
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
