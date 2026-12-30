"use client";
// L'appel manqué, vu de très près : une vraie interface est posée sur l'écran du téléphone photographié.
import { Check, ImageIcon, MessageSquareText, Phone, PhoneMissed, PhoneOff } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef } from "react";
import { TEXTES } from "@/content/accueil";
import { cx } from "@/components/ui";
import { Decor, type DecorRef } from "./Decor";
import { Recit } from "./Recit";

const L = 300, H = 667;   // taille logique de l'écran, au format de la dalle modélisée

/** Matrice qui pose un rectangle L×H sur quatre points de l'image (haut gauche, haut droit, bas droit, bas gauche). */
function poser([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]: [number, number][]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3, d = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / d, h = (dx1 * dy3 - dx3 * dy1) / d;
  const [a, b, c, e, f, i] = [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0];
  return `matrix3d(${[a / L, e / L, 0, g / L, b / H, f / H, 0, h / H, 0, 0, 1, 0, c, i, 0, 1].map((v) => +v.toFixed(7)).join(",")})`;
}

const Barre = ({ h, nuit }: { h: string; nuit?: boolean }) => <div className={cx("tel-barre", nuit && "text-white")}><span>{h}</span><span>5G</span></div>;
const Qui = ({ children }: { children: string }) => <p className="tel-qui">{children}</p>;

