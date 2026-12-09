"use client";
import { use } from "react";
import { ReviewForm } from "@/components/ReviewForm";

export default function Page({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = use(params);
  return <ReviewForm slug={slug} token={token} />;
}
