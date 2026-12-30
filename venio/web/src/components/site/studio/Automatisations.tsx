"use client";
// Le bureau est vide, la lampe reste allumée. Un point de lumière parcourt le fil et chaque tâche se fait à son passage.
import { Bell, Check, Package, RotateCcw, Star, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { TEXTES } from "@/content/accueil";
import { Decor } from "./Decor";
import { borne, useDefile } from "./defile";

const ICONES = { check: Check, cloche: Bell, etoile: Star, pack: Package, retour: RotateCcw, place: UserPlus };

/** Le fil marque un temps d'arrêt sur chaque tâche, pour qu'on puisse la lire. */
export function Automatisations() {
  const bloc = useRef<HTMLElement>(null), [faites, setFaites] = useState(0), n = TEXTES.TACHES.length;
  useDefile(bloc, (p) => { const x = borne((p - 0.06) / 0.84) * (n - 1), i = Math.floor(x), f = borne((x - i - 0.25) * 2), k = i + f * f * (3 - 2 * f); bloc.current!.style.setProperty("--k", k.toFixed(4)); setFaites(Math.min(n, Math.floor(k + 0.5) + (p > 0.03 ? 1 : 0))); });
  // Au clavier, la page défile jusqu'à la tâche choisie : elle peut être hors de l'écran.
  const montrer = (i: number, e: React.FocusEvent<HTMLElement>) => {
    const s = bloc.current!, course = s.offsetHeight - window.innerHeight;
    if (e.target.matches(":focus-visible") && getComputedStyle(s.firstElementChild!).position === "sticky") window.scrollTo({ top: s.getBoundingClientRect().top + window.scrollY + course * (0.06 + (0.84 * i) / (n - 1)) });
  };
  return (
    <section ref={bloc} id="automatisations" className="taches" style={{ "--n": n } as React.CSSProperties} aria-label="Automatisations">
      <div className="scene">
        <div className="plan"><Decor vue="bureau" photos={["tout"]} relief={false} position="62% 60%" reglage={{ ville: 1, lampe: 1, ecran: 1, appel: 1 }} /></div>
        <div className="cadre taches-tete">
          <h2>Le bureau est vide. Le travail continue.</h2>
          <p><span className="tabular" aria-hidden>{faites}</span> {faites > 1 ? "choses" : "chose"} que vous n&apos;avez pas eu à faire, pour un seul rendez-vous.</p>
        </div>
        <div className="taches-piste">
          <span aria-hidden className="taches-fil" /><span aria-hidden className="taches-point" />
          <ol>{TEXTES.TACHES.map((t, i) => { const I = ICONES[t.icone]; return (
            <li key={t.titre} data-on={i < faites || undefined} style={{ "--i": i } as React.CSSProperties}>
              <span aria-hidden className="taches-anneau" />
              <div className="verre"><span className="plaque-icone"><I aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.75} /></span><p className="taches-quand">{t.quand}</p><h3><Link href={t.href} prefetch={false} data-zoom="^.verre" data-zoom-lueur="#4a2f14" onFocus={(e) => montrer(i, e)} className="lien-carte">{t.titre}</Link></h3><p>{t.texte}</p></div>
            </li>); })}</ol>
        </div>
      </div>
    </section>
  );
}
