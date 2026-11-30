import { useRef, useState, type FormEvent } from 'react';
import { ChevronRight, Download, Plus, Upload } from 'lucide-react';
import { useStore } from '../state/store';
import { progress } from '../domain/project';
import { formatEuros, parseEuros, summarize } from '../domain/budget';
import { makeBackup, parseBackup } from '../domain/schema';
import { go, href } from '../router';
import { Button, Card, Empty, Field, Input, Mono, Notice, ProgressBar } from '../ui/kit';
import { AppHeader } from '../ui/AppHeader';

export function downloadBackup(projects: ReturnType<typeof useStore.getState>['projects']) {
  const blob = new Blob([JSON.stringify(makeBackup(projects), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `atelier-cuisine-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Projects() {
  const projects = useStore((s) => s.projects);
  const create = useStore((s) => s.create);
  const importProjects = useStore((s) => s.importProjects);
  const [name, setName] = useState('');
  const [budget, setBudget] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(projects.length === 0);
  const fileRef = useRef<HTMLInputElement>(null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const cents = budget.trim() === '' ? 0 : parseEuros(budget);
    if (cents === null) {
      setError('Montant non reconnu. Exemple : 12 000');
      return;
    }
    const id = create(name, cents);
    go({ name: 'project', id, tab: 'apercu' });
  }

  async function onImport(file: File | undefined) {
    if (!file) return;
    setMessage(null);
    if (file.size > 5 * 1024 * 1024) {
      setError('Fichier trop volumineux pour une sauvegarde (5 Mo maximum).');
      return;
    }
    const r = parseBackup(await file.text());
    if (!r.ok) {
      setError(r.error);
      return;
    }
    const n = importProjects(r.projects);
    setError(null);
    setMessage(`${n} projet${n > 1 ? 's' : ''} importé${n > 1 ? 's' : ''}.`);
  }

  return (
    <div className="pb-16">
      <AppHeader />
      <main className="mx-auto max-w-3xl space-y-5 px-4">
        <div className="flex items-end justify-between gap-3">
          <h1 className="text-3xl font-extrabold">Mes projets</h1>
          {!showForm && (
            <Button onClick={() => setShowForm(true)}>
              <Plus aria-hidden className="size-5" /> Nouveau
            </Button>
          )}
        </div>

        <Notice tone="info">
          Bêta : vos projets sont enregistrés <strong>sur cet appareil uniquement</strong>. Pensez à télécharger une sauvegarde de temps en
          temps.
        </Notice>
        {error && <Notice tone="danger">{error}</Notice>}
        {message && <Notice tone="info">{message}</Notice>}

        {showForm && (
          <Card>
            <form onSubmit={onSubmit} className="space-y-4">
              <h2 className="text-xl font-bold">Nouveau projet</h2>
              <Field label="Nom du projet">
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Cuisine de l'appartement" maxLength={120} autoFocus />
              </Field>
              <Field label="Budget total (€)" hint="Facultatif, modifiable plus tard. Comptez tout : meubles, équipements, travaux, pose.">
                <Input value={budget} onChange={(e) => { setBudget(e.target.value); setError(null); }} inputMode="decimal" placeholder="12 000" />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button type="submit">Créer le projet</Button>
                {projects.length > 0 && (
                  <Button variant="ghost" onClick={() => setShowForm(false)}>
                    Annuler
                  </Button>
                )}
              </div>
            </form>
          </Card>
        )}

        {projects.length === 0 && !showForm && <Empty title="Aucun projet pour l'instant" />}

        <ul className="space-y-3">
          {projects.map((p) => {
            const pr = progress(p.steps);
            const b = summarize(p);
            return (
              <li key={p.id}>
                <a href={href({ name: 'project', id: p.id, tab: 'apercu' })} className="block rounded-2xl border border-sable-dark bg-white p-4 transition hover:border-ink">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="truncate text-lg font-bold">{p.name}</h2>
                      <p className="text-sm text-pierre">
                        {pr.current ? `Étape : ${pr.current.title}` : 'Toutes les étapes sont franchies'}
                      </p>
                    </div>
                    <ChevronRight aria-hidden className="size-5 shrink-0 text-pierre" />
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <ProgressBar value={pr.percent} label={`Progression de ${p.name}`} />
                    <Mono className="text-sm">{pr.percent} %</Mono>
                  </div>
                  {p.budgetTotal > 0 && (
                    <p className={`mt-2 text-sm ${b.remaining < 0 ? 'text-danger' : 'text-pierre'}`}>
                      Reste à engager : <Mono>{formatEuros(b.remaining)}</Mono>
                    </p>
                  )}
                </a>
              </li>
            );
          })}
        </ul>

        <Card className="space-y-3">
          <h2 className="font-bold">Sauvegarde</h2>
          <p className="text-sm text-pierre">Un fichier pour garder vos projets à l'abri ou les retrouver sur un autre appareil.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={projects.length === 0} onClick={() => downloadBackup(projects)}>
              <Download aria-hidden className="size-5" /> Télécharger
            </Button>
            <Button variant="secondary" onClick={() => fileRef.current?.click()}>
              <Upload aria-hidden className="size-5" /> Importer
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                void onImport(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>
        </Card>
      </main>
    </div>
  );
}
