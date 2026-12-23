"use client";
import { Download } from "lucide-react";
import { buttonClass } from "@/components/ui";
import { passage } from "@/lib/passage";

export function AppDownload({ href }: { href: string }) {
  return <a href={href} onClick={() => passage("app")} className={buttonClass("primary", "lg")}><Download aria-hidden className="h-5 w-5" />Télécharger l&apos;application</a>;
}
