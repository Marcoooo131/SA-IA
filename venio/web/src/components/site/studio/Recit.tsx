"use client";
// Une scène racontée au défilement : l'image reste, le texte et les objets changent. Sans JavaScript, sans animation ou à l'impression,
// toutes les étapes s'affichent simplement les unes sous les autres.
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import type { Etape } from "@/content/accueil";
import { cx } from "@/components/ui";
import { useDefile } from "./defile";

export function Recit({ id, nom, etapes, className, scene, suivre, pied, lien }:
  { id: string; nom: string; etapes: Etape[]; className: string; scene: (etape: number) => ReactNode; suivre?: (p: number, etape: number, vu: boolean) => void; pied?: ReactNode; lien: { href: string; suite: string; objet: string } }) {
  const bloc = useRef<HTMLElement>(null), [etape, setEtape] = useState(0), n = etapes.length;
  useDefile(bloc, (p, vu) => {
    const k = Math.min(n - 1, Math.floor(p * n * 0.999));
    bloc.current!.style.setProperty("--p", p.toFixed(4));
    setEtape(k); suivre?.(p, k, vu);
  });
  return (
    <section ref={bloc} id={id} className={cx("recit", className)} style={{ "--n": n } as React.CSSProperties} aria-label={nom}>
      <div className="scene" data-etape={etape}>
        {scene(etape)}
        <div className="cadre recit-textes">
          <p className="recit-nom">{nom}</p>
          <ol>{etapes.map((e, i) => (
            <li key={e.titre} data-on={i === etape || undefined} data-avant={i < etape || undefined}>
              {e.quand && <time>{e.quand}</time>}<h2>{e.titre}</h2><p>{e.texte}</p>
            </li>))}</ol>
          <span aria-hidden className="recit-fil">{etapes.map((e, i) => <i key={e.titre} data-on={i <= etape || undefined} />)}</span>
          <div className="recit-pied">
            <Link href={lien.href} prefetch={false} data-zoom={lien.objet} aria-label={`Voir ${lien.suite}`} className="recit-lien group">Voir <span>{lien.suite}</span><ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-1" /></Link>
            {pied}
          </div>
        </div>
      </div>
    </section>
  );
}
