"use client";
import { PageError } from "@/components/PageError";

export default function RouteError({ error }: { error: Error & { digest?: string } }) { return <PageError error={error} />; }
