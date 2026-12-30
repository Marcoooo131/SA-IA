"use client";
// Les objets du bureau se cliquent : chacun mène à la page qui en parle. Positions en % de la photo (paysage, puis téléphone),
// posées en CSS seul : elles suivent l'image quel que soit l'écran, et marchent sans JavaScript.
import Link from "next/link";
import { useEffect, useRef } from "react";
import { preparer, type Cible } from "./plongee";

type Boite = [x: number, y: number, largeur: number, hauteur: number];
type Point = { href: string; nom: string; dit: string; cible: Cible; l: Boite; p: Boite; el: [number, number]; ep: [number, number] };
const BUREAU: Point[] = [
  { href: "/secteurs", nom: "Votre métier", dit: "Voir ce que Veanio fait pour votre métier", cible: "ville", l: [57, 12, 13, 27], p: [36, 50.5, 26, 11], el: [63.5, 27], ep: [49, 55.5] },
  { href: "/fonctionnalites", nom: "Fonctions", dit: "Voir toutes les fonctions de Veanio", cible: "anneau", l: [44.6, 45, 15.6, 25.5], p: [26, 63.6, 24.5, 12], el: [47, 73.5], ep: [25, 77.6] },
  { href: "/assistant", nom: "L'assistant", dit: "Voir l'assistant de Veanio", cible: "ecran", l: [73, 43, 21.2, 30.5], p: [58.4, 62.8, 30.8, 14.6], el: [83.4, 60], ep: [73.6, 69.4] },
  { href: "/sms-appel-manque", nom: "Appels", dit: "Voir ce qui se passe après un appel manqué", cible: "appel", l: [64.4, 61, 4.4, 13.4], p: [44.6, 71, 6, 7], el: [66.6, 77.4], ep: [51.5, 77.6] },
];
const v = (nom: string, [x, y, w, h]: Boite, [ex, ey]: [number, number]) => ({ [`--${nom}x`]: x, [`--${nom}y`]: y, [`--${nom}w`]: w, [`--${nom}h`]: h, [`--${nom}ex`]: ((ex - x) / w) * 100, [`--${nom}ey`]: ((ey - y) / h) * 100 });

/** `sans` : objets à laisser de côté, quand un titre passe devant. `aube` : la photo du matin. */
export function Points({ nom, sans = [], aube = false }: { nom: string; sans?: string[]; aube?: boolean }) {
  const bloc = useRef<HTMLElement>(null);
  // Les gros plans arrivent d'avance, une fois la page affichée et la scène à l'écran : le mouvement part alors sans attendre.
  useEffect(() => {
    let attente = 0;
    const io = new IntersectionObserver(([e]) => {
      clearTimeout(attente);
      if (!e.isIntersecting) return;
      attente = window.setTimeout(() => { io.disconnect(); BUREAU.filter((o) => !sans.includes(o.href)).forEach((o) => preparer(o.cible, aube)); }, aube ? 600 : 2600);
    }, { threshold: 0.4 });
    io.observe(bloc.current!);
    return () => { clearTimeout(attente); io.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <nav ref={bloc} aria-label={nom} className="points">
      <div className="points-cadre">
        {BUREAU.filter((o) => !sans.includes(o.href)).map((o) => (
          <Link key={o.href} href={o.href} prefetch={false} aria-label={`${o.nom} : ${o.dit.charAt(0).toLowerCase()}${o.dit.slice(1)}`} className="point" data-zoom="" data-plongee={o.cible} data-aube={aube ? "" : undefined} style={{ ...v("l", o.l, o.el), ...v("p", o.p, o.ep) } as React.CSSProperties}>
            <span aria-hidden className="point-nom"><i /><span><span>{o.nom}</span></span></span>
          </Link>))}
      </div>
    </nav>
  );
}
