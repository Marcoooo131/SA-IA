"use client";
// Le fichier clients : des morceaux d'information épars rejoignent leur place dans la fiche, au rythme du défilement.
import { CalendarCheck, Heart, ImageIcon, Mail, MessageSquareText, PhoneMissed } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { TEXTES } from "@/content/accueil";
import { borne } from "./defile";
import { Recit } from "./Recit";

/** Départ de chaque morceau : décalage en % de la fiche, rotation, profondeur. */
const M = (x: number, y: number, r: number, z: number, i: number) => ({ className: "morceau", "data-i": i, style: { "--x": x, "--y": y, "--r": r, "--z": z } as React.CSSProperties });

export function Clients() {
  const fiche = useRef<HTMLDivElement>(null);
  return (
    <Recit id="clients" nom="Fichier clients" lien={{ href: "/logiciel-gestion-clients", suite: "les fiches clients", objet: ".fiche-lieu" }} etapes={TEXTES.CLIENTS} className="recit-clients"
      pied={<p><span>Hébergé dans l&apos;Union européenne, visible de votre équipe seulement. </span>Cliente fictive.</p>}
      suivre={(p) => fiche.current?.querySelectorAll<HTMLElement>("[data-i]").forEach((e) => {
        const i = Number(e.dataset.i), k = borne((p - 0.16 - i * 0.052) / 0.3), d = 1 - (1 - k) ** 3; e.style.setProperty("--k", d.toFixed(4));
      })}
      scene={() => (
        <>
          <span aria-hidden className="clients-lumiere" />
          <Link href="/logiciel-gestion-clients" prefetch={false} aria-hidden tabIndex={-1} data-zoom="" data-zoom-lueur="#e9e4da" className="fiche-lieu"><div ref={fiche} className="fiche">
            <div className="fiche-tete"><span {...M(-138, 14, -14, 120, 0)}><b className="text-[26px] leading-none tracking-[-0.03em]">Rita Costa</b></span><span {...M(-60, 90, 9, 60, 1)}><i className="fiche-tag"><Heart className="h-3.5 w-3.5 fill-current" />Favori</i></span></div>
            <p className="fiche-ligne"><span {...M(-150, 40, 8, 160, 2)}><i className="fiche-tel">06 39 98 00 41</i></span><span {...M(64, -28, -7, 40, 3)}><i className="fiche-tel">rita@exemple.fr</i></span></p>
            <div className="fiche-chiffres"><span {...M(-90, 170, -10, 90, 4)}><b>5</b>visites</span><span {...M(60, 210, 12, 130, 5)}><b>149 €</b>en prestations</span><span {...M(130, 60, 6, 60, 6)}><b>0</b>absence</span></div>
            <div {...M(-120, 120, -9, 200, 7)}><p className="fiche-note"><span>Note privée</span>Couleur châtain 6.3. Préfère le matin, café sans sucre.</p></div>
            <p className="fiche-titre">Historique</p>
            <ul className="fiche-histoire">{([[CalendarCheck, "Rendez-vous, jeudi 14:00", "Couleur racines", 118, -30, 11, 90], [PhoneMissed, "Appel manqué, 17:42", "SMS envoyé avec le lien", -140, 20, -12, 150], [MessageSquareText, "« Merci, à jeudi ! »", "SMS reçu", 96, 90, 8, 60], [ImageIcon, "1 photo d'inspiration", "Ajoutée à la demande", -96, 80, 7, 180], [Mail, "Confirmation envoyée", "Par e-mail", 110, 130, -8, 120]] as const).map(([I, a, b, x, y, r, z], i) => (
              <li key={a}><div {...M(x, y, r, z, 8 + i)}><p className="fiche-evt"><i><I className="h-4 w-4" strokeWidth={1.9} /></i><span className="min-w-0"><b>{a}</b><span>{b}</span></span></p></div></li>))}</ul>
          </div></Link>
        </>)} />
  );
}
