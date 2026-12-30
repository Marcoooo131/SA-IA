"use client";
// Connexion, inscription, mot de passe : le même cadre, avec le fil de Veanio qui avance avec les étapes.
import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import "@/app/studio.css";
import "@/app/espace.css";
import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { DrawnCheck } from "@/components/motion";
import { LanguageSwitch } from "@/components/site/LanguageSwitch";
import { Input, Logo } from "@/components/ui";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** `progress` de 0 à 1 : le point orange va du signal au rendez-vous. */
export function AuthShell({ title, intro, children, progress = 0.5, wide }: { title: ReactNode; intro?: ReactNode; children: ReactNode; progress?: number; wide?: boolean }) {
  return (
    <main className="studio espace entree flex min-h-dvh flex-col px-4 py-5 md:px-8">
      {/* Le même bureau que sur le site : on y entre avant de se connecter. */}
      <picture aria-hidden>
        <source media="(max-aspect-ratio: 1/1)" type="image/avif" srcSet={`${base}/decor/bureau-p-tout.avif`} />
        <source media="(max-aspect-ratio: 1/1)" srcSet={`${base}/decor/bureau-p-tout.webp`} />
        <source type="image/avif" srcSet={`${base}/decor/bureau-tout.avif`} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${base}/decor/bureau-tout.webp`} alt="" decoding="async" />
      </picture>
      <div className="flex items-center justify-between"><Link href="/" className="press"><Logo inverted className="text-lg" /></Link><LanguageSwitch className="ml-auto" /></div>
      <div className={`entree-verre mx-auto my-auto w-full px-5 py-6 md:px-8 md:py-8 ${wide ? "max-w-xl" : "max-w-md"}`}>
        <svg viewBox="0 0 400 44" fill="none" aria-hidden className="mb-5 w-full">
          <path d="M14 34C190 34 180 14 362 14" stroke="rgb(255 255 255 / 0.18)" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M14 34C190 34 180 14 362 14" stroke="#f28c28" strokeWidth="3.5" strokeLinecap="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - progress} style={{ transition: "stroke-dashoffset 900ms var(--ease-out-soft)" }} />
          <circle cx="10" cy="34" r="7" fill="#f28c28" /><circle cx="376" cy="14" r="10.5" stroke="#fff" strokeWidth="4" className={progress >= 1 ? "pop" : undefined} />
        </svg>
        <h1 className="font-display text-4xl font-semibold tracking-tight">{title}</h1>
        {intro && <p className="mt-2 text-ink-muted">{intro}</p>}
        {children}
      </div>
    </main>
  );
}

/** Mot de passe avec bouton pour le relire. `min` : la longueur demandée se valide à la frappe. */
export function PasswordInput({ min, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { min?: number }) {
  const [show, setShow] = useState(false);
  const n = String(p.value ?? "").length;
  return (
    <span className="block">
      <span className="relative block"><Input aria-label="Mot de passe" {...p} minLength={min} type={show ? "text" : "password"} className="pr-12" />
        <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Masquer le mot de passe" : "Afficher le mot de passe"} className="press absolute right-1 top-1/2 -mt-5 grid h-10 w-10 place-items-center rounded-control text-ink-muted hover:text-ink">{show ? <EyeOff aria-hidden className="h-[18px] w-[18px]" /> : <Eye aria-hidden className="h-[18px] w-[18px]" />}</button></span>
      {min && <span className="mt-2 flex items-center gap-2 text-xs text-ink-muted"><span aria-hidden className="h-1 flex-1 overflow-hidden rounded-full bg-sunken"><span className={`block h-full origin-left rounded-full transition-[transform,background-color] duration-300 ${n >= min ? "bg-success" : "bg-signal"}`} style={{ transform: `scaleX(${Math.min(1, n / min)})` }} /></span>
        <span className="flex w-28 items-center justify-end gap-1">{n >= min ? <><DrawnCheck className="h-4 w-4 text-success" />C&apos;est bon</> : `${min} caractères min.`}</span></span>}
    </span>
  );
}
