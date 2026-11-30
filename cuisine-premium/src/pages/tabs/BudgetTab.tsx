import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useStore } from '../../state/store';
import { formatEuros, parseEuros, summarize } from '../../domain/budget';
import { formatDate, todayIso } from '../../domain/tasks';
import { CATEGORIES, CATEGORY_LABELS, type Category, type ExpenseStatus, type Project } from '../../domain/types';
import { Button, Card, Empty, Field, IconButton, Input, Mono, Notice, ProgressBar, Select } from '../../ui/kit';

export function BudgetTab({ project }: { project: Project }) {
  const b = summarize(project);
  return (
    <div className="space-y-4">
      {b.alerts.map((a) => (
        <Notice key={a.message} tone={a.level}>
          {a.message}
        </Notice>
      ))}
      <TotalCard project={project} />
      <ExpenseForm project={project} />
      <ExpenseList project={project} />
      <CategoryCard project={project} />
    </div>
  );
}

function TotalCard({ project }: { project: Project }) {
  const patch = useStore((s) => s.patch);
  const b = summarize(project);
  const [value, setValue] = useState(project.budgetTotal ? String(project.budgetTotal / 100).replace('.', ',') : '');
  const [error, setError] = useState(false);

  function save() {
    const cents = value.trim() === '' ? 0 : parseEuros(value);
    if (cents === null) return setError(true);
    setError(false);
    patch(project.id, { budgetTotal: cents });
  }

  return (
    <Card className="space-y-3">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Field label="Budget total (€)">
            <Input value={value} inputMode="decimal" placeholder="12 000" onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} aria-invalid={error} />
          </Field>
        </div>
        <Button onClick={save}>Enregistrer</Button>
      </div>
      {!error && <p className="text-sm text-pierre">Tout compris : meubles, équipements, travaux, pose, livraison.</p>}
      {error && <p className="text-sm text-danger">Montant non reconnu. Exemple : 12 000 ou 12 000,50</p>}
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Line label="Payé" value={b.paid} />
        <Line label="À venir" value={b.upcoming} />
        <Line label="Engagé" value={b.committed} />
        <Line label="Reste" value={b.remaining} danger={b.remaining < 0} />
      </dl>
      {project.budgetTotal > 0 && (
        <ProgressBar value={b.usedPercent} tone={b.remaining < 0 ? 'danger' : b.usedPercent >= 90 ? 'terracotta' : 'canard'} label="Part du budget engagée" />
      )}
    </Card>
  );
}

function Line({ label, value, danger }: { label: string; value: number; danger?: boolean }) {
  return (
    <div className="rounded-xl bg-sable px-3 py-2">
      <dt className="text-xs font-semibold uppercase tracking-wide text-pierre">{label}</dt>
      <dd className={`font-mono font-semibold ${danger ? 'text-danger' : ''}`}>{formatEuros(value)}</dd>
    </div>
  );
}

function ExpenseForm({ project }: { project: Project }) {
  const add = useStore((s) => s.addExpense);
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<Category>('meubles');
  const [status, setStatus] = useState<ExpenseStatus>('upcoming');
  const [date, setDate] = useState(todayIso());
  const [supplier, setSupplier] = useState('');
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const cents = parseEuros(amount);
    if (!label.trim()) return setError('Indiquez ce que vous payez.');
    if (cents === null || cents === 0) return setError('Montant non reconnu. Exemple : 1 250,90');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('Date invalide.');
    add(project.id, { label: label.trim(), amount: cents, category, status, date, supplier: supplier.trim() });
    setLabel('');
    setAmount('');
    setSupplier('');
    setError(null);
  }

  return (
    <Card>
      <form onSubmit={onSubmit} className="space-y-3">
        <h2 className="text-lg font-bold">Ajouter une dépense</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Quoi ?">
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Acompte meubles" maxLength={120} />
          </Field>
          <Field label="Montant (€)">
            <Input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="1 250,90" />
          </Field>
          <Field label="Poste">
            <Select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Statut">
            <Select value={status} onChange={(e) => setStatus(e.target.value as ExpenseStatus)}>
              <option value="upcoming">À venir (devis signé, échéance…)</option>
              <option value="paid">Déjà payé</option>
            </Select>
          </Field>
          <Field label="Date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Fournisseur (facultatif)">
            <Input value={supplier} onChange={(e) => setSupplier(e.target.value)} maxLength={120} />
          </Field>
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <Button type="submit">
          <Plus aria-hidden className="size-5" /> Ajouter
        </Button>
      </form>
    </Card>
  );
}

