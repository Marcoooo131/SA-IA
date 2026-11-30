import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { useStore } from '../../state/store';
import type { Project, Step, StepStatus } from '../../domain/types';
import { Button, Card, IconButton, Input, Select } from '../../ui/kit';

const STATUS: Record<StepStatus, { label: string; dot: string }> = {
  todo: { label: 'À venir', dot: 'border-2 border-sable-dark bg-white' },
  doing: { label: 'En cours', dot: 'bg-canard ring-4 ring-canard/20' },
  done: { label: 'Terminée', dot: 'bg-ok' },
  skipped: { label: 'Sans objet', dot: 'bg-pierre/40' },
};

export function StepsTab({ project }: { project: Project }) {
  const addStep = useStore((s) => s.addStep);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');

  function onAdd(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    addStep(project.id, title);
    setTitle('');
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-pierre">Marquez chaque étape au fur et à mesure.</p>
        <Button variant={editing ? 'primary' : 'secondary'} onClick={() => setEditing((v) => !v)}>
          {editing ? (
            <>
              <Check aria-hidden className="size-5" /> Terminé
            </>
          ) : (
            <>
              <Pencil aria-hidden className="size-5" /> Personnaliser
            </>
          )}
        </Button>
      </div>

      <Card className="p-2 sm:p-3">
        <ol>
          {project.steps.map((step, i) => (
            <StepRow key={step.id} project={project} step={step} index={i} editing={editing} />
          ))}
        </ol>
        {project.steps.length === 0 && <p className="p-3 text-pierre">Aucune étape. Ajoutez-en une ci-dessous.</p>}
      </Card>

      {editing && (
        <Card>
          <form onSubmit={onAdd} className="flex gap-2">
            <label className="sr-only" htmlFor="new-step">
              Nouvelle étape
            </label>
            <Input id="new-step" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Nouvelle étape" maxLength={80} />
            <Button type="submit" disabled={!title.trim() || project.steps.length >= 40}>
              <Plus aria-hidden className="size-5" /> Ajouter
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}

function StepRow({ project, step, index, editing }: { project: Project; step: Step; index: number; editing: boolean }) {
  const setStatus = useStore((s) => s.setStepStatus);
  const rename = useStore((s) => s.renameStep);
  const remove = useStore((s) => s.removeStep);
  const move = useStore((s) => s.moveStep);
  const st = STATUS[step.status];

  return (
    <li className="flex items-center gap-3 rounded-xl px-2 py-2 even:bg-sable/40">
      <span aria-hidden className={`size-4 shrink-0 rounded-full ${st.dot}`} />
      {editing ? (
        <>
          <label className="sr-only" htmlFor={`step-${step.id}`}>
            Nom de l'étape {index + 1}
          </label>
          <Input
            id={`step-${step.id}`}
            defaultValue={step.title}
            maxLength={80}
            onBlur={(e) => rename(project.id, step.id, e.target.value)}
          />
          <IconButton label="Monter" disabled={index === 0} onClick={() => move(project.id, index, -1)}>
            <ArrowUp className="size-5" />
          </IconButton>
          <IconButton label="Descendre" disabled={index === project.steps.length - 1} onClick={() => move(project.id, index, 1)}>
            <ArrowDown className="size-5" />
          </IconButton>
          <IconButton
            label={`Supprimer l'étape ${step.title}`}
            className="hover:text-danger"
            onClick={() => {
              if (window.confirm(`Supprimer l'étape « ${step.title} » ?`)) remove(project.id, step.id);
            }}
          >
            <Trash2 className="size-5" />
          </IconButton>
        </>
      ) : (
        <>
          <span className={`min-w-0 flex-1 break-words ${step.status === 'done' || step.status === 'skipped' ? 'text-pierre line-through decoration-pierre/40' : ''} ${step.status === 'doing' ? 'font-bold' : ''}`}>
            {step.title}
          </span>
          <label className="sr-only" htmlFor={`status-${step.id}`}>
            Statut de l'étape {step.title}
          </label>
          <Select
            id={`status-${step.id}`}
            value={step.status}
            onChange={(e) => setStatus(project.id, step.id, e.target.value as StepStatus)}
            compact
          >
            {(Object.keys(STATUS) as StepStatus[]).map((k) => (
              <option key={k} value={k}>
                {STATUS[k].label}
              </option>
            ))}
          </Select>
        </>
      )}
    </li>
  );
}
