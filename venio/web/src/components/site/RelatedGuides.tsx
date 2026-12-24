import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { GUIDES } from "@/content/guides";

/** Guides utiles au lecteur de cette page (liens internes dans les deux sens : voir `pages` et `related` dans content/guides.ts). */
export function RelatedGuides({ page, slugs, title = "À lire aussi" }: { page?: string; slugs?: string[]; title?: string }) {
  const list = slugs ? slugs.flatMap((s) => GUIDES.find((g) => g.slug === s) ?? []) : GUIDES.filter((g) => page && g.pages.some(([slug]) => slug === page));
  if (!list.length) return null;
  return (
    <section aria-label={title} className="mx-auto max-w-6xl px-5 pt-16 md:pt-20">
      <h2 className="text-xl font-semibold text-ink">{title}</h2>
      <ul className="mt-5 grid gap-4 md:grid-cols-3">
        {list.slice(0, 3).map((g) => (
          <li key={g.slug}>
            <Link href={`/ressources/${g.slug}`} className="group flex h-full flex-col rounded-card border border-line bg-surface p-5 transition-colors hover:border-ink/40">
              <span className="font-semibold leading-snug text-ink">{g.title}</span>
              <span className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-signal-strong">Lire le guide<ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
