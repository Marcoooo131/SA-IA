"use client";
// Un devis ou un plan rendu dans la conversation : l'essentiel se lit sans quitter le fil.
import { ExternalLink, FileDown, Share2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, buttonClass, cx, useToast } from "@/components/ui";
import { canShareFiles, euros, sharePdf, type Doc, type View } from "@/lib/devis";

export function PdfActions({ pdf, name, size = "sm" }: { pdf: string; name: string; size?: "sm" | "md" }) {
  const toast = useToast(), [share, setShare] = useState(false), [busy, setBusy] = useState(false), [app, setApp] = useState(false);
  useEffect(() => { setShare(canShareFiles()); setApp(/VeanioVoix/.test(navigator.userAgent)); }, []);
  const send = async () => { setBusy(true); const why = await sharePdf(pdf, name); setBusy(false); if (why) toast(why, "error"); };
  return <>
    <a href={pdf} {...(app ? {} : { target: "_blank", rel: "noreferrer" })} className={buttonClass("secondary", size)}><FileDown aria-hidden className="h-4 w-4" />PDF</a>
    {share && <Button variant="secondary" size={size} loading={busy} icon={<Share2 className="h-4 w-4" />} onClick={send}>Partager</Button>}
  </>;
}

/** Les vues d'un plan, une à la fois. Le dessin est toujours sur fond blanc, comme sur le papier. */
export function Views({ views, className }: { views: View[]; className?: string }) {
  const [at, setAt] = useState(0), v = views[Math.min(at, views.length - 1)];
  return (
    <div className={className}>
      <div role="tablist" aria-label="Vues du plan" className="flex gap-1.5 overflow-x-auto pb-2 [scrollbar-width:none]">{views.map((x, i) => (
        <button key={x.name} type="button" role="tab" aria-selected={x === v} onClick={() => setAt(i)} className={cx("press min-h-9 shrink-0 whitespace-nowrap rounded-full border px-3 text-sm font-medium", x === v ? "border-signal bg-signal text-ink" : "border-line-strong text-ink-muted")}>{x.name.replace("Vue de face, ", "Face : ").replace("Plan de dessus", "Dessus")}</button>))}</div>
      <a href={v.svg} target="_blank" rel="noreferrer" title="Agrandir" className="block overflow-hidden rounded-field bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={v.svg} alt={`${v.name}, cotes en centimètres`} className="h-auto w-full" />
      </a>
      <p className="mt-1.5 text-xs text-ink-muted">Cotes en centimètres, échelle 1:{v.scale} sur le PDF</p>
    </div>
  );
}

export function DocCard({ doc, onNavigate }: { doc: Doc; onNavigate?: () => void }) {
  const more = doc.type === "devis" ? doc.lines.length - 5 : 0;
  return (
    <article aria-label={doc.title} className="overflow-hidden rounded-card border border-signal/40 bg-surface shadow-card">
      <header className="flex items-start justify-between gap-4 px-4 pb-3 pt-4">
        <div className="min-w-0"><h3 className="font-semibold">{doc.title}</h3>{doc.sub && <p className="truncate text-sm text-ink-muted">{doc.sub}</p>}</div>
        {doc.type === "devis" && <p className="shrink-0 text-xl font-semibold tabular-nums tracking-tight">{euros(doc.total)}</p>}
      </header>
      {doc.type === "devis" ? (
        <ul className="divide-y divide-line border-y border-line">{doc.lines.slice(0, 5).map((l, i) => (
          <li key={i} className="flex items-baseline justify-between gap-4 px-4 py-2.5"><span className="min-w-0"><span className="block">{l.label}</span><span className="text-sm text-ink-muted">{l.qty}{l.calc && ` (${l.calc})`}</span></span><span className="shrink-0 tabular-nums">{euros(l.total)}</span></li>))}
          {more > 0 && <li className="px-4 py-2.5 text-sm text-ink-muted">Et {more} autre{more > 1 && "s"} ligne{more > 1 && "s"}</li>}</ul>
      ) : <Views views={doc.views} className="px-4" />}
      {doc.type === "plan" && doc.alerts.length > 0 && <ul className="mx-4 mt-3 list-disc space-y-1 pl-5 text-sm text-ink-muted">{doc.alerts.map((a) => <li key={a}>{a}</li>)}</ul>}
      {doc.type === "devis" && doc.missing.length > 0 && <p className="px-4 pt-3 text-sm text-ink-muted">Avant de le donner au client : {doc.missing.join(", ")}. <Link href="/app/devis?vue=entreprise" onClick={onNavigate} className="font-medium text-ink underline underline-offset-2">Compléter</Link></p>}
      <div className="flex flex-wrap gap-2 p-4"><Link href={doc.href} onClick={onNavigate} className={buttonClass("primary", "sm")}><ExternalLink aria-hidden className="h-4 w-4" />Ouvrir</Link><PdfActions pdf={doc.pdf} name={doc.title} /></div>
    </article>
  );
}
