"use client";
// Le planning : une dalle lumineuse posée sur le bureau. Les rendez-vous sont des plaques qu'on soulève et qu'on repose.
import Link from "next/link";
import { TEXTES } from "@/content/accueil";
import { cx } from "@/components/ui";
import { Decor } from "./Decor";
import { Recit } from "./Recit";

const JOURS = ["lun. 4", "mar. 5", "mer. 6", "jeu. 7", "ven. 8", "sam. 9"], DEBUT = 9, FIN = 18;
type Rdv = { qui: string; quoi: string; duree: number; places: [jour: number, heure: number][]; ton?: "or"; etats?: string[] };
// Une place par étape du récit ; la dernière connue reste valable ensuite. « haut » : la plaque est en l'air ; « parti » : elle s'efface.
const RDV: Rdv[] = [
  { qui: "Inès", quoi: "Coupe", duree: 1, places: [[0, 9]] }, { qui: "Paul", quoi: "Barbe", duree: 0.75, places: [[0, 11]] }, { qui: "Zoé", quoi: "Brushing", duree: 1, places: [[0, 14.5]] },
  { qui: "Léa", quoi: "Couleur", duree: 1.75, places: [[1, 10]] }, { qui: "Karim", quoi: "Coupe", duree: 0.75, places: [[1, 14]] }, { qui: "Nora", quoi: "Mèches", duree: 1.75, places: [[1, 15.5]] },
  { qui: "Emma", quoi: "Brushing", duree: 1, places: [[2, 10]], etats: ["", "", "", "parti"] }, { qui: "Sofia", quoi: "Coupe", duree: 1, places: [[2, 12]] }, { qui: "Tom", quoi: "Coupe", duree: 0.75, places: [[2, 16]] },
  { qui: "Marc", quoi: "Coupe", duree: 0.75, places: [[3, 9.5]] }, { qui: "Lina", quoi: "Couleur", duree: 1.5, places: [[5, 11]] }, { qui: "Hana", quoi: "Coupe", duree: 0.75, places: [[4, 14]] }, { qui: "Alice", quoi: "Coupe", duree: 1, places: [[3, 11.5]] },
  { qui: "Manon", quoi: "Balayage", duree: 1.75, places: [[3, 16.25], [3, 16.25], [4, 10], [4, 10]], etats: ["", "", "bouge", ""] },
  { qui: "Hugo", quoi: "Coupe homme", duree: 0.75, places: [[3, 14.45], [3, 15.25]], etats: ["haut droite", "bouge", "", ""] },
  { qui: "Rita", quoi: "Couleur racines", duree: 1.25, places: [[3, 14]], ton: "or", etats: ["haut gauche", "pose", "", ""] },
  { qui: "Julie", quoi: "Brushing", duree: 1, places: [[2, 10]], ton: "or", etats: ["absent", "absent", "absent", "arrive"] },
];
const heure = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;
const dernier = <T,>(l: T[] | undefined, k: number) => l?.[Math.min(k, l.length - 1)];

export function Planning() {
  return (
    <Recit id="planning" nom="Planning" lien={{ href: "/logiciel-planning-equipe", suite: "le planning", objet: ".dalle" }} etapes={TEXTES.PLANNING} className="recit-planning"
      pied={<p>Vous gardez la main : Veanio propose, vous confirmez. Noms fictifs.</p>}
      scene={(etape) => (
        <>
          <div className="plan"><Decor vue="table" photos={["tout"]} focus={0.5} position="0% 40%" reglage={{ ville: 0.55, lampe: 0.85, ecran: 0, appel: 0 }} /></div>
          <div aria-hidden className="table3d">
            <Link href="/logiciel-planning-equipe" prefetch={false} tabIndex={-1} data-zoom="" data-zoom-lueur="#e9e4da" className="dalle">
              <div className="dalle-jours">{JOURS.map((j) => <span key={j}>{j}</span>)}</div>
              <div className="dalle-grille" style={{ "--lignes": FIN - DEBUT } as React.CSSProperties}>
                {Array.from({ length: FIN - DEBUT }, (_, i) => <span key={i} className="dalle-heure" style={{ "--h": i } as React.CSSProperties}>{DEBUT + i} h</span>)}
                <span className="dalle-conflit" data-on={etape === 0 || undefined} style={{ "--j": 3, "--h": 14 - DEBUT, "--d": 1.25 } as React.CSSProperties} />
                <span className="dalle-vide" data-on={etape === 3 || undefined} style={{ "--j": 2, "--h": 1, "--d": 1 } as React.CSSProperties} />
                {RDV.map((r) => { const [j, h] = dernier(r.places, etape)!, e = dernier(r.etats, etape) ?? ""; return (
                  <span key={r.qui} data-j={j} data-court={r.duree < 1 || undefined} className={cx("rdv", r.ton === "or" && "rdv-or", ...e.split(" ").filter(Boolean).map((x) => `est-${x}`))} style={{ "--j": j, "--h": h - DEBUT, "--d": r.duree } as React.CSSProperties}>
                    <b>{r.qui}</b><span>{heure(r.qui === "Hugo" && etape === 0 ? 14 : h)}</span></span>); })}
              </div>
            </Link>
          </div>
          <span aria-hidden className="ombre-texte" />
        </>)} />
  );
}
