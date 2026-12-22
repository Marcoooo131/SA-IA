"use client";
import { Eye, EyeOff } from "lucide-react";
import { useState, type InputHTMLAttributes } from "react";
import { Input } from "@/components/ui";

/** Mot de passe avec bouton pour l'afficher : évite les fautes de frappe sur téléphone. */
export function PasswordInput({ invalid, ...p }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative block">
      <Input {...p} invalid={invalid} type={show ? "text" : "password"} className="pr-12" />
      <button type="button" onClick={(e) => { e.preventDefault(); setShow(!show); }} title={show ? "Masquer" : "Afficher"} aria-pressed={show}
        className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-control text-ink-muted hover:text-ink">
        {show ? <EyeOff aria-hidden className="h-5 w-5" /> : <Eye aria-hidden className="h-5 w-5" />}<span className="sr-only">{show ? "Masquer" : "Afficher"} les caractères</span>
      </button>
    </span>
  );
}
