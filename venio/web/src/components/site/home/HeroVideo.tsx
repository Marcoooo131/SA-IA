"use client";
// Vidéo principale (45 s, verticale, sous-titrée). Elle démarre sans le son quand elle est visible et s'arrête hors écran.
// Un clic sur « Avec le son » la reprend du début. Avec « réduire les animations », elle attend un clic.
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTilt } from "./tilt";

export function HeroVideo() {
  const video = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const stopped = useRef(false); // arrêtée par le visiteur : on ne relance pas toute seule
  const tilt = useTilt<HTMLDivElement>(6);
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

  useEffect(() => {
    const v = video.current;
    if (!v || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !stopped.current) v.play().catch(() => {});
      else if (!e.isIntersecting) v.pause();
    }, { threshold: 0.3 });
    io.observe(v);
    return () => io.disconnect();
  }, []);

  const toggle = () => { const v = video.current!; stopped.current = !v.paused; if (v.paused) v.play().catch(() => {}); else v.pause(); };
  const sound = () => {
    const v = video.current!;
    v.muted = !v.muted; setMuted(v.muted);
    if (!v.muted) { v.currentTime = 0; stopped.current = false; v.play().catch(() => {}); }
  };
  const btn = "inline-flex h-11 items-center gap-2 rounded-full bg-white px-4 text-sm font-semibold text-ink transition-transform hover:scale-[1.03] active:scale-95";
  return (
    <div className="mx-auto w-full max-w-[340px]">
      <div ref={tilt} className="tilt relative">
        <div className="device rounded-[2.1rem] p-[3px]">
          <div className="relative overflow-hidden rounded-[1.95rem] bg-black">
            <video ref={video} muted loop playsInline preload="none" poster={`${base}/video/veanio-pub.jpg`} src={`${base}/video/veanio-pub.mp4`} onClick={toggle}
              onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
              onTimeUpdate={(e) => { const v = e.currentTarget; if (bar.current && v.duration) bar.current.style.transform = `scaleX(${v.currentTime / v.duration})`; }}
              className="aspect-[9/16] w-full cursor-pointer object-cover"
              aria-label="Présentation de Veanio en 45 secondes : un appel manqué, le SMS automatique, la réservation en ligne et l'agenda qui se remplit. Vidéo sous-titrée." />
            <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-white/20"><span ref={bar} className="block h-full origin-left scale-x-0 bg-signal" /></span>
          </div>
        </div>
      </div>
      <div className="relative mt-5 flex justify-center gap-2">
        <button type="button" onClick={sound} className={btn}>{muted ? <><VolumeX aria-hidden className="h-4 w-4" />Avec le son</> : <><Volume2 aria-hidden className="h-4 w-4" />Couper le son</>}</button>
        <button type="button" onClick={toggle} className={btn} aria-label={playing ? "Mettre la vidéo en pause" : "Lire la vidéo"}>{playing ? <Pause aria-hidden className="h-4 w-4" /> : <Play aria-hidden className="h-4 w-4" />}</button>
      </div>
    </div>
  );
}
