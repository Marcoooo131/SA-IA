"use client";
import { AlertTriangle, Info, X, XCircle } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { DrawnCheck } from "@/components/motion";
import { HoldButton } from "@/components/motion/gestes";
import { useRelay } from "@/lib/relay";
import { NO_NETWORK } from "@/lib/api";
import { buzz, calm } from "@/lib/motion";
import { announce } from "@/lib/veanio";
import { Button } from "./actions";
import { cx } from "./cx";

type Kind = "error" | "info" | "success" | "warning";
const KIND: Record<Kind, { box: string; Icon: React.ComponentType<{ className?: string }> }> = {
  error: { box: "bg-danger-soft text-danger border-danger/20", Icon: XCircle },
  warning: { box: "bg-warning-soft text-warning border-warning/20", Icon: AlertTriangle },
  success: { box: "bg-success-soft text-success border-success/20", Icon: DrawnCheck },
  info: { box: "bg-info-soft text-info border-info/20", Icon: Info },
};

/** Réseau coupé : le bouton relance l'écran, et un nouvel essai part seul toutes les six secondes. */
function Retry() {
  useEffect(() => { const t = setInterval(announce, 6000); return () => clearInterval(t); }, []);
  return <button type="button" onClick={announce} className="press mt-1 inline-flex min-h-11 items-center font-semibold underline underline-offset-2">Réessayer</button>;
}

/** Message dans la page (erreur de formulaire, confirmation, information). */
export function Alert({ kind = "error", title, children, className }:
  { kind?: Kind; title?: ReactNode; children: ReactNode; className?: string }) {
  const { box, Icon } = KIND[kind];
  return (
    <div role={kind === "error" ? "alert" : "status"} className={cx("flex gap-2.5 rounded-control border px-3.5 py-3 text-sm", kind === "error" ? "nudge" : "fade-in", box, className)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 [&_a]:underline">
        {title && <p className="font-semibold">{title}</p>}
        <div className={title ? "mt-0.5" : undefined}>{children}</div>
        {children === NO_NETWORK && <Retry />}
      </div>
    </div>
  );
}

export type BadgeTone = "neutral" | "accent" | "good" | "bad" | "warning" | "info";
const TONE: Record<BadgeTone, string> = {
  neutral: "bg-sunken text-ink-muted",
  accent: "bg-signal-soft text-signal-strong",
  good: "bg-success-soft text-success",
  bad: "bg-danger-soft text-danger",
  warning: "bg-warning-soft text-warning",
  info: "bg-info-soft text-info",
};

export function Badge({ tone = "neutral", dot, children }: { tone?: BadgeTone; dot?: boolean; children: ReactNode }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", TONE[tone])}>
      {dot && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />}{children}
    </span>
  );
}

