import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "accent" | "brand";
export type ButtonSize = "sm" | "md" | "lg";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "relief sheen [--edge:#050b1c] bg-ink text-white hover:bg-[#1c2c50]",
  secondary: "bg-surface text-ink border border-line-strong shadow-[0_1px_1px_rgb(20_33_61/0.04)] hover:border-ink/50 hover:bg-sunken/60",
  ghost: "text-ink-muted hover:bg-sunken hover:text-ink",
  danger: "bg-surface text-danger border border-danger/30 hover:bg-danger-soft",
  // Accent : orange foncé avec texte blanc (6,0:1). L'orange clair n'accepte que du texte ink.
  accent: "relief sheen [--edge:#6b2c04] bg-signal-strong text-white hover:bg-signal-strong/90",
  // Couleur de l'entreprise cliente (pages de réservation) ; --brand-fg garantit le contraste.
  brand: "sheen bg-[var(--brand)] text-[var(--brand-fg)] hover:opacity-90",
};
const SIZES: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-sm gap-1.5",
  md: "h-11 px-4 text-sm gap-2",
  lg: "h-[52px] px-6 text-base gap-2",
};

export const buttonClass = (variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) =>
  cx("inline-flex select-none items-center justify-center rounded-control font-medium press",
    "disabled:cursor-not-allowed disabled:opacity-50", VARIANTS[variant], SIZES[size], className);

/** Avec `onClick`, un bouton n'envoie jamais le formulaire qui l'entoure (sauf `type="submit"` écrit). `loading` : le bouton s'aplatit en barre de progression. `done` : il se rouvre en vert avec ce texte. */
export function Button({ variant = "primary", size = "md", className, loading, done, icon, children, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize; loading?: boolean; done?: string | false; icon?: ReactNode }) {
  const waits = loading !== undefined;
  return (
    <button type={p.onClick ? "button" : undefined} {...p} disabled={p.disabled || loading || !!done} aria-busy={loading || undefined} data-loading={(loading && !done) || undefined} data-done={!!done || undefined}
      className={buttonClass(variant, size, cx(waits && "loadable relative", className))}>
      {loading ? <span className="load-calm"><ThreadWait /></span> : icon}{children}
      {waits && <span aria-hidden className="load-bar" />}{done && <span role="status" className="load-done rounded-control">{done}</span>}
    </button>
  );
}

/** Attente dans un bouton : le point orange du logo rejoint son anneau, en boucle. */
function ThreadWait() {
  return (
    <svg aria-hidden viewBox="0 0 40 22" className="thread-wait h-[18px] w-8 shrink-0 overflow-visible" fill="none" stroke="currentColor" strokeWidth={2.8} strokeLinecap="round">
      <path d="M5 16C16 16 14 7 25.5 7" opacity={0.28} /><path d="M5 16C16 16 14 7 25.5 7" pathLength={1} className="cta-line" /><circle cx={31} cy={7} r={5.2} /><circle r={3.6} stroke="none" className="cta-dot" />
    </svg>
  );
}

/** Lien présenté comme un bouton (navigation). */
export function ButtonLink({ variant = "primary", size = "md", className, children, ...p }:
  AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <a {...p} className={buttonClass(variant, size, className)}>{children}</a>;
}

export function IconButton({ label, className, children, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} {...p}
      className={cx("inline-grid h-10 w-10 place-items-center rounded-control text-ink-muted press hover:bg-sunken hover:text-ink disabled:opacity-50", className)}>
      {children}
    </button>
  );
}

export function TextLink({ className, ...p }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...p} className={cx("font-medium text-signal-strong underline decoration-signal-strong/30 underline-offset-2 hover:decoration-signal-strong", className)} />;
}

export function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <span role={label ? "status" : undefined} className="inline-flex items-center gap-2">
      <span aria-hidden className={cx("h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none", className)} />
      {label && <span className="text-sm text-ink-muted">{label}</span>}
    </span>
  );
}
