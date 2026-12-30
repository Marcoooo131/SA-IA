"use client";
// Panneau : à droite sur ordinateur, en bas de l'écran sur téléphone, où il se referme en le tirant vers le bas.
// <dialog> gère le focus et Échap.
import { X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/actions";
import { calm } from "@/lib/motion";
import { useBack, useUnsaved } from "@/lib/retour";

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const phone = () => window.matchMedia("(max-width: 767px)").matches;

/** `guard` : panneau où l'on écrit. Le fermer après avoir tapé quelque chose demande d'abord  */
export function Sheet({ title, subtitle, onClose, children, footer, bare, guard }: { title: ReactNode; subtitle?: ReactNode; onClose: () => void | Promise<void>; children: ReactNode; footer?: ReactNode; bare?: boolean; guard?: boolean }) {
  const [typed, setTyped] = useState(false), [asking, setAsking] = useState(false), dirty = !!guard && typed;
  useUnsaved(dirty);
  const ref = useRef<HTMLDialogElement>(null);
  const leaving = useRef(false);
  const drag = useRef<{ y: number; at: number; dy: number } | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) {
      d.showModal();
      if (!calm()) d.animate(phone() ? [{ transform: "translateY(100%)" }, { transform: "none" }] : [{ transform: "translateX(60px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: phone() ? 460 : 360, easing: EASE });
    }
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; };
  }, []);

  /** Referme vers le bord d'où le panneau est venu, puis prévient la page. */
  const leave = useCallback((from = 0, sure = false) => {
    const d = ref.current;
    if (leaving.current) return;
    if (dirty && !sure) { d!.style.transform = ""; setAsking(true); return; }
    if (!d || calm()) { onClose(); return; }
    leaving.current = true;
    d.classList.add("leaving");
    const a = d.animate(phone() ? [{ transform: `translateY(${from}px)` }, { transform: "translateY(100%)" }] : [{ transform: "none", opacity: 1 }, { transform: "translateX(48px)", opacity: 0 }], { duration: 210, easing: "cubic-bezier(0.5, 0, 0.9, 0.4)", fill: "forwards" });
    // La page peut refuser (note impossible à enregistrer) : le panneau revient alors, avec l'explication.
    a.onfinish = () => { void Promise.resolve(onClose()).then(() => setTimeout(() => { leaving.current = false; if (d.isConnected) { a.cancel(); d.classList.remove("leaving"); } }, 60)); };
  }, [onClose, dirty]);
  useBack(() => { leave(); return !dirty; });

  const down = (e: PointerEvent) => { if (phone() && !(e.target as HTMLElement).closest("button, a, input")) { drag.current = { y: e.clientY, at: e.timeStamp, dy: 0 }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } };
  const move = (e: PointerEvent) => { const s = drag.current; if (!s) return; s.dy = Math.max(0, e.clientY - s.y); ref.current!.style.transform = `translateY(${s.dy}px)`; };
  const up = (e: PointerEvent) => {
    const s = drag.current, d = ref.current!;
    if (!s) return;
    drag.current = null;
    d.style.transform = "";
    if (s.dy > 110 || (s.dy > 24 && s.dy / Math.max(1, e.timeStamp - s.at) > 0.55)) leave(s.dy);
    else if (s.dy && !calm()) d.animate([{ transform: `translateY(${s.dy}px)` }, { transform: "none" }], { duration: 320, easing: EASE });
  };
  return (
    <dialog ref={ref} onClose={() => { if (!leaving.current) onClose(); }} onCancel={(e) => { e.preventDefault(); leave(); }} onClick={(e) => { if (e.target === ref.current) leave(); }}
      aria-label={typeof title === "string" ? title : "Détail"} className="agenda-sheet veil" onInput={() => { setTyped(true); setAsking(false); }}>
      <div className="flex h-full max-h-[inherit] flex-col">
        <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="max-md:touch-none max-md:select-none">
          <span aria-hidden className="mx-auto mt-2.5 block h-1 w-10 rounded-full bg-line-strong md:hidden" />
          <div className={`flex items-start justify-between gap-4 px-5 pb-3 pt-3 md:py-4 ${bare ? "" : "border-b border-line"}`}>
            <div className="min-w-0"><h2 className="truncate text-lg font-semibold">{title}</h2>{subtitle && <div className="mt-0.5 text-sm text-ink-muted">{subtitle}</div>}</div>
            <button type="button" onClick={() => leave()} aria-label="Fermer" className="press -m-2 rounded-full p-3 text-ink-muted hover:bg-sunken hover:text-ink"><X className="h-5 w-5" /></button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 max-md:pb-[calc(13px+env(safe-area-inset-bottom))]">{children}</div>
        {asking && <div role="alertdialog" aria-label="Fermer sans enregistrer ?" className="fade-in border-t border-line bg-warning-soft px-5 py-3 max-md:pb-[calc(13px+env(safe-area-inset-bottom))]"><p className="font-medium">Fermer sans enregistrer ?</p><p className="mb-3 text-sm text-ink-muted">Ce que vous avez écrit sera perdu.</p>
          <div className="grid grid-cols-2 gap-2"><Button autoFocus onClick={() => setAsking(false)}>Continuer</Button><Button variant="secondary" onClick={() => leave(0, true)}>Fermer</Button></div></div>}
        {footer && !asking && <div className="border-t border-line px-5 py-3 max-md:pb-[calc(13px+env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </dialog>
  );
}
