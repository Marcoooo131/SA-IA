"use client";
// Bouton d'action du site. Il a l'épaisseur des plaques de la vidéo et porte le fil du logo :
// le point orange part au survol, se pose dans l'anneau, et tourne en boucle pendant que la page suivante arrive.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "@/components/ui";
import { useMagnet } from "@/components/motion/gestes";
import { buzz, calm } from "@/lib/motion";

const TONES = { signal: "cta-signal bg-signal text-ink", ink: "cta-ink bg-ink text-white", light: "cta-light bg-white text-ink" } as const;

export function Cta({ href, tone = "signal", className, children }: { href: string; tone?: keyof typeof TONES; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLAnchorElement>(null), path = usePathname();
  useMagnet(ref);
  const [wake, setWake] = useState(false);
  const [going, setGoing] = useState(false);
  // Sur téléphone il n'y a pas de survol : le fil se dessine une fois, quand le bouton arrive à l'écran.
  useEffect(() => {
    const el = ref.current;
    if (!el || calm()) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setWake(true); io.disconnect(); } }, { threshold: 0.9 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => setGoing(false), [path]);
  useEffect(() => { if (!going) return; const t = setTimeout(() => setGoing(false), 5000); return () => clearTimeout(t); }, [going]);
  return (
    <Link ref={ref} href={href} onClick={(e) => { buzz(); if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !href.includes("#")) setGoing(true); }} onAnimationEnd={(e) => { if (e.animationName === "cta-point") setWake(false); }}
      data-wake={wake || undefined} data-going={going || undefined} className={cx("cta inline-flex min-h-[54px] select-none items-center justify-center gap-3 rounded-control px-6 text-center font-semibold leading-tight", TONES[tone], className)}>
      <span data-pull className="inline-flex items-center gap-3">{children}<CtaThread /></span>
    </Link>
  );
}

export function CtaThread() {
  return (
    <svg aria-hidden viewBox="0 0 40 22" className="h-[22px] w-10 shrink-0 overflow-visible" fill="none" strokeWidth={2.6} strokeLinecap="round">
      <path d="M5 16C16 16 14 7 25.5 7" stroke="currentColor" opacity={0.28} />
      <path d="M5 16C16 16 14 7 25.5 7" stroke="currentColor" pathLength={1} className="cta-line" />
      <circle cx={31} cy={7} r={5.2} stroke="currentColor" />
      <circle r={3.4} className="cta-dot" />
    </svg>
  );
}

/** Action secondaire : un trait orange se tire sous le bouton, comme le fil. */
export function LineButton({ href, night, className, children }: { href: string; night?: boolean; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLAnchorElement>(null);
  useMagnet(ref);
  return <Link ref={ref} href={href} className={cx("line-btn relative inline-flex min-h-[54px] items-center justify-center overflow-hidden rounded-control border px-5 text-center font-medium leading-tight", night ? "border-white/35 text-white hover:bg-white/10" : "border-line-strong bg-surface text-ink hover:border-ink/50", className)}><span data-pull>{children}</span></Link>;
}