/** Zone vide : dit ce qui manque et propose l'action suivante. */
export function EmptyState({ title, children, action, icon }: { title: string; children?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-card border border-dashed border-line-strong px-6 py-10 text-center">
      {icon && <span aria-hidden className="mb-3 text-ink-subtle">{icon}</span>}
      <p className="font-medium text-ink">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-ink-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Squelette de chargement (évite les sauts de mise en page). */
export function Skeleton({ className }: { className?: string }) {
  const ref = useRelay<HTMLSpanElement>();
  return <span ref={ref} aria-hidden className={cx("shimmer block rounded-card bg-sunken", className)} />;
}

// ----------------------------------------------------------------------------- notifications éphémères

type Toast = { id: number; kind: Kind; text: string; href?: string; leaving?: boolean };
type Push = (text: string, kind?: Kind, href?: string) => void;
const ToastContext = createContext<Push>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const dismiss = useCallback((id: number) => {
    setToasts((t) => t.map((x) => (x.id === id ? { ...x, leaving: true } : x)));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), calm() ? 0 : 210);
  }, []);
  const push = useCallback<Push>((text, kind = "success", href) => {
    const id = Date.now() + Math.random();
    // Trois messages au plus, sans doublon : le dernier compte.
    setToasts((t) => [...t.filter((x) => x.text !== text).slice(-2), { id, kind, text, href }]);
    buzz(kind === "error" ? 24 : 8);
    setTimeout(() => dismiss(id), kind === "error" ? 6000 : 4200);
  }, [dismiss]);
  // Au-dessus des fenêtres ouvertes : le conteneur rejoint la couche supérieure du navigateur.
  useEffect(() => {
    const el = box.current;
    if (!el?.showPopover) return;
    if (toasts.length) { if (el.matches(":popover-open")) el.hidePopover(); el.showPopover(); } else if (el.matches(":popover-open")) el.hidePopover();
  }, [toasts.length]);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div ref={box} popover="manual" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tabbar,0px)+1rem)] top-auto z-50 m-0 w-full flex-col items-center gap-2 overflow-visible bg-transparent px-4 [&:popover-open]:flex">
        {toasts.map((t) => {
          const { Icon } = KIND[t.kind];
          const inner = <><Icon className={cx("h-5 w-5 shrink-0", t.kind === "error" ? "text-[#ff9b8f]" : t.kind === "success" ? "text-[#58d69a]" : "text-signal")} /><span className="min-w-0">{t.text}</span></>;
          const cls = cx("pointer-events-auto flex max-w-md items-center gap-3 rounded-full bg-ink py-3 pl-4 pr-5 text-sm font-medium text-white shadow-float", t.leaving ? "toast-out" : "toast-in");
          return t.href ? <a key={t.id} href={t.href} className={cls}>{inner}</a> : <button key={t.id} type="button" onClick={() => dismiss(t.id)} className={cx(cls, "text-left")}>{inner}</button>;
        })}
      </div>
    </ToastContext.Provider>
  );
}

// ----------------------------------------------------------------------------- fenêtres modales

/** Modale basée sur <dialog> : focus piégé, Échap et fond gérés par le navigateur. */
export function Modal({ open, onClose, title, children, footer, size = "md" }:
  { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size?: "sm" | "md" | "lg" }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open) { d.classList.remove("leaving"); if (!d.open) d.showModal(); return; }
    if (!d.open) return;
    if (calm()) { d.close(); return; }
    d.classList.add("leaving");
    const t = setTimeout(() => { d.classList.remove("leaving"); d.close(); }, 180);
    return () => clearTimeout(t);
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }} aria-label={title}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className={cx("veil modal-in m-auto w-[calc(100%-2rem)] rounded-frame bg-surface p-0 text-ink shadow-float backdrop:bg-[#0a1226]/45",
        { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl" }[size])}>
      <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
        <h2 className="text-base font-semibold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Fermer" className="press -m-3 rounded-full p-3.5 text-ink-muted hover:bg-sunken hover:text-ink"><X className="h-4 w-4" /></button>
      </div>
      <div className="px-5 py-4 text-sm">{children}</div>
      {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
    </dialog>
  );
}

/** Confirmation d'une action destructive : le bouton dit exactement ce qui va se passer. */
export function ConfirmDialog({ open, onCancel, onConfirm, title, children, confirmLabel, busy, safe }:
  { safe?: boolean; open: boolean; onCancel: () => void; onConfirm: () => void; title: string; children: ReactNode; confirmLabel: string; busy?: boolean }) {
  return (
    <Modal open={open} onClose={onCancel} title={title} size="sm"
      footer={<><Button variant="secondary" onClick={onCancel}>Annuler</Button>{safe ? <Button loading={!!busy} onClick={onConfirm}>{confirmLabel}</Button> : <HoldButton loading={busy} onConfirm={onConfirm}>{confirmLabel}</HoldButton>}</>}>
      {children}
      {!safe && <p className="mt-3 text-ink-muted">Restez appuyé sur le bouton pour confirmer.</p>}
    </Modal>
  );
}
