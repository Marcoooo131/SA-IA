"use client";
import { use } from "react";
import { ClientShell } from "@/components/ClientShell";
import { ManageBooking } from "@/components/ManageBooking";

export default function Page({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = use(params);
  return <ClientShell><ManageBooking slug={slug} token={token} /></ClientShell>;
}
