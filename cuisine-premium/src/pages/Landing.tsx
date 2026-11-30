import { ArrowRight, BookOpen, Calculator, CalendarCheck, FileSearch, LayoutGrid, ListChecks, ShieldCheck, Users } from 'lucide-react';
import { href } from '../router';
import { Tag } from '../ui/kit';

/** Schéma maison : plan de dessus d'une cuisine en L (aucune photo tant que les licences ne sont pas confirmées). */
function PlanIllustration() {
  return (
    <svg viewBox="0 0 320 240" role="img" aria-label="Schéma d'un plan de cuisine en L vu de dessus" className="h-auto w-full">
      <rect x="10" y="10" width="300" height="220" rx="6" fill="#fff" stroke="#1E2528" strokeWidth="6" />
      <path d="M200 230 a50 50 0 0 1 50 -50" fill="none" stroke="#6B7477" strokeDasharray="4 4" />
      <line x1="200" y1="230" x2="250" y2="230" stroke="#F3EEE6" strokeWidth="8" />
      <rect x="16" y="16" width="200" height="60" fill="#F3EEE6" stroke="#1E2528" strokeWidth="2" />
      <rect x="16" y="76" width="60" height="110" fill="#F3EEE6" stroke="#1E2528" strokeWidth="2" />
      {[56, 96, 136, 176].map((x) => (
        <line key={x} x1={x} y1="16" x2={x} y2="76" stroke="#1E2528" strokeWidth="1" />
      ))}
      <line x1="16" y1="131" x2="76" y2="131" stroke="#1E2528" strokeWidth="1" />
      <rect x="104" y="26" width="44" height="34" rx="6" fill="#fff" stroke="#2E6E7E" strokeWidth="2" />
      <circle cx="126" cy="43" r="3" fill="#2E6E7E" />
      {[
        [32, 36],
        [52, 36],
        [32, 56],
        [52, 56],
      ].map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="7" fill="none" stroke="#D2603A" strokeWidth="2" />
      ))}
      <rect x="150" y="120" width="110" height="50" rx="4" fill="#fff" stroke="#1E2528" strokeWidth="2" strokeDasharray="6 4" />
      <text x="205" y="150" textAnchor="middle" fontFamily="IBM Plex Mono" fontSize="11" fill="#6B7477">îlot ?</text>
      <line x1="16" y1="96" x2="216" y2="96" stroke="#D2603A" strokeWidth="1.5" />
      <text x="116" y="110" textAnchor="middle" fontFamily="IBM Plex Mono" fontSize="11" fontWeight="600" fill="#D2603A">
        mesure à confirmer
      </text>
    </svg>
  );
}

const NOW = [
  { icon: ListChecks, title: 'Les 12 étapes du projet', text: "De l'inspiration aux finitions, étapes personnalisables, l'étape en cours toujours visible." },
  { icon: Calculator, title: 'Budget prévu / réel', text: 'Enveloppes par poste, dépenses payées ou à venir, reste à dépenser et alertes avant le dépassement.' },
  { icon: CalendarCheck, title: 'Tâches et échéances', text: 'Ce qui est en retard, ce qui arrive cette semaine, le reste plus tard.' },
];

const NEXT = [
  { icon: FileSearch, title: 'Comparateur de devis', text: 'Postes inclus, options, oublis et questions à poser, sur une base équitable.' },
  { icon: LayoutGrid, title: 'Plan 2D de la pièce', text: 'Murs, ouvertures, meubles, cotes et conflits expliqués.' },
  { icon: Users, title: 'Professionnels vérifiés', text: 'Annuaire transparent et artisans aux documents contrôlés.' },
];

const FAQ = [
  {
    q: 'Faut-il des connaissances techniques ?',
    a: "Non. Le guide part de zéro et chaque terme technique est expliqué. L'Atelier vous dit à chaque instant où vous en êtes et quoi faire ensuite.",
  },
  {
    q: 'Où sont enregistrées mes données ?',
    a: "Pendant la bêta, uniquement sur votre appareil, dans votre navigateur. Rien n'est envoyé sur un serveur. Vous pouvez télécharger une sauvegarde à tout moment.",
  },
  {
    q: "L'Atelier remplace-t-il un professionnel ?",
    a: "Non. Il vous aide à préparer, comparer et suivre. L'électricité, le gaz, la plomberie, la ventilation et la structure doivent être validés par des professionnels qualifiés.",
  },
  {
    q: 'Combien ça coûte ?',
    a: "La bêta est gratuite. Les prix du guide et de l'abonnement seront annoncés au lancement ; rien n'est vendu pour le moment.",
  },
];

