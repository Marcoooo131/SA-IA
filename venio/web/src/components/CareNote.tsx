"use client";
// Ce qu'il ne faut pas rater avant de commencer : l'allergie ou la fragilité que le professionnel a lui-même notée. Rien n'est deviné.
import { TriangleAlert } from "lucide-react";
import { plain } from "@/lib/format";

const CARE = /\b(?:allerg|asthm|diabet|epilep|enceinte|grossesse|intoleran|cardiaque|pacemaker|opere|blessure|blesse|hernie|sans gluten|anaphyla|epipen|ventoline)/;

export function CareNote({ texts }: { texts: (string | null | undefined)[] }) {
  const lines = [...new Set(texts.flatMap((t) => (t ?? "").split("\n")).map((l) => l.trim()).filter((l) => l && CARE.test(plain(l))))].slice(0, 4);
  if (!lines.length) return null;
  return (
    <div role="note" aria-label="À ne pas oublier" className="flex gap-2.5 rounded-control border border-warning bg-warning-soft p-3 text-sm">
      <TriangleAlert aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
      <div className="min-w-0 font-medium">{lines.map((l) => <p key={l} className="break-words">{l}</p>)}</div>
    </div>
  );
}
