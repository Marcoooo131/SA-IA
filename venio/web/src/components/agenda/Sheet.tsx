"use client";
// Panneau : à droite sur ordinateur, en bas de l'écran sur téléphone. <dialog> gère le focus et Échap.
import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

export function Sheet({ title, subtitle, onClose, children, footer }: { title: ReactNode; subtitle?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; };
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}
      aria-label={typeof title === "string" ? title : "Détail"} className="agenda-sheet">
      <div className="flex h-full max-h-[inherit] flex-col">
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0"><h2 className="truncate text-lg font-semibold">{title}</h2>{subtitle && <div className="mt-0.5 text-sm text-ink-muted">{subtitle}</div>}</div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="-m-2 rounded-control p-2 text-ink-muted hover:bg-sunken hover:text-ink"><X className="h-5 w-5" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
        {footer && <div className="border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </dialog>
  );
}