export function Landing() {
  return (
    <div className="pb-16">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
        <a href={href({ name: 'home' })} className="flex items-center gap-2">
          <img src="./favicon.svg" alt="" className="size-9" />
          <span className="font-display text-lg font-extrabold leading-tight">
            Ma cuisine <span className="text-terracotta">de A à Z</span>
          </span>
        </a>
        <a href={href({ name: 'projects' })} className="rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-sable">
          Ouvrir l'Atelier
        </a>
      </header>

      <section className="mx-auto grid max-w-5xl items-center gap-8 px-4 pt-6 sm:grid-cols-2 sm:pt-12">
        <div>
          <Tag tone="terracotta">Bêta gratuite</Tag>
          <h1 className="mt-3 text-[2.4rem] font-extrabold leading-[1.05] sm:text-5xl">
            Votre cuisine,
            <br />
            de l'idée à la pose.
          </h1>
          <p className="mt-4 text-lg text-pierre">
            Un guide complet pour comprendre et décider, et un atelier en ligne pour piloter votre projet : étapes, budget, tâches.
            Pensé pour ceux qui n'ont jamais conçu de cuisine.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href={href({ name: 'projects' })} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-ink px-5 font-semibold text-sable">
              Démarrer mon projet <ArrowRight aria-hidden className="size-5" />
            </a>
            <a href="#guide" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-sable-dark bg-white px-5 font-semibold">
              Découvrir le guide
            </a>
          </div>
          <p className="mt-3 text-sm text-pierre">Sans compte. Vos données restent sur votre appareil.</p>
        </div>
        <div className="rounded-3xl border border-sable-dark bg-white p-4 shadow-sm">
          <PlanIllustration />
        </div>
      </section>

      <section id="guide" className="mx-auto mt-16 max-w-5xl scroll-mt-4 px-4">
        <h2 className="text-3xl font-extrabold">Deux outils qui se complètent</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <article className="rounded-2xl border border-sable-dark bg-white p-5">
            <BookOpen aria-hidden className="size-7 text-terracotta" />
            <h3 className="mt-3 text-xl font-bold">Le guide « Ma cuisine de A à Z »</h3>
            <p className="mt-2 text-pierre">
              Besoins et budget, mesures, implantation, meubles, électroménager, matériaux, chantier, montage pas à pas et entretien. Schémas
              clairs, checklists et fiches pratiques.
            </p>
            <p className="mt-3 text-sm">
              <Tag tone="ocre">En relecture</Tag> <span className="text-pierre">disponible au lancement</span>
            </p>
          </article>
          <article className="rounded-2xl border border-sable-dark bg-white p-5">
            <ListChecks aria-hidden className="size-7 text-canard" />
            <h3 className="mt-3 text-xl font-bold">L'Atelier, votre espace projet</h3>
            <p className="mt-2 text-pierre">
              Tout votre projet au même endroit : où vous en êtes, ce qu'il reste à payer, ce qu'il faut faire cette semaine.
            </p>
            <p className="mt-3 text-sm">
              <Tag tone="ok">Disponible en bêta</Tag>
            </p>
          </article>
        </div>
      </section>

      <section className="mx-auto mt-16 max-w-5xl px-4">
        <h2 className="text-3xl font-extrabold">Déjà dans l'Atelier</h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-3">
          {NOW.map(({ icon: Icon, title, text }) => (
            <li key={title} className="rounded-2xl border border-sable-dark bg-white p-5">
              <Icon aria-hidden className="size-6 text-canard" />
              <h3 className="mt-2 text-lg font-bold">{title}</h3>
              <p className="mt-1 text-pierre">{text}</p>
            </li>
          ))}
        </ul>
        <h2 className="mt-12 text-2xl font-extrabold">En préparation</h2>
        <p className="mt-1 text-pierre">Annoncé honnêtement : ces fonctions ne sont pas encore disponibles.</p>
        <ul className="mt-4 grid gap-4 sm:grid-cols-3">
          {NEXT.map(({ icon: Icon, title, text }) => (
            <li key={title} className="rounded-2xl border border-dashed border-sable-dark p-5">
              <Icon aria-hidden className="size-6 text-pierre" />
              <h3 className="mt-2 text-lg font-bold">{title}</h3>
              <p className="mt-1 text-pierre">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto mt-16 max-w-5xl px-4">
        <div className="flex gap-3 rounded-2xl bg-ink p-5 text-sable">
          <ShieldCheck aria-hidden className="size-7 shrink-0 text-terracotta" />
          <div>
            <h2 className="text-xl font-bold">Nos engagements</h2>
            <p className="mt-1 text-sable/80">
              Aucun faux avis, aucun classement payé présenté comme indépendant, aucune norme inventée. Quand une validation professionnelle est
              nécessaire, nous le disons clairement.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto mt-16 max-w-3xl px-4">
        <h2 className="text-3xl font-extrabold">Questions fréquentes</h2>
        <div className="mt-4 divide-y divide-sable-dark rounded-2xl border border-sable-dark bg-white">
          {FAQ.map(({ q, a }) => (
            <details key={q} className="group p-4">
              <summary className="cursor-pointer list-none font-semibold marker:hidden">
                <span className="flex items-center justify-between gap-3">
                  {q}
                  <span aria-hidden className="text-xl text-pierre transition group-open:rotate-45">+</span>
                </span>
              </summary>
              <p className="mt-2 text-pierre">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <footer className="mx-auto mt-16 max-w-5xl px-4 text-sm text-pierre">
        <p>Ma cuisine de A à Z — projet en cours de construction. Version bêta 0.1, aucune vente à ce jour.</p>
      </footer>
    </div>
  );
}
