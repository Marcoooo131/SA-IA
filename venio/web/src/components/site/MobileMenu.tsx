"use client";
// Menu du site sur téléphone. Il reste un <details> natif (utilisable avant le chargement du JavaScript),
// mais se referme dès qu'on choisit une page, qu'on touche à côté ou qu'on appuie sur Échap.
import { Menu, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { buttonClass, cx } from "@/components/ui";
import { shut } from "./HeaderBar";

export function MobileMenu({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  const close = () => shut(ref.current);
  useEffect(() => { if (ref.current) ref.current.open = false; }, [path]);
  useEffect(() => {
    const outside = (e: PointerEvent) => { if (ref.current?.open && !ref.current.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", key); };
  }, []);
  return (
    <details ref={ref} className="group relative xl:hidden">
      <summary onClick={(e) => { if (ref.current?.open) { e.preventDefault(); close(); } }} className={cx(buttonClass("ghost"), "list-none [&::-webkit-details-marker]:hidden")} aria-label="Menu">
        <Menu aria-hidden className="h-5 w-5 group-open:hidden" /><X aria-hidden className="hidden h-5 w-5 group-open:block" />
      </summary>
      {/* Toucher un lien referme aussitôt, y compris celui de la page déjà ouverte. */}
      <nav aria-label="Navigation mobile" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) close(); }}
        className="absolute right-0 top-[52px] max-h-[calc(100dvh-4.5rem)] w-72 overflow-y-auto overscroll-contain menu-in rounded-card [--from:calc(100%-24px)_top] bg-surface p-2 shadow-float">
        {children}
      </nav>
    </details>
  );
}
