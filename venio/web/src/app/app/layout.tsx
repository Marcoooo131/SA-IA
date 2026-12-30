import "../studio.css";
import "../espace.css";
import type { Viewport } from "next";
import { AppShell } from "@/components/AppShell";

export const metadata = { title: "Espace entreprise" };
export const viewport: Viewport = { themeColor: "#0a0a0b", colorScheme: "dark" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className="studio espace"><AppShell>{children}</AppShell></div>;
}
