"use client";
// Français ou portugais : mène à la même page dans l'autre langue quand elle existe, sinon à l'accueil.
// Lien ordinaire (et non <Link>) : la page est rechargée en entier, sa langue change donc aussi pour les lecteurs d'écran.
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";
import { LANGUE } from "@/langues/langue";
import { autreLangue } from "@/langues/chemins";
import { withBase } from "@/lib/routes";

/** `compact` : seulement l'autre langue, pour la barre du haut sur téléphone (le choix complet est aussi dans le menu). */
export function LanguageSwitch({ className, compact }: { className?: string; compact?: boolean }) {
  const path = usePathname().replace(/\/$/, "") || "/", other = LANGUE === "fr" ? "pt" : "fr";
  if (compact) return (
    <a href={withBase(autreLangue(path))} hrefLang={other === "pt" ? "pt-PT" : "fr"} lang={other} className={cx("press grid h-9 min-w-9 shrink-0 place-items-center rounded-full border border-line-strong px-1.5 text-xs font-semibold text-ink", className)}>
      <span aria-hidden>{other.toUpperCase()}</span><span className="sr-only">{other === "fr" ? "Voir en français" : "Ver em português"}</span></a>
  );
  return (
    <nav aria-label={LANGUE === "fr" ? "Langue" : "Idioma"} className={cx("flex shrink-0 items-center rounded-full border border-line-strong p-0.5 text-xs font-semibold", className)}>
      {(["fr", "pt"] as const).map((l) => l === LANGUE
        ? <span key={l} aria-current="true" lang={l} className="grid h-8 min-w-8 place-items-center rounded-full bg-ink px-1.5 text-white"><span aria-hidden>{l.toUpperCase()}</span><span className="sr-only">{l === "fr" ? "Français" : "Português"}</span></span>
        : <a key={l} href={withBase(autreLangue(path))} hrefLang={l === "pt" ? "pt-PT" : "fr"} lang={l} className="press grid h-8 min-w-8 place-items-center rounded-full px-1.5 text-ink-muted hover:text-ink"><span aria-hidden>{l.toUpperCase()}</span><span className="sr-only">{l === "fr" ? "Voir en français" : "Ver em português"}</span></a>)}
    </nav>
  );
}
