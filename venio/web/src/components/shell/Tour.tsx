"use client";
// Découverte en quatre étapes, montrée une fois à la première connexion et relancée depuis le menu du compte.
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { Button } from "@/components/ui";
import { calm } from "@/lib/motion";

const STEPS: [string, string, string][] = [
  ["fil", "Votre journée sur un fil", "Chaque anneau est un rendez-vous, le point orange avance avec l'heure. Touchez un anneau pour ouvrir la fiche."],
  ["cloche", "Ce qui vient de se passer", "Rendez-vous, annulations, appels manqués, messages et avis arrivent ici, avec ce qui attend une réponse en premier."],
  ["recherche", "Tout se trouve d'ici", "Un client, une rubrique, un réglage : tapez deux lettres."],
  ["menu", "Le reste est rangé ici", "Votre page, vos promotions, votre équipe et vos réglages."],
];
const visible = (k: string) => [...document.querySelectorAll<HTMLElement>(`[data-tour="${k}"]`)].find((e) => e.offsetWidth > 0) ?? null;

export function Tour({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const next = useCallback((from: number) => { let n = from; while (n < STEPS.length && !visible(STEPS[n][0])) n++; if (n >= STEPS.length) onDone(); else setI(n); }, [onDone]);
  useEffect(() => { next(0); }, [next]);
  useLayoutEffect(() => {
    const el = visible(STEPS[i][0]);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" });
    const read = () => setBox(el.getBoundingClientRect());
    read();
    const t = setInterval(read, 60), end = setTimeout(() => clearInterval(t), 900);
    window.addEventListener("resize", read); window.addEventListener("scroll", read, true);
    return () => { clearInterval(t); clearTimeout(end); window.removeEventListener("resize", read); window.removeEventListener("scroll", read, true); };
  }, [i]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onDone(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onDone]);
  if (!box) return null;
  const [, title, text] = STEPS[i], pad = 8, below = box.bottom + 220 < window.innerHeight;
  const left = Math.min(Math.max(16, box.left + box.width / 2 - 170), Math.max(16, window.innerWidth - 356));
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={`Découverte, étape ${i + 1} sur ${STEPS.length}`}>
      <span aria-hidden className="absolute rounded-[20px] transition-all duration-500 ease-out-soft" style={{ left: box.left - pad, top: box.top - pad, width: box.width + pad * 2, height: box.height + pad * 2, boxShadow: "0 0 0 2px #f28c28, 0 0 0 9999px rgb(7 13 30 / 0.62)" }} />
      <div key={i} className="modal-in absolute w-[min(340px,calc(100vw-2rem))] rounded-card bg-surface p-5 shadow-float" style={{ left, ...(below ? { top: box.bottom + 22 } : { bottom: window.innerHeight - box.top + 22 }) }}>
        <p className="font-semibold">{title}</p><p className="mt-1.5 text-sm text-ink-muted">{text}</p>
        <div className="mt-4 flex items-center justify-between"><button type="button" onClick={onDone} className="press min-h-11 text-sm text-ink-muted underline underline-offset-2">Passer</button>
          <Button autoFocus onClick={() => next(i + 1)}>{i === STEPS.length - 1 ? "C'est parti" : "Suivant"}</Button></div>
      </div>
    </div>
  );
}
