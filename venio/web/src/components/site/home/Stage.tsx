"use client";
// Éléments de décor communs aux animations de l'accueil, dans l'univers 3D de la vidéo Veanio.
import { useEffect, useRef, type ReactNode } from "react";
import { cx } from "@/components/ui";
import { useTilt } from "./tilt";

/** Extrait 3D de la vidéo : joué une fois quand il devient visible, puis figé sur sa dernière image.
 *  `replay` : à chaque changement de valeur, l'extrait est rejoué. */
export function Clip({ name, ratio, label, replay, className }: { name: string; ratio: string; label: string; replay?: unknown; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const first = useRef(true);
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    const v = ref.current;
    if (!v || reduced()) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { v.play().catch(() => {}); io.disconnect(); } }, { threshold: 0.45 });
    io.observe(v);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const v = ref.current;
    if (!v || reduced() || (!v.ended && !v.paused)) return;
    const t = setTimeout(() => { v.currentTime = 0; v.play().catch(() => {}); }, 250);
    return () => clearTimeout(t);
  }, [replay]);
  return (
    <video ref={ref} muted playsInline preload="none" poster={`${base}/video/3d-${name}.jpg`} src={`${base}/video/3d-${name}.mp4`} aria-label={label}
      style={{ aspectRatio: ratio }} className={cx("w-full object-cover", className)} />
  );
}

/** Téléphone en volume : tranche métallique, reflet, inclinaison vers le pointeur et léger flottement. */
export function Phone3D({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useTilt<HTMLDivElement>(11);
  return (
    <div className={cx("phone-float mx-auto w-[286px]", className)}>
      <div ref={ref} className="tilt phone-rest relative">
        <div className="device device-edge relative rounded-[2.6rem] p-[2.5px]">
          <div className="rounded-[2.45rem] bg-black p-[7px]">
            <div className="relative h-[560px] overflow-hidden rounded-[2.05rem] bg-[#0b1a3c]">
              {children}
              <span aria-hidden className="absolute left-1/2 top-2.5 z-20 h-3 w-3 -translate-x-1/2 rounded-full bg-black ring-1 ring-white/10" />
              <span aria-hidden className="glare pointer-events-none absolute inset-0 z-20" />
            </div>
          </div>
        </div>
      </div>
      <span aria-hidden className="floor mx-auto mt-6 block h-7 w-[85%]" />
    </div>
  );
}

/** Notification en relief, comme les plaques de la vidéo. */
export function Slab({ icon, title, text, tone = "light", className }: { icon: ReactNode; title: string; text: string; tone?: "light" | "missed" | "ok"; className?: string }) {
  return (
    <div aria-hidden className={cx("slab flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left", tone === "missed" ? "slab-missed text-white" : "slab-light text-ink", className)}>
      <span className={cx("grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white", tone === "missed" ? "bg-[#d8183a]" : tone === "ok" ? "bg-[#1fc96b]" : "bg-signal")}>{icon}</span>
      <span className="pr-2"><span className="block whitespace-nowrap text-sm font-bold leading-tight">{title}</span><span className={cx("block whitespace-nowrap text-xs", tone === "missed" ? "text-white/60" : "text-ink-muted")}>{text}</span></span>
    </div>
  );
}

/** Éclats rouges : la notification « Appel manqué » se brise quand Veanio prend le relais. */
export function Shards() {
  return (
    <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 z-30">
      {[...Array(26)].map((_, i) => {
        const a = i * 2.399, d = 70 + ((i * 47) % 130);
        return <i key={i} className="shard absolute block rounded-[2px]" style={{ width: 5 + (i % 4) * 3, height: 5 + (i % 3) * 4, background: i % 6 === 0 ? "#fff" : i % 5 === 0 ? "#f28c28" : i % 2 ? "#d8183a" : "#8d0f26",
          "--x": `${Math.round(Math.cos(a) * d * 1.3)}px`, "--y": `${Math.round(Math.sin(a) * d - 30)}px`, "--r": `${(i * 97) % 720}deg`, animationDelay: `${(i % 5) * 15}ms` } as React.CSSProperties} />;
      })}
    </span>
  );
}
