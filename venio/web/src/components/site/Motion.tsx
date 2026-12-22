"use client";
import { useEffect, useRef, useState } from "react";
import { cx } from "@/components/ui";

/** Apparition au défilement. Sans JavaScript ou avec « réduire les animations », le contenu est simplement affiché. */
export function Reveal({ children, className, delay = 0, as: Tag = "div" }: { children: React.ReactNode; className?: string; delay?: number; as?: "div" | "li" | "section" }) {
  const ref = useRef<HTMLElement>(null);
  const [state, setState] = useState<"idle" | "ready" | "in">("idle");
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.9) return; // déjà visible au chargement : pas d'effet
    setState("ready");
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setState("in"); io.disconnect(); } }, { rootMargin: "0px 0px -10% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag ref={ref as never} style={delay ? { transitionDelay: `${delay}ms` } : undefined}
      className={cx(className, state !== "idle" && "reveal-ready", state === "in" && "reveal-in")}>
      {children}
    </Tag>
  );
}

/** Mot qui alterne dans un titre (le texte complet reste lisible par les lecteurs d'écran). */
export function RotatingWord({ words, interval = 2200, className }: { words: string[]; interval?: number; className?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % words.length), interval);
    return () => clearInterval(t);
  }, [words.length, interval]);
  return (
    <>
      <span className="sr-only">{words.join(", ")}</span>
      <span aria-hidden key={i} className={cx("word-swap inline-block", className)}>{words[i]}</span>
    </>
  );
}