function ExpenseList({ project }: { project: Project }) {
  const toggle = useStore((s) => s.toggleExpense);
  const remove = useStore((s) => s.removeExpense);
  const list = project.expenses.slice().sort((a, b) => (a.date < b.date ? 1 : -1));

  if (list.length === 0) return <Empty title="Aucune dépense">Ajoutez acomptes, factures et paiements à venir.</Empty>;

  return (
    <Card className="p-2 sm:p-3">
      <h2 className="px-2 pt-2 text-lg font-bold">Dépenses</h2>
      <ul className="divide-y divide-sable-dark">
        {list.map((e) => (
          <li key={e.id} className="flex items-center gap-2 px-2 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{e.label}</p>
              <p className="text-sm text-pierre">
                {CATEGORY_LABELS[e.category]} · {formatDate(e.date)}
                {e.supplier && ` · ${e.supplier}`}
              </p>
            </div>
            <div className="text-right">
              <Mono className="block font-semibold">{formatEuros(e.amount)}</Mono>
              <button
                type="button"
                onClick={() => toggle(project.id, e.id)}
                className={`mt-0.5 rounded-full px-2 py-1 font-mono text-[11px] font-semibold uppercase ${e.status === 'paid' ? 'bg-ok/10 text-ok' : 'bg-ocre/10 text-ocre'}`}
                aria-label={`${e.status === 'paid' ? 'Payé' : 'À venir'} — changer le statut de ${e.label}`}
              >
                {e.status === 'paid' ? 'Payé' : 'À venir'}
              </button>
            </div>
            <IconButton
              label={`Supprimer la dépense ${e.label}`}
              className="hover:text-danger"
              onClick={() => {
                if (window.confirm(`Supprimer « ${e.label} » ?`)) remove(project.id, e.id);
              }}
            >
              <Trash2 className="size-5" />
            </IconButton>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function CategoryCard({ project }: { project: Project }) {
  const setPlanned = useStore((s) => s.setPlanned);
  const b = summarize(project);

  return (
    <Card className="space-y-3">
      <div>
        <h2 className="text-lg font-bold">Prévu / réel par poste</h2>
        <p className="text-sm text-pierre">Facultatif : fixez une enveloppe par poste pour être prévenu en cas de dépassement.</p>
      </div>
      <ul className="space-y-3">
        {b.categories.map((c) => (
          <li key={c.category} className="rounded-xl bg-sable/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">{c.label}</span>
              <Mono className={`text-sm ${c.over ? 'font-semibold text-danger' : 'text-pierre'}`}>{formatEuros(c.committed)}</Mono>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <label className="shrink-0 text-sm text-pierre" htmlFor={`planned-${c.category}`}>
                Prévu
              </label>
              <Input
                id={`planned-${c.category}`}
                key={`${c.category}-${c.planned}`}
                defaultValue={c.planned ? String(c.planned / 100).replace('.', ',') : ''}
                inputMode="decimal"
                placeholder="—"
                className="min-h-10 py-1"
                onBlur={(e) => {
                  const v = e.target.value.trim() === '' ? 0 : parseEuros(e.target.value);
                  if (v !== null) setPlanned(project.id, c.category, v);
                  else e.target.value = c.planned ? String(c.planned / 100).replace('.', ',') : '';
                }}
              />
            </div>
            {c.planned > 0 && (
              <div className="mt-2">
                <ProgressBar value={(c.committed / c.planned) * 100} tone={c.over ? 'danger' : 'canard'} label={`${c.label} : part de l'enveloppe engagée`} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
