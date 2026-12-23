import type { Metadata } from "next";
import { StopView } from "@/components/growth/StopView";

export const metadata: Metadata = { title: "Vos préférences", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function StopPage({ params }: { params: Promise<{ slug: string; code: string }> }) {
  const { slug, code } = await params;
  return <StopView slug={slug} code={decodeURIComponent(code)} />;
}
