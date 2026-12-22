import { CalendarClock, MapPin, Search } from "lucide-react";
import Link from "next/link";
import { RatingBadge } from "@/components/Stars";
import { Logo, buttonClass, controlClass, cx } from "@/components/ui";
import { TRADES, directoryPath, directoryTitle, slotLabel, type DirectoryItem, type DirectoryQuery, type DirectoryResult } from "@/lib/directory";
import { DEMO, publicPagePath, withBase } from "@/lib/routes";

const img = (i: DirectoryItem, kind: "logo" | "cover") =>
  DEMO ? (kind === "logo" ? i.logo_url : i.cover_url) ?? null : (kind === "logo" ? i.has_logo : i.has_cover) ? `/api/public/${encodeURIComponent(i.slug)}/${kind}` : null;

/** Annuaire public (sans JavaScript côté serveur : formulaire GET, liens simples, bon pour le référencement). */
export function DirectoryView({ result, q, error }: { result: DirectoryResult | null; q: DirectoryQuery; error?: string }) {
  const { metier, ville, nom, dispo, exclure } = q;
  const title = exclure ? `${TRADES.find((t) => t.key === metier)?.plural ?? "Professionnels"} disponibles près de chez vous` : directoryTitle(metier, ville, nom);
  const params = (extra: Record<string, string>) => {
    const all: Record<string, string> = { metier, ville, nom, dispo, exclure, ...extra };
    return `?${new URLSearchParams(Object.entries(all).filter(([, v]) => v))}`;
  };
  const query = (page: number) => params({ page: String(page) });
  return (
    <div className="min-h-dvh bg-paper">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5">
          <Link href="/trouver" aria-label="Annuaire Veanio"><Logo className="text-lg" /></Link>
          <Link href="/" className="text-sm text-ink-muted underline-offset-2 hover:underline">Vous êtes professionnel ?</Link>
        </div>
      </header>
      <section className="bg-ink text-white">
        <div className="mx-auto max-w-6xl px-5 py-10 md:py-14">
          <h1 className="font-display text-3xl font-semibold tracking-tight md:text-5xl">{title}</h1>
          <p className="mt-3 max-w-2xl text-white/75">Choisissez un professionnel, consultez ses prestations et réservez votre créneau en ligne, sans appeler.</p>
          <form method="get" action={DEMO ? withBase("/trouver/") : "/trouver"} className="mt-6 grid gap-2 rounded-card bg-surface p-2 text-ink shadow-float md:grid-cols-[1fr_1fr_1fr_auto]" role="search">
            {exclure && <input type="hidden" name="exclure" value={exclure} />}
            <label className="sr-only" htmlFor="metier">Métier</label>
            <select id="metier" name="metier" defaultValue={metier} className={controlClass()}>
              <option value="">Tous les métiers</option>
              {TRADES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
            <label className="sr-only" htmlFor="ville">Ville ou code postal</label>
            <input id="ville" name="ville" defaultValue={ville} placeholder="Code postal ou ville" maxLength={80} className={controlClass()} autoComplete="postal-code" />
            <label className="sr-only" htmlFor="nom">Nom de la boutique</label>
            <input id="nom" name="nom" defaultValue={nom} placeholder="Nom de la boutique (facultatif)" maxLength={80} className={controlClass()} />
            <button type="submit" className={buttonClass("accent", "md", "gap-2")}><Search aria-hidden className="h-4 w-4" />Rechercher</button>
            <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1 px-2 pb-1 text-sm md:col-span-4">
              <legend className="sr-only">Disponibilité</legend>
              {[["", "Toutes les disponibilités"], ["48h", "Disponible sous 48 h"], ["7j", "Disponible cette semaine"]].map(([v, l]) => (
                <label key={v} className="inline-flex cursor-pointer items-center gap-1.5">
                  <input type="radio" name="dispo" value={v} defaultChecked={dispo === v} className="accent-[var(--color-signal)]" />{l}
                </label>
              ))}
            </fieldset>
          </form>
        </div>
      </section>

      <main className="mx-auto max-w-6xl px-5 py-8">
        <nav aria-label="Métiers" className="mb-6 flex flex-wrap gap-2">
          {TRADES.map((t) => (
            <Link key={t.key} href={(!DEMO && !nom && !dispo && !exclure && directoryPath(t.key, ville)) || `/trouver${params({ metier: t.key, page: "" })}`}
              className={cx("rounded-full border px-3 py-1.5 text-sm", metier === t.key ? "border-ink bg-ink text-white" : "border-line bg-surface hover:border-ink/40")}>
              {t.plural}
            </Link>
          ))}
        </nav>
        {error && <p className="rounded-card border border-line bg-surface p-4 text-ink-muted">{error}</p>}
        {result && !result.items.length && (
          <div className="rounded-card border border-dashed border-line-strong p-8 text-center">
            <p className="font-semibold">Aucun professionnel {dispo ? "disponible " : ""}trouvé{ville ? ` près de ${ville}` : ""}.</p>
            <p className="mt-1 text-sm text-ink-muted">{dispo ? <>Élargissez à <Link className="underline" href={`/trouver${params({ dispo: "", page: "" })}`}>toutes les disponibilités</Link>, ou essayez</> : "Essayez"} un code postal voisin, une ville proche ou un autre métier.</p>
          </div>
        )}
        {result && !!result.items.length && (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {result.items.map((i) => {
              const cover = img(i, "cover"), logo = img(i, "logo");
              return (
                <li key={i.slug}>
                  <Link href={publicPagePath(i.slug)} className="group block overflow-hidden rounded-card border border-line bg-surface shadow-sm transition-shadow hover:shadow-float">
                    <div className="relative aspect-[5/2] bg-sunken">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {cover && <img src={cover} alt="" loading="lazy" className="h-full w-full object-cover" />}
                      <div className="absolute -bottom-6 left-4 grid h-14 w-14 place-items-center overflow-hidden rounded-card border border-line bg-white text-xl font-semibold text-ink shadow-sm">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {logo ? <img src={logo} alt="" loading="lazy" className="h-full w-full object-contain p-1" /> : i.name.slice(0, 1)}
                      </div>
                    </div>
                    <div className="space-y-1.5 p-4 pt-8">
                      <h2 className="font-semibold text-ink group-hover:underline">{i.name}</h2>
                      <p className="text-sm text-ink-muted">{TRADES.find((t) => t.key === i.vertical)?.label ?? i.trade}</p>
                      {i.rating && <RatingBadge rating={i.rating} className="text-sm text-ink" />}
                      {i.tagline && <p className="line-clamp-2 text-sm text-ink">{i.tagline}</p>}
                      <p className={cx("flex items-center gap-1.5 text-sm font-medium", i.next_slot ? "text-success" : "text-ink-muted")}>
                        <CalendarClock aria-hidden className="h-4 w-4" />
                        {i.next_slot ? <>Prochain créneau : {slotLabel(i.next_slot)}</> : "Pas de créneau en ligne sous 14 jours"}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-sm">
                        <span className="inline-flex items-center gap-1 text-ink-muted"><MapPin aria-hidden className="h-4 w-4" />{[i.postal_code, i.city].filter(Boolean).join(" ")}</span>
                        {i.price_from && <span className="font-semibold tabular-nums">{i.price_from}</span>}
                      </div>
                      <span className={buttonClass("primary", "sm", "mt-2 w-full")}>Réserver en ligne</span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {result && (result.page > 1 || result.has_more) && (
          <nav aria-label="Pages de résultats" className="mt-8 flex justify-center gap-3">
            {result.page > 1 && <Link className={buttonClass("secondary")} href={`/trouver${query(result.page - 1)}`}>Précédent</Link>}
            {result.has_more && <Link className={buttonClass("secondary")} href={`/trouver${query(result.page + 1)}`}>Suivant</Link>}
          </nav>
        )}
        <section className="mt-14 rounded-card border border-line bg-surface p-6 md:flex md:items-center md:justify-between md:gap-6">
          <div>
            <h2 className="font-semibold">Vous êtes professionnel ?</h2>
            <p className="mt-1 text-sm text-ink-muted">Créez votre page de réservation en quelques minutes et apparaissez dans l&apos;annuaire. Essai gratuit.</p>
          </div>
          <Link href="/inscription" className={buttonClass("primary", "md", "mt-4 md:mt-0")}>Créer ma page</Link>
        </section>
        <details className="mt-6 text-sm text-ink-muted">
          <summary className="cursor-pointer font-medium text-ink">Comment les résultats sont-ils classés ?</summary>
          <p className="mt-2 max-w-3xl">
            Selon vos critères (métier, lieu, nom, disponibilité), puis par proximité (même code postal d&apos;abord, puis les
            plus proches dans le même département), les fiches complètes avant les autres, puis par ancienneté. Aucun
            classement n&apos;est payant. Les professionnels présents ont choisi d&apos;apparaître dans l&apos;annuaire ; le
            rendez-vous est pris directement avec eux. <Link className="underline" href="/legal/cgu">Conditions d&apos;utilisation</Link>
          </p>
        </details>
      </main>
    </div>
  );
}
