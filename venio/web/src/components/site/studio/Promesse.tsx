"use client";
// Même bureau, au lever du jour.
import { useRef } from "react";
import { Decor, type DecorRef } from "./Decor";
import { passe, useDefile } from "./defile";
import { Points } from "./Points";

export function Promesse() {
  const bloc = useRef<HTMLElement>(null), decor = useRef<DecorRef>(null);
  useDefile(bloc, (p) => { const a = passe(p, 0.02, 0.62); bloc.current!.style.setProperty("--a", a.toFixed(4)); bloc.current!.style.setProperty("--p", p.toFixed(4)); decor.current?.regler({ aube: a, ville: 0.62, lampe: 0.75, ecran: 0.25, appel: 0 }, 1.12 - p * 0.12); });
  return (
    <section ref={bloc} className="promesse" aria-label="Notre promesse">
      <div className="scene">
        <div className="plan"><Decor ref={decor} vue="bureau" photos={["nuit", "aube"]} focus={0.42} position="62% 60%" reglage={{ ville: 0.62, lampe: 0.75, ecran: 0.25, appel: 0, aube: 0 }} /></div>
        <span aria-hidden className="ombre-texte" />
        <div className="cadre"><h2>Moins de gestion. <span>Plus de temps pour votre métier.</span></h2></div>
        <Points nom="Le bureau au matin, objet par objet" sans={["/secteurs"]} aube />
      </div>
    </section>
  );
}
