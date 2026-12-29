import { Cta } from "@/components/site/Cta";
import { Baby, Car, Compass, Dog, Dumbbell, Gem, Hammer, KeyRound, Leaf, type LucideIcon, School, Scissors, Sparkles, SprayCan, Truck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "@/components/site/SiteChrome";
import { cx } from "@/components/ui";
import { LANDING, SECTORS } from "@/content/secteurs";
import { LANGUE } from "@/langues/langue";

export const metadata: Metadata = {
  title: "Veanio par métier : 14 parcours de réservation",
  description: "Coiffure, ongles, artisans, garages, ménage, crèches, immobilier : les questions, prestations et durées de votre métier sont déjà prêtes dans Veanio.",
};

const ICONS: Record<string, LucideIcon> = { artisans: Hammer, garages: Car, coiffure: Scissors, ongles: Gem, menage: SprayCan, "garde-enfants": Baby, creche: School, "pet-sitting": Dog, "bien-etre": Leaf, sport: Dumbbell, coaching: Compass, immobilier: KeyRound, demenagement: Truck, independants: Sparkles };

export default function SectorsPage() {
  return (
    <>
      <PageHero eyebrow="Veanio par métier" title="Un parcours qui parle votre métier."
        intro="Chaque entreprise part d'un modèle prêt à l'emploi. Vous changez les questions, les conditions et les prestations proposées sans rien coder.">
        <nav aria-label="Secteurs" className="flex flex-wrap gap-2 text-sm">
          {SECTORS.map((s) => <a key={s.id} href={`#${s.id}`} className="rounded-full border border-line bg-surface px-3 py-1.5 text-ink-muted hover:text-ink">{s.name}</a>)}
        </nav>
      </PageHero>
      {SECTORS.map(({ id, name, who, questions, appointments, example }, i) => { const Icon = ICONS[id]; return (
        <section key={id} id={id} className={cx("scroll-mt-20", i % 2 === 0 && "border-y border-line bg-surface")}>
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 lg:grid-cols-[minmax(0,13fr)_minmax(0,21fr)]">
            <div>
              <Icon aria-hidden className="h-8 w-8 text-signal-strong" strokeWidth={1.5} />
              <h2 className="mt-4 font-display text-3xl font-semibold text-ink md:text-4xl">{name}</h2>
              <p className="mt-3 text-ink-muted">{who}</p>
              <p className="mt-6 font-semibold text-ink">Rendez-vous proposés</p>
              <p className="mt-1 text-ink-muted">{appointments}</p>
              <p className="mt-6 border-l-2 border-signal pl-4 text-ink">{example}</p>
              {LANGUE === "fr" && LANDING[id] && <Link href={`/${LANDING[id]}`} className="mt-6 inline-block font-medium text-ink underline underline-offset-2">Tout savoir sur Veanio pour ce métier</Link>}
            </div>
            <div className="rounded-frame border border-line bg-paper p-6">
              <p className="text-sm font-semibold text-ink">Exemple de parcours (modèle livré)</p>
              <ol className="mt-4 space-y-3">
                {questions.map((q, n) => (
                  <li key={q} className="flex gap-3">
                    <span className="tabular grid h-6 w-6 shrink-0 place-items-center rounded-full border border-line-strong text-xs text-ink-muted">{n + 1}</span>
                    <span className="text-ink">{q}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-5 text-xs text-ink-subtle">Puis : choix du créneau, coordonnées, confirmation.</p>
            </div>
          </div>
        </section>
      ); })}
      <div className="mx-auto max-w-6xl px-5 py-20 text-center">
        <h2 className="font-display text-4xl font-semibold text-ink">Votre métier n&apos;est pas dans la liste ?</h2>
        <p className="mx-auto mt-4 max-w-xl text-ink-muted">Le modèle générique s&apos;adapte à toute activité qui commence par un premier rendez-vous.</p>
        <Cta href="/inscription" tone="ink" className="mt-8">Essai gratuit</Cta>
      </div>
    </>
  );
}
