import type { Viewport } from "next";
import "../studio.css";
import { PageTransition } from "@/components/motion";
import { Passage } from "@/components/site/Passage";
import { PassageCounter } from "@/components/site/PassageCounter";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0a0a0b" };

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="studio">
      <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-ink focus:px-4 focus:py-2 focus:text-white">Aller au contenu</a>
      <SiteHeader />
      <main id="contenu"><PageTransition quiet>{children}</PageTransition></main>
      <SiteFooter />
      <PassageCounter />
      <Passage />
    </div>
  );
}
