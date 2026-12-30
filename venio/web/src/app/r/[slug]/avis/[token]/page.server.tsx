"use client";
import { use } from "react";
import { ClientShell } from "@/components/ClientShell";
import { ReviewForm } from "@/components/ReviewForm";

export default function Page({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = use(params);
  return <ClientShell><ReviewForm slug={slug} token={token} /></ClientShell>;
}