function Ecrans({ etape }: { etape: number }) {
  return (
    <>
      <div className="tel-page tel-appel" data-on={etape === 0 || undefined}>
        <Barre h="17:42" nuit />
        <p className="mt-9 text-[15px] text-white/75">Appel entrant</p><p className="mt-1 text-[30px] font-semibold leading-none tracking-[-0.03em]">Rita Costa</p><p className="mt-2 text-[15px] text-white/75">06 39 98 00 41</p>
        <span className="tel-rond">R</span>
        <div className="tel-notifs">
          {([[PhoneMissed, "2 appels manqués", "17:31"], [MessageSquareText, "Hugo : « Vous avez une place samedi ? »", "17:12"]] as const).map(([I, t, h]) => <p key={t}><I aria-hidden className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1 truncate">{t}</span><span className="opacity-70">{h}</span></p>)}
        </div>
        <div className="tel-boutons"><i className="bg-[#d8463c]"><PhoneOff className="h-6 w-6" /></i><i className="bg-[#2b9a62]"><Phone className="h-6 w-6" /></i></div>
      </div>
      <div className="tel-page tel-clair" data-on={etape === 1 || undefined}>
        <Barre h="17:44" /><Qui>Le téléphone de Rita</Qui>
        <div className="tel-contact"><span>S</span>Salon Camille</div>
        <div className="flex flex-1 flex-col justify-end gap-3 px-4 pb-10">
          <p className="mx-auto flex items-center gap-1.5 rounded-full bg-black/[0.06] px-3 py-1 text-[12px] font-medium"><PhoneMissed className="h-3.5 w-3.5" />Appel sans réponse, 17:42</p>
          <p className="tel-bulle">Salon Camille : nous n&apos;avons pas pu prendre votre appel. Pour réserver un créneau ou demander un rappel : <b>veanio.fr/c/Ab3dEf9h</b></p>
        </div>
      </div>
      <div className="tel-page tel-clair" data-on={etape === 2 || undefined}>
        <Barre h="17:46" /><Qui>Le téléphone de Rita</Qui>
        <div className="px-4 pt-3">
          <span className="tel-progres"><i /></span>
          <p className="mt-6 text-[21px] font-semibold leading-tight tracking-[-0.02em]">Quelle prestation souhaitez-vous ?</p>
          <div className="mt-4 grid gap-2">{[["Coupe femme", "45 min", "38 €"], ["Couleur racines", "1 h 15", "52 €"], ["Balayage", "2 h", "95 €"]].map(([a, b, c], i) => <p key={a} className={cx("tel-choix", i === 1 && "est-choisi")}><span className="flex-1"><b>{a}</b><span>{b}</span></span>{c}<i><Check className="h-3 w-3" strokeWidth={3.5} /></i></p>)}</div>
          <p className="mt-6 text-[15px] font-semibold">Une photo d&apos;inspiration ?</p>
          <p className="tel-photo"><ImageIcon className="h-5 w-5" />1 photo ajoutée</p>
        </div>
        <p className="tel-suite">Continuer</p>
      </div>
      <div className="tel-page tel-clair" data-on={etape === 3 || undefined}>
        <Barre h="17:49" /><Qui>Le téléphone de Rita</Qui>
        <div className="px-4 pt-3">
          <span className="tel-progres" style={{ "--v": 0.82 } as React.CSSProperties}><i /></span>
          <p className="mt-6 text-[21px] font-semibold leading-tight tracking-[-0.02em]">Quand vous arrange&#8209;t&#8209;il ?</p>
          <div className="mt-4 grid grid-cols-4 gap-1.5">{[["mer.", "6"], ["jeu.", "7"], ["ven.", "8"], ["sam.", "9"]].map(([a, b], i) => <span key={b} className={cx("tel-jour", i === 1 && "est-choisi")}><span>{a}</span><b>{b}</b></span>)}</div>
          <div className="mt-5 grid grid-cols-3 gap-2">{["09:15", "10:45", "11:30", "14:00", "15:15", "16:45"].map((h, i) => <span key={h} className={cx("tel-heure", i === 3 && "est-choisi")}>{h}</span>)}</div>
          <p className="mt-5 text-[13px] leading-snug text-[#5a6172]">Couleur racines, 1 h 15. Les heures déjà prises n&apos;apparaissent pas.</p>
        </div>
        <p className="tel-suite">Confirmer jeudi, 14:00</p>
      </div>
      <div className="tel-page tel-clair" data-on={etape === 4 || undefined}>
        <Barre h="17:50" /><Qui>Votre téléphone</Qui>
        <div className="px-4 pt-3">
          <div className="tel-dossier">
            <p className="text-[13px] font-semibold text-[#a6470a]">Nouveau rendez-vous</p>
            <p className="mt-1 text-[24px] font-semibold leading-tight tracking-[-0.03em]">Rita Costa</p>
            <p className="mt-0.5 text-[16px]">jeudi 7, 14:00 à 15:15</p>
            <dl>{[["Demande", "Couleur racines"], ["Cheveux", "Mi-longs"], ["Photo", "1 jointe"], ["Origine", "Appel manqué, 17:42"]].map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
          </div>
          {["Dans l'agenda", "Confirmation envoyée", "Rappel prévu mercredi, 14:00"].map((t, i) => <p key={t} className="tel-fait" style={{ "--i": i } as React.CSSProperties}><i><Check className="h-3 w-3" strokeWidth={3.5} /></i>{t}</p>)}
          <p className="mt-6 text-[14px] font-semibold">Jeudi 7</p>
          <ul className="tel-jeudi">{[["09:30", "Marc"], ["11:30", "Alice"], ["14:00", "Rita"], ["16:15", "Manon"]].map(([h, n], i) => <li key={h} className={cx(i === 2 && "est-neuf")}><span>{h}</span>{n}</li>)}</ul>
        </div>
      </div>
    </>
  );
}

export function Appels() {
  const decor = useRef<DecorRef>(null), ecran = useRef<HTMLDivElement>(null), sonne = useRef(0), etat = useRef({ etape: -1, lampe: 0 });
  const placer = useCallback(() => { const c = decor.current?.coins(), e = ecran.current; if (c && e) { e.style.transform = poser(c); e.dataset.pose = ""; } }, []);
  useEffect(() => { placer(); window.addEventListener("resize", placer); return () => { window.removeEventListener("resize", placer); cancelAnimationFrame(sonne.current); }; }, [placer]);

  // La lampe s'allume quand Veanio intervient. Tant que le téléphone sonne, sa lumière bat ; ensuite elle se calme.
  const animer = useCallback((etape: number, vu: boolean) => {
    cancelAnimationFrame(sonne.current);
    if (!vu) return;
    const but = etape === 0 ? 0 : 0.72, debut = performance.now();
    const pas = (t: number) => {
      const e = etat.current; e.lampe += (but - e.lampe) * 0.07;
      const bat = etape === 0 ? 0.36 + 0.3 * Math.max(0, Math.sin((t - debut) / 170)) * (Math.floor((t - debut) / 1400) % 2 ? 0.15 : 1) : 0.34;
      decor.current?.regler({ ville: 0.5 + e.lampe * 0.07, lampe: e.lampe, ecran: 0.3, appel: bat });
      if (etape === 0 || Math.abs(but - e.lampe) > 0.004) sonne.current = requestAnimationFrame(pas);
    };
    sonne.current = requestAnimationFrame(pas);
  }, []);
  const vuAvant = useRef(false);
  return (
    <Recit id="appels" nom="Appels manqués" lien={{ href: "/sms-appel-manque", suite: "les appels manqués", objet: ".tel-ecran" }} etapes={TEXTES.APPEL} className="recit-appels"
      suivre={(p, etape, vu) => { if (etape !== etat.current.etape || vu !== vuAvant.current) { etat.current.etape = etape; vuAvant.current = vu; animer(etape, vu); } }}
      pied={<p><span>Avec l&apos;application Android, ou un renvoi d&apos;appel sur iPhone et ligne fixe. </span>Veanio écrit, il ne parle pas à votre place. Exemple fictif.</p>}
      scene={(etape) => (
        <div className="plan">
          <Decor ref={decor} vue="telephone" photos={["nuit", "tout"]} focus={0.95} position="50% 60%" reglage={{ ville: 0.5, lampe: 0, ecran: 0.3, appel: 0.4 }} />
          <div ref={ecran} aria-hidden className="tel-ecran" style={{ width: L, height: H }}><Ecrans etape={etape} /><span className="tel-reflet" /><Link href="/sms-appel-manque" prefetch={false} tabIndex={-1} data-zoom="" className="objet-lien" /></div>
          <span aria-hidden className="ombre-texte" />
        </div>)} />
  );
}
