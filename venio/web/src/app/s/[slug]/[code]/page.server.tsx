import type { Metadata } from "next";
import { ClientShell } from "@/components/ClientShell";
import { StopView } from "@/components/growth/StopView";

export const metadata: Metadata = { title: "Vos préférences", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function StopPage({ params }: { params: Promise<{ slug: string; code: string }> }) {
  const { slug, code } = await params;
  return <ClientShell><StopView slug={slug} code={decodeURIComponent(code)} /></ClientShell>;
}
