import { cloneElement, useId } from 'react';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactElement, ReactNode, SelectHTMLAttributes } from 'react';
import { AlertTriangle, Info } from 'lucide-react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-ink text-sable hover:bg-black',
  secondary: 'bg-white text-ink border border-sable-dark hover:border-ink',
  ghost: 'text-ink hover:bg-sable-dark/60',
  danger: 'bg-white text-danger border border-danger/40 hover:bg-danger hover:text-white',
};

export function Button({
  variant = 'primary',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 font-semibold transition disabled:opacity-40 ${VARIANTS[variant]} ${className}`}
    />
  );
}

export function IconButton({ label, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={`inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-pierre transition hover:bg-sable-dark/60 hover:text-ink disabled:opacity-30 ${className}`}
    />
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-sable-dark bg-white p-4 sm:p-5 ${className}`}>{children}</section>;
}

/** Libellé relié explicitement à son champ (id), aide reliée par aria-describedby. */
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactElement<{ id?: string; 'aria-describedby'?: string }> }) {
  const auto = useId();
  const id = children.props.id ?? auto;
  const hintId = `${id}-aide`;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">
        {label}
      </label>
      {cloneElement(children, { id, 'aria-describedby': hint ? hintId : undefined })}
      {hint && (
        <p id={hintId} className="mt-1 text-sm text-pierre">
          {hint}
        </p>
      )}
    </div>
  );
}

const inputCls =
  'w-full min-h-11 rounded-xl border border-sable-dark bg-white px-3 py-2 text-ink placeholder:text-pierre/70 focus:border-canard focus:outline-none';

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputCls} ${props.className ?? ''}`} />;
}

export function Select({ compact, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { compact?: boolean }) {
  // compact : liste courte en bout de ligne (ne prend pas toute la largeur)
  const cls = compact
    ? 'min-h-11 w-[8.5rem] shrink-0 rounded-xl border border-sable-dark bg-white px-2 text-sm text-ink focus:border-canard focus:outline-none'
    : inputCls;
  return <select {...props} className={`${cls} ${props.className ?? ''}`} />;
}

export function Mono({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`whitespace-nowrap font-mono tabular-nums ${className}`}>{children}</span>;
}

/** Étiquette de fiabilité, reprise de l'ebook. */
export function Tag({ tone, children }: { tone: 'canard' | 'terracotta' | 'ocre' | 'ink' | 'ok'; children: ReactNode }) {
  const tones = {
    canard: 'bg-canard/10 text-canard',
    terracotta: 'bg-terracotta/10 text-terracotta-dark',
    ocre: 'bg-ocre/10 text-ocre',
    ink: 'bg-sable text-ink',
    ok: 'bg-ok/10 text-ok',
  };
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function ProgressBar({ value, tone = 'canard', label }: { value: number; tone?: 'canard' | 'terracotta' | 'danger'; label: string }) {
  const color = { canard: 'bg-canard', terracotta: 'bg-terracotta', danger: 'bg-danger' }[tone];
  const v = Math.max(0, Math.min(100, value));
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} className="h-2.5 w-full overflow-hidden rounded-full bg-sable-dark">
      <div className={`h-full rounded-full ${color} transition-all`} style={{ width: `${v}%` }} />
    </div>
  );
}

export function Notice({ tone, children }: { tone: 'info' | 'warning' | 'danger'; children: ReactNode }) {
  const styles = {
    info: 'border-canard bg-canard/5 text-ink',
    warning: 'border-ocre bg-ocre/5 text-ink',
    danger: 'border-danger bg-danger/5 text-danger',
  };
  const Icon = tone === 'info' ? Info : AlertTriangle;
  return (
    <div role={tone === 'info' ? 'note' : 'alert'} className={`flex gap-3 rounded-xl border-l-4 px-3 py-2.5 text-[15px] ${styles[tone]}`}>
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-sable-dark bg-white/60 px-4 py-8 text-center">
      <p className="font-display text-lg font-bold">{title}</p>
      {children && <div className="mt-1 text-pierre">{children}</div>}
    </div>
  );
}
