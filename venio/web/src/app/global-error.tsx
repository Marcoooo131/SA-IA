"use client";
import { PageError } from "@/components/PageError";

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return <html lang="fr"><body style={{ fontFamily: "system-ui, sans-serif", color: "#14213d", background: "#fbfaf7" }}><PageError error={error} /></body></html>;
}
