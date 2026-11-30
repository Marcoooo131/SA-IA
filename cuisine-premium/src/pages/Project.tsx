import { CalendarClock, ChevronRight } from 'lucide-react';
import { useStore } from '../state/store';
import { progress } from '../domain/project';
import { formatEuros, summarize } from '../domain/budget';
import { formatDate, sortTasks, taskState, todayIso } from '../domain/tasks';
import type { Project as ProjectT } from '../domain/types';
import { href, type ProjectTab } from '../router';
import { AppHeader } from '../ui/AppHeader';
import { Card, Empty, Mono, Notice, ProgressBar } from '../ui/kit';
import { StepsTab } from './tabs/StepsTab';
import { BudgetTab } from './tabs/BudgetTab';
import { TasksTab } from './tabs/TasksTab';
import { SettingsTab } from './tabs/SettingsTab';

const TAB_LABELS: Record<ProjectTab, string> = {
  apercu: 'Aperçu',
  etapes: 'Étapes',
  budget: 'Budget',
  taches: 'Tâches',
  reglages: 'Réglages',
};

export function Project({ id, tab }: { id: string; tab: ProjectTab }) {
  const project = useStore((s) => s.projects.find((p) => p.id === id));

  if (!project) {
    return (
      <div>
        <AppHeader />
        <main className="mx-auto max-w-3xl px-4">
          <Empty title="Projet introuvable">
            Il a peut-être été supprimé, ou il est enregistré sur un autre appareil.{' '}
            <a className="font-semibold text-canard underline" href={href({ name: 'projects' })}>
              Retour à mes projets
            </a>
          </Empty>
        </main>
      </div>
    );
  }

  const pr = progress(project.steps);

  return (
    <div className="pb-16">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-4">
        <h1 className="break-words text-3xl font-extrabold">{project.name}</h1>
        <div className="mt-3 flex items-center gap-3">
          <ProgressBar value={pr.percent} label="Progression du projet" />
          <Mono className="text-sm">{pr.percent} %</Mono>
        </div>
        <p className="mt-1 text-sm text-pierre">
          {pr.current ? (
            <>
              Étape en cours : <strong className="text-ink">{pr.current.title}</strong> · {pr.done}/{pr.total} franchies
            </>
          ) : (
            'Toutes les étapes sont franchies. Bravo !'
          )}
        </p>

        <nav aria-label="Sections du projet" className="sticky top-0 z-10 -mx-4 mt-4 overflow-x-auto bg-sable/95 px-4 py-2 backdrop-blur">
          <ul className="flex gap-1">
            {(Object.keys(TAB_LABELS) as ProjectTab[]).map((t) => (
              <li key={t}>
                <a
                  href={href({ name: 'project', id, tab: t })}
                  aria-current={t === tab ? 'page' : undefined}
                  className={`block whitespace-nowrap rounded-xl px-3.5 py-2.5 text-[15px] font-semibold ${
                    t === tab ? 'bg-ink text-sable' : 'text-pierre hover:bg-sable-dark/60'
                  }`}
                >
                  {TAB_LABELS[t]}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="mt-4">
          {tab === 'apercu' && <Overview project={project} />}
          {tab === 'etapes' && <StepsTab project={project} />}
          {tab === 'budget' && <BudgetTab project={project} />}
          {tab === 'taches' && <TasksTab project={project} />}
          {tab === 'reglages' && <SettingsTab project={project} />}
        </div>
      </main>
    </div>
  );
}

function Overview({ project }: { project: ProjectT }) {
  const b = summarize(project);
  const today = todayIso();
  const urgent = sortTasks(project.tasks, today).filter((t) => {
    const s = taskState(t, today);
    return s === 'overdue' || s === 'soon';
  });
  const link = (tab: ProjectTab) => href({ name: 'project', id: project.id, tab });

  return (
    <div className="space-y-4">
      {b.alerts.map((a) => (
        <Notice key={a.message} tone={a.level}>
          {a.message}
        </Notice>
      ))}

      <Card>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Budget</h2>
          <a href={link('budget')} className="flex items-center text-sm font-semibold text-canard">
            Détail <ChevronRight aria-hidden className="size-4" />
          </a>
        </div>
        {project.budgetTotal === 0 ? (
          <p className="mt-2 text-pierre">
            Aucun budget défini.{' '}
            <a className="font-semibold text-canard underline" href={link('budget')}>
              Le fixer maintenant
            </a>
          </p>
        ) : (
          <>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
              <Stat label="Budget" value={formatEuros(b.total)} />
              <Stat label="Engagé" value={formatEuros(b.committed)} />
              <Stat label="Reste" value={formatEuros(b.remaining)} danger={b.remaining < 0} />
            </dl>
            <div className="mt-3">
              <ProgressBar
                value={b.usedPercent}
                tone={b.remaining < 0 ? 'danger' : b.usedPercent >= 90 ? 'terracotta' : 'canard'}
                label="Part du budget engagée"
              />
            </div>
          </>
        )}
      </Card>

      <Card>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">À faire cette semaine</h2>
          <a href={link('taches')} className="flex items-center text-sm font-semibold text-canard">
            Toutes <ChevronRight aria-hidden className="size-4" />
          </a>
        </div>
        {urgent.length === 0 ? (
          <p className="mt-2 text-pierre">Rien d'urgent. Ajoutez vos rendez-vous et échéances dans Tâches.</p>
        ) : (
          <ul className="mt-2 divide-y divide-sable-dark">
            {urgent.slice(0, 5).map((t) => (
              <li key={t.id} className="flex items-center gap-2 py-2">
                <CalendarClock aria-hidden className={`size-5 shrink-0 ${taskState(t, today) === 'overdue' ? 'text-danger' : 'text-ocre'}`} />
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                {t.due && (
                  <Mono className={`text-sm ${taskState(t, today) === 'overdue' ? 'text-danger' : 'text-pierre'}`}>{formatDate(t.due)}</Mono>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="text-lg font-bold">Conseil pour cette étape</h2>
        <p className="mt-2 text-pierre">{adviceFor(project)}</p>
      </Card>
    </div>
  );
}

function Stat({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="rounded-xl bg-sable px-1 py-2">
      <dt className="text-xs font-semibold uppercase tracking-wide text-pierre">{label}</dt>
      <dd className={`mt-0.5 font-mono text-[13px] font-semibold sm:text-base ${danger ? 'text-danger' : ''}`}>{value}</dd>
    </div>
  );
}

/** Conseils génériques par étape (contenu éditorial à aligner sur l'ebook). */
const ADVICE: Record<string, string> = {
  Inspiration: "Listez ce qui vous gêne dans la cuisine actuelle et ce que vous voulez absolument garder : c'est la base de tout le projet.",
  Mesures: 'Mesurez chaque mur à trois hauteurs, notez portes, fenêtres, radiateurs, arrivées d’eau, évacuations et prises. Une mesure douteuse se reprend.',
  Conception: 'Placez d’abord évier, cuisson et réfrigérateur, puis vérifiez que portes et tiroirs s’ouvrent sans se gêner.',
  Budget: 'Prévoyez une réserve pour les imprévus et n’oubliez pas livraison, pose, travaux et finitions.',
  'Recherche de fournisseurs': 'Demandez au moins trois devis sur le même plan et la même liste d’équipements pour pouvoir les comparer.',
  'Comparaison des devis': 'Vérifiez ce qui est inclus, en option ou absent (pose, dépose, raccordements, plan de travail). Le moins cher n’est pas toujours le plus économique.',
  Commande: 'Avant de signer, relisez dimensions, références, délais, conditions de paiement et garanties.',
  Préparation: 'Videz la pièce, protégez les sols et faites intervenir les professionnels pour l’électricité, la plomberie et la ventilation.',
  Travaux: 'Les travaux électriques, de gaz et de plomberie doivent être réalisés ou validés par des professionnels qualifiés.',
  Montage: 'Contrôlez chaque colis à la livraison et suivez la notice du fabricant pour la fixation des meubles hauts.',
  Finitions: 'Joints, réglages des portes et protection des chants : prenez le temps, c’est ce qui se voit tous les jours.',
  'Projet terminé': 'Gardez factures, notices et garanties au même endroit : elles serviront pour l’entretien et les éventuels recours.',
};

function adviceFor(project: ProjectT): string {
  const current = progress(project.steps).current;
  if (!current) return 'Projet terminé. Gardez factures, notices et garanties au même endroit.';
  return ADVICE[current.title] ?? 'Notez dans les Tâches ce qu’il faut faire pour franchir cette étape, avec une date.';
}
