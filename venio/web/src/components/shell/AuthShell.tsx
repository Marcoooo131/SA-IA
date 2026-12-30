"use client";
// Connexion, inscription, mot de passe : le même cadre, avec le fil de Veanio qui avance avec les étapes.
import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { DrawnCheck } from "@/components/motion";
import { LanguageSwitch } from "@/components/site/LanguageSwitch";
import { Input, Logo } from "@/components/ui";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** `progress` de 0 à 1 : le point orange va du signal au rendez-vous. */
export function AuthShell({ title, intro, children, progress = 0.5, wide }: { title: ReactNode; intro?: ReactNode; children: ReactNode; progress?: number; wide?: boolean }) {
  return (
    <main className="min-h-dvh lg:grid lg:grid-cols-[minmax(0,13fr)_minmax(0,21fr)]">
      <aside className="relative isolate hidden overflow-hidden bg-[#0a0a0b] p-12 text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        {/* Le même bureau que sur le site ; chargé seulement quand le panneau est affiché. */}
        <picture className="absolute inset-0 -z-10">
          <source type="image/avif" srcSet={`${base}/decor/bureau-p-tout.avif`} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${base}/decor/bureau-p-tout.webp`} alt="" loading="lazy" decoding="async" className="size-full origin-bottom scale-110 object-cover object-[52%_100%]" />
        </picture>
        <div aria-hidden className="absolute inset-0 -z-10 bg-linear-to-t from-[#0a0a0b] via-transparent via-35% to-transparent" />
        <Link href="/" className="press self-start"><Logo inverted className="text-lg" /></Link>
        <svg viewBox="0 0 400 300" fill="none" aria-hidden className="mt-8 w-full max-w-[17rem]">
          <path id="chemin" d="M40 230C190 230 160 80 318 80" stroke="rgb(255 255 255 / 0.18)" strokeWidth="3" strokeLinecap="round" />
          <path d="M40 230C190 230 160 80 318 80" stroke="#f28c28" strokeWidth="5" strokeLinecap="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - progress} style={{ transition: "stroke-dashoffset 900ms var(--ease-out-soft)" }} />
          <circle cx="40" cy="230" r="13" fill="#f28c28" /><circle cx="346" cy="80" r="26" stroke="#fff" strokeWidth="8" className={progress >= 1 ? "pop" : undefined} />
        </svg>
        <p className="mt-auto max-w-sm font-display text-3xl font-semibold leading-tight">Du premier signal au rendez-vous, sans décrocher.</p>
      </aside>
      <div className="flex min-h-dvh flex-col px-5 py-8 lg:py-12">
        <div className="flex items-center justify-between"><Link href="/" className="press lg:hidden"><Logo className="text-lg" /></Link><LanguageSwitch className="ml-auto" /></div>
        <div className={`mx-auto my-auto w-full py-10 ${wide ? "max-w-xl" : "max-w-sm"}`}>
          <h1 className="font-display text-4xl font-semibold tracking-tight">{title}</h1>
          {intro && <p className="mt-2 text-ink-muted">{intro}</p>}
          {children}
        </div>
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
