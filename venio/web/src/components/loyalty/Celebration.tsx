"use client";
import { Gift } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button, Modal } from "@/components/ui";
import type { Quality } from "./quality";

/** Pluie courte de particules aux couleurs de la carte : 1,6 s, puis plus rien ne tourne. */
function Particles({ colors }: { colors: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current, g = c?.getContext("2d");
    if (!c || !g) return;
    let raf = 0, stop = false;
    const start = () => {   // après l'ouverture de la fenêtre : avant, elle n'a pas encore de taille
    if (stop) return;
    const r = Math.min(window.devicePixelRatio || 1, 2), W = c.clientWidth, H = c.clientHeight;
    c.width = W * r; c.height = H * r; g.scale(r, r);
    const ps = Array.from({ length: 46 }, (_, i) => { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.5, v = 150 + Math.random() * 230;
      return { x: W / 2, y: H * 0.42, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: 3 + Math.random() * 4, a: Math.random() * 6, w: (Math.random() - 0.5) * 12, c: colors[i % colors.length], round: i % 3 === 0 }; });
    const t0 = performance.now(); let last = t0;
    const draw = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.033), t = (now - t0) / 1600; last = now;
      g.clearRect(0, 0, W, H);
      if (t >= 1) return;
      g.globalAlpha = Math.min(1, (1 - t) * 2);
      for (const p of ps) { p.vy += 420 * dt; p.vx *= 0.985; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.w * dt; g.fillStyle = p.c; g.save(); g.translate(p.x, p.y); g.rotate(p.a);
        if (p.round) { g.beginPath(); g.arc(0, 0, p.s * 0.6, 0, 7); g.fill(); } else g.fillRect(-p.s, -p.s * 0.4, p.s * 2, p.s * 0.8); g.restore(); }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    };
    const wait = setTimeout(start, 500);
    return () => { stop = true; clearTimeout(wait); cancelAnimationFrame(raf); };
  }, [colors]);
  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />;
}

/** Récompense réellement débloquée (dernier état confirmé par le serveur). */
export function RewardReveal({ open, onClose, label, colors, quality }: { open: boolean; onClose: () => void; label: string; colors: string[]; quality: Quality }) {
  return (
    <Modal open={open} onClose={onClose} title="Récompense débloquée" size="sm">
      <div className="relative -mx-5 -my-4 overflow-hidden px-6 py-8 text-center">
        {open && quality !== "eco" && <Particles colors={colors} />}
        <span className={`relative mx-auto grid h-24 w-24 place-items-center rounded-[1.6rem] bg-gradient-to-br from-[#ffb465] to-signal text-ink shadow-float ${open && quality !== "eco" ? "lc-gift" : ""}`}><Gift aria-hidden className="h-12 w-12" strokeWidth={1.6} /></span>
        <p className="relative mt-5 text-xl font-semibold text-ink">{label}</p>
        <p className="relative mt-1 text-ink-muted">Elle vous attend sur votre carte. Demandez-la lors de votre prochain passage.</p>
        <Button size="lg" className="relative mt-5 w-full" onClick={onClose}>Voir ma carte</Button>
      </div>
    </Modal>
  );
}
