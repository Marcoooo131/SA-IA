"use client";
// Film en motion design : se lance sans le son quand il devient visible, s'arrête quand il sort de l'écran.
// Un clic remet le film au début avec le son. Avec « réduire les animations », il attend un clic.
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function HeroFilm() {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [vertical, setVertical] = useState<boolean | null>(null); // format choisi une fois côté navigateur
  const stopped = useRef(false); // arrêté par le visiteur : on ne relance pas tout seul
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

  useEffect(() => { setVertical(window.matchMedia("(max-width: 767px)").matches); }, []);
  useEffect(() => {
    const v = video.current;
    if (!v || vertical === null || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !stopped.current) v.play().catch(() => {});
      else if (!e.isIntersecting) v.pause();
    }, { threshold: 0.35 });
    io.observe(v);
    return () => io.disconnect();
  }, [vertical]);

  const toggle = () => { const v = video.current!; stopped.current = !v.paused; if (v.paused) v.play().catch(() => {}); else v.pause(); };
  const sound = () => {
    const v = video.current!;
    v.muted = !v.muted; setMuted(v.muted);
    if (!v.muted) { v.currentTime = 0; stopped.current = false; v.play().catch(() => {}); }
  };
  const name = vertical ? "veanio-film-vertical" : "veanio-film";
  const btn = "inline-flex h-11 items-center gap-2 rounded-full bg-white px-4 text-sm font-semibold text-ink shadow-float transition-transform hover:scale-[1.03] active:scale-95";
  return (
    <div className="relative mx-auto max-w-[460px] md:max-w-none">
      <div className="overflow-hidden rounded-[1.75rem] border border-line bg-paper shadow-float">
        <video ref={video} key={name} muted loop playsInline preload="none" poster={`${base}/video/${name}.jpg`} src={vertical === null ? undefined : `${base}/video/${name}.mp4`}
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onClick={toggle} className="aspect-[4/5] w-full cursor-pointer object-cover md:aspect-video"
          aria-label="Film de 32 secondes : un salon manque un appel, Veanio écrit à la cliente, elle réserve seule et le rendez-vous arrive dans l'agenda." />
      </div>
      <div className="mt-4 flex justify-center gap-2 md:absolute md:bottom-5 md:right-5 md:mt-0">
        <button type="button" onClick={sound} className={btn}>{muted ? <><VolumeX aria-hidden className="h-4 w-4" />Regarder avec le son</> : <><Volume2 aria-hidden className="h-4 w-4" />Couper le son</>}</button>
        <button type="button" onClick={toggle} className={btn} aria-label={playing ? "Mettre le film en pause" : "Lire le film"}>{playing ? <Pause aria-hidden className="h-4 w-4" /> : <Play aria-hidden className="h-4 w-4" />}</button>
      </div>
    </div>
  );
}
