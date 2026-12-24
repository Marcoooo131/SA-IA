"use client";
// Les outils de Veanio en plaques, comme le téléphone ouvert en couches de la vidéo. On touche une plaque, elle sort
// de la pile et son contenu s'affiche. Tous les contenus sont dans la page, seule la plaque choisie est visible.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LiquidHeart } from "@/components/motion/gestes";
import { cx } from "@/components/ui";
import { calm } from "@/lib/motion";

type Item = [string, string, string];
const PLATES: { label: string; bg: string; edge: string; soft: string; light?: boolean; title: string; items: Item[]; bits: [number, string, string, (string | 0)[]] }[] = [
  { label: "Appels", bg: "#c41f30", edge: "#7d0f1b", soft: "#e8808b", light: true, title: "Un appel manqué ne se perd plus.", bits: [1, "14px", "7px", [0, 0]],
    items: [["SMS automatique", "Votre lien part tout seul quand vous ne pouvez pas répondre. Vous gardez votre numéro.", "/sms-appel-manque"], ["Annuaire Veanio", "Les particuliers vous trouvent par métier et par ville, et réservent.", "/trouver"]] },
  { label: "Messages", bg: "#f28c28", edge: "#a6560d", soft: "#ffc685", title: "Tout ce qui attend, au même endroit.", bits: [3, "34px", "12px", [0, 0, 0]],
    items: [["Une seule boîte", "Appels manqués et messages de votre page, avec ce qu'il reste à traiter.", "/fonctionnalites#messages"], ["L'assistant", "Demandez vos créneaux libres ou dictez un rendez-vous. Il prépare, vous confirmez.", "/fonctionnalites#assistant"]] },
  { label: "Agenda", bg: "#efe6d8", edge: "#b9a88d", soft: "#fffaf2", title: "Il se remplit pendant que vous travaillez.", bits: [5, "30px", "7px", [0, "#f28c28", 0, "#14213d", 0, "#14213d", 0, "#f28c28", 0, "#f28c28"]],
    items: [["Acomptes en ligne", "Un acompte par carte à la réservation. Fini les absences gratuites.", "/fonctionnalites#acomptes"], ["Plusieurs lieux", "Une seule connexion, chaque lieu garde sa page, son équipe et ses clients.", "/fonctionnalites#etablissements"], ["Déjà sur Planity ?", "Gardez Planity pour vos réservations : Veanio ajoute la fidélité, les SMS et les avis.", "/faq"]] },
  { label: "Clients", bg: "#24509a", edge: "#12305f", soft: "#7fa0d6", light: true, title: "Vous savez qui arrive.", bits: [2, "14px", "7px", [0, 0, 0, 0]],
    items: [["Fiches clients", "Historique, photos, notes privées, liste d'attente qui remplit les créneaux annulés.", "/fonctionnalites#clients"], ["Avis vérifiés", "Seuls les clients venus peuvent noter. Votre note s'affiche sur votre page.", "/fonctionnalites#avis"]] },
  { label: "Fidélité", bg: "#ffffff", edge: "#aab3c5", soft: "#f28c28", title: "Ils reviennent.", bits: [10, "26px", "50%", Array(10).fill(0)],
    items: [["Carte dans Google Wallet", "Tampons ou cagnotte, et relance SMS des clients qui ne reviennent pas.", "/fonctionnalites"], ["Appli Android", "Agenda, demandes, appel ou SMS en un geste, scanner de cartes.", "/application"]] },
];

export function Plates() {
  const [on, setOn] = useState(2);
  const [open, setOpen] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stage.current;
    if (!el || calm()) { setOpen(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setOpen(true); io.disconnect(); } }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const tilt = (e: React.PointerEvent) => { const el = stage.current; if (!el || e.pointerType !== "mouse" || calm()) return; const r = el.getBoundingClientRect(); el.style.setProperty("--rx", String((e.clientX - r.left) / r.width - 0.5)); el.style.setProperty("--ry", String((e.clientY - r.top) / r.height - 0.5)); };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-8 lg:grid-cols-[1fr_1.05fr]" onPointerMove={tilt}>
      <div ref={stage} className="order-first grid h-[430px] place-items-center [perspective:1700px] md:h-[640px] lg:order-last">
        <div className="-translate-x-4 scale-[.6] [transform-style:preserve-3d] md:translate-x-0 md:scale-[.92]"><div role="group" aria-label="Les outils de Veanio" className="plate-scene relative h-[250px] w-[380px] [transform-style:preserve-3d]">
          {PLATES.map((p, k) => <button key={p.label} type="button" aria-pressed={k === on} onClick={() => setOn(k)}
            className={cx("plate absolute inset-0 flex flex-col justify-between px-7 pb-5 pt-6 text-left", p.light ? "text-white" : "text-ink")}
            style={{ background: p.bg, "--edge": p.edge, transform: `translate3d(${k === on ? 96 : 0}px, ${k === on ? -14 : 0}px, ${(2 - k) * (open ? 108 : 14)}px)` } as React.CSSProperties}>
            <span aria-hidden className="grid gap-2" style={{ gridTemplateColumns: `repeat(${p.bits[0]}, minmax(0, 1fr))` }}>{p.bits[3].map((c, n) => <span key={n} style={{ height: p.bits[1], borderRadius: p.bits[2], background: c || p.soft }} />)}</span>
            <span className="text-[44px] font-extrabold leading-none tracking-tight">{p.label}</span></button>)}
        </div></div>
      </div>
      <div className="min-h-[340px]">
        <p className="mb-4 text-white/75 lg:hidden">Touchez une plaque.</p>
        {PLATES.map((p, k) => (
          <div key={p.label} hidden={k !== on} className={cx("slab-in rounded-frame p-6 md:p-8", p.light ? "text-white" : "text-ink")} style={{ background: p.bg }}>
            <div className="flex items-center justify-between gap-4"><h3 className="text-2xl font-extrabold tracking-tight md:text-3xl">{p.title}</h3>{p.label === "Fidélité" && <LiquidHeart on={k === on} className="h-14 w-14 shrink-0" />}</div>
            <ul className="mt-4">{p.items.map(([t, d, href]) => <li key={t} className={cx("border-t py-1", p.light ? "border-white/35" : "border-ink/20")}><Link href={href} className="press-soft group flex min-h-16 items-center gap-4 py-2.5"><span className="flex-1"><span className="block text-lg font-semibold">{t}</span><span className="block">{d}</span></span>
              <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6 shrink-0 transition-transform duration-300 group-hover:translate-x-1" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round"><path d="M3 12h9" /><circle cx={17} cy={12} r={4} /></svg></Link></li>)}</ul>
          </div>))}
      </div>
    </div>
  );
}
