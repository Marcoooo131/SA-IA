"use client";
// Veanio accompagne la démonstration : il dit ce qui se passe, propose de faire le geste, et s'ouvre en grand quand on le touche.
import { Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Orb, type Mood, type Signal } from "@/components/ai/Orb";
import { cx } from "@/components/ui";
import { calm } from "@/lib/motion";
import { canSpeak, hush, say, wakeVoice } from "@/lib/voice";

export function Guide({ dit, bouton, onFaire, onOuvrir, idees, cache }: { dit: string; bouton?: string; onFaire: () => void; onOuvrir: (depuis: { x: number; y: number }) => void; idees: number; cache: boolean }) {
  const boite = useRef<HTMLElement>(null), signal = useRef<Signal>({ level: 0 }), tour = useRef(0);
  const [humeur, setHumeur] = useState<Mood>("idle"), [voix, setVoix] = useState(false), [parle, setParle] = useState(false), [loin, setLoin] = useState(false), [pret, setPret] = useState(false), [connu, setConnu] = useState(false);
  useEffect(() => {
    setParle(canSpeak()); setPret(true);
    const io = new IntersectionObserver(([e]) => setLoin(!e.isIntersecting), { rootMargin: "-80px 0px -40px" });
    io.observe(boite.current!);
    return () => { io.disconnect(); hush(); };
  }, []);
  // À chaque moment, l'orbe s'anime le temps de la phrase. La voix ne se met en route que si on l'a demandée.
  useEffect(() => {
    const n = ++tour.current;
    hush();
    if (cache) { setHumeur("idle"); return; }
    if (voix) { setHumeur("speak"); say(dit, (l) => { signal.current.level = Math.max(signal.current.level, l); }, () => tour.current === n).finally(() => { if (tour.current === n) setHumeur("idle"); }); return; }
    if (calm()) return;
    setHumeur("speak"); const t = setTimeout(() => setHumeur("idle"), 1800);
    return () => clearTimeout(t);
  }, [dit, voix, cache]);
  const ouvrir = (e: React.MouseEvent<HTMLElement>) => { setConnu(true); tour.current++; hush(); const r = (e.currentTarget.querySelector("canvas") ?? e.currentTarget).getBoundingClientRect(); onOuvrir({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); };
  const n = idees > 0 && <span className="pop absolute -right-0.5 -top-0.5 grid h-[22px] min-w-[22px] place-items-center rounded-full bg-signal px-1 text-xs font-bold text-[#14213d] ring-2 ring-[#0a1228]">{idees}</span>;
  return (
    <>
      <section ref={boite} aria-label="Veanio vous accompagne" className="guide night">
        <div className="guide-tete"><button type="button" onClick={ouvrir} aria-label={`Ouvrir l'écran de Veanio${idees ? `, ${idees} proposition${idees > 1 ? "s" : ""}` : ""}`} className="guide-orbe press"><span aria-hidden className="absolute inset-0"><Orb mood={humeur} signal={signal} turns={16} threads={false} slow /></span>{n}</button>
          {parle && <button type="button" aria-pressed={voix} onClick={() => { wakeVoice(); setVoix(!voix); }} aria-label={voix ? "Couper ma voix" : "Écouter ma voix"} title={voix ? "Couper ma voix" : "Écouter ma voix"} className={cx("guide-son press grid h-11 w-11 place-items-center rounded-full", voix ? "bg-white text-[#14213d]" : "text-white/80 hover:bg-white/10")}>{voix ? <Volume2 aria-hidden className="h-5 w-5" /> : <VolumeX aria-hidden className="h-5 w-5" />}</button>}</div>
        <div className="guide-mots">
          <p role="status" key={dit} className="fade-in self-center text-pretty text-lg font-medium leading-snug">{dit}</p>
          <div className="guide-gestes flex flex-wrap items-center gap-2">
            {bouton && <button type="button" onClick={() => { if (voix) wakeVoice(); onFaire(); }} className="press min-h-11 rounded-full bg-signal px-4 text-left text-[0.95rem] font-semibold text-[#14213d]">{bouton}</button>}
            <button type="button" onClick={ouvrir} className="press min-h-11 rounded-full border border-white/30 px-4 text-[0.95rem] font-medium hover:border-white/60">Voir mon écran</button>
          </div>
        </div>
      </section>
      {pret && loin && !cache && createPortal(
        <button type="button" onClick={ouvrir} data-companion aria-label="Parler à Veanio" title="Parler à Veanio" className="companion guide-bulle night press"><span aria-hidden className="absolute inset-0"><Orb mood="idle" turns={13} threads={false} slow /></span>{n}{!connu && <span aria-hidden className="guide-invite">Je suis Veanio, touchez-moi</span>}</button>, document.body)}
    </>
  );
}
