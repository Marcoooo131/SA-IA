import "../studio.css";
import "../espace.css";
import type { Viewport } from "next";
import { MobileShell } from "@/components/mobile/MobileShell";

export const metadata = { title: "Veanio", robots: { index: false } };
export const viewport: Viewport = { themeColor: "#0a0a0b", colorScheme: "dark" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className="studio espace"><MobileShell>{children}</MobileShell></div>;
}
