"use client";
// Ouverture : le bureau est dans la pénombre, la lampe (le logo) s'allume, puis trois plaques de verre racontent un appel rattrapé.
// Le texte est lisible dès la première image. En défilant, les lumières baissent et la caméra avance vers le téléphone.
import { ArrowRight, CalendarCheck, MessageSquareText, PhoneMissed } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { PREUVES } from "@/content/accueil";
import { Cta, LineButton } from "../Cta";
import { Decor, type DecorRef } from "./Decor";
import { passe, useDefile } from "./defile";
import { Points } from "./Points";

const PLAQUES = [
  { Icone: PhoneMissed, quand: "17:42", titre: "Appel manqué", texte: "Rita Costa", href: "/sms-appel-manque" },
  { Icone: MessageSquareText, quand: "17:44", titre: "SMS envoyé", texte: "Avec votre lien de réservation", href: "/fonctionnalites#appels-manques" },
  { Icone: CalendarCheck, quand: "17:50", titre: "Rendez-vous pris", texte: "Rita, jeudi à 14:00", href: "/logiciel-prise-de-rendez-vous" },
];

export function Ouverture() {
  const bloc = useRef<HTMLElement>(null), decor = useRef<DecorRef>(null);
  useDefile(bloc, (p) => {
    const e = bloc.current!;
    e.style.setProperty("--p", p.toFixed(4));
    decor.current?.regler({ ville: 0.62 - passe(p, 0.1, 0.8) * 0.4, lampe: 1 - passe(p, 0.05, 0.55), ecran: 0.95 - passe(p, 0.15, 0.65) * 0.9, appel: 1 + passe(p, 0.2, 0.7) * 0.8 });
  });
  return (
    <section ref={bloc} className="ouverture" aria-label="Présentation">
      <div className="scene">
        <div className="plan"><Decor ref={decor} vue="bureau" photos={["nuit", "tout"]} prioritaire apres={3400} focus={0.42} position="62% 60%" reglage={{ ville: 0.62, lampe: 1, ecran: 0.95, appel: 1 }} /></div>
        <span aria-hidden className="balayage" /><span aria-hidden className="ombre-texte" />
        <div className="cadre ouverture-texte">
          <Link href="/assistant" className="puce group"><span className="puce-neuf">Nouveau</span>Parlez à Veanio, il s&apos;en occupe<ArrowRight aria-hidden className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" /></Link>
          <h1>Votre entreprise avance. <span>Veanio s&apos;occupe du reste.</span></h1>
          <p className="chapeau">L&apos;assistant IA qui rattrape vos appels manqués, organise votre planning et simplifie votre quotidien professionnel.</p>
          <div className="actions">
            <Cta href="/inscription">Essayer gratuitement</Cta>
            <LineButton href="#appels" night>Découvrir Veanio</LineButton>
          </div>
          <ul className="preuves">{PREUVES.map((t) => <li key={t}>{t}</li>)}</ul>
        </div>
        <ol className="plaques" aria-label="Exemple, avec un nom fictif">
          {PLAQUES.map(({ Icone, quand, titre, texte, href }, i) => (
            <li key={titre} className="verre" style={{ "--i": i } as React.CSSProperties}>
              <Link href={href} prefetch={false} data-zoom=""><span className="plaque-icone"><Icone aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.75} /></span>
              <span className="min-w-0"><b>{titre}</b><span>{texte}</span></span><time>{quand}</time></Link>
            </li>))}
        </ol>
        <Points nom="Le bureau, objet par objet" />
        <p aria-hidden className="points-aide">Cliquez sur un objet du bureau pour le découvrir.</p>
        <span aria-hidden className="noir" />
      </div>
    </section>
  );
}
