"use client";
// Parrainage : le code de l'entreprise, son lien d'inscription, les filleuls et les mois offerts.
import { Check, Copy, Gift, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Card, CardHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { fmtDate } from "@/lib/format";

type Referral = {
  code: string; link: string; months_earned: number;
  referrals: { name: string; status: string; created_at: string }[];
  gifts: { kind: string; months: number | null; percent: number | null; source: string; detail: string | null; status: string; created_at: string }[];
};

export function ReferralCard() {
  const [d, setD] = useState<Referral | null>(null);
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  useEffect(() => { api<Referral>("/referral").then(setD).catch(() => {}); }, []);
  if (!d) return null;

  const copy = async (what: "code" | "link") => {
    try { await navigator.clipboard.writeText(what === "code" ? d.code : d.link); setCopied(what); setTimeout(() => setCopied(null), 1800); } catch { /* rien */ }
  };
  const share = async () => {
    const text = `J'utilise Veanio pour mes rendez-vous et je te le recommande. Inscris-toi avec mon code ${d.code} : ${d.link}`;
    try { if (navigator.share) await navigator.share({ title: "Veanio", text }); else await navigator.clipboard.writeText(text); } catch { /* annulé */ }
  };

  return (
    <Card id="parrainage" className="space-y-4">
      <CardHeader title="Parrainez un professionnel, gagnez un mois"
        description="Un professionnel s'inscrit avec votre code : dès son premier mois payé, un mois d'abonnement vous est offert. Sans limite." />
      <div className="flex flex-wrap items-center gap-3">
        <span className="tabular rounded-control border border-dashed border-ink/40 bg-sunken px-4 py-2 text-xl font-semibold tracking-widest">{d.code}</span>
        <Button variant="secondary" size="sm" onClick={() => copy("code")}>{copied === "code" ? <Check aria-hidden className="h-4 w-4" /> : <Copy aria-hidden className="h-4 w-4" />}Copier le code</Button>
        <Button variant="secondary" size="sm" onClick={() => copy("link")}>{copied === "link" ? <Check aria-hidden className="h-4 w-4" /> : <Copy aria-hidden className="h-4 w-4" />}Copier le lien</Button>
        <Button size="sm" onClick={share}><Share2 aria-hidden className="h-4 w-4" />Partager</Button>
      </div>
      <p className="flex items-center gap-2 text-sm"><Gift aria-hidden className="h-4 w-4 text-signal-strong" />
        {d.months_earned > 0 ? `${d.months_earned} mois gagné${d.months_earned > 1 ? "s" : ""} grâce au parrainage.` : "Pas encore de mois gagné."}</p>
      {d.referrals.length > 0 && (
        <ul className="divide-y divide-line text-sm">
          {d.referrals.map((r, i) => (
            <li key={i} className="flex items-center justify-between py-2">
              <span>{r.name} <span className="text-ink-muted">· inscrit le {fmtDate(r.created_at)}</span></span>
              <Badge tone={r.status === "rewarded" ? "good" : "neutral"}>{r.status === "rewarded" ? "Mois offert" : "En essai"}</Badge>
            </li>
          ))}
        </ul>
      )}
      {d.gifts.length > 0 && (
        <div>
          <p className="mb-1 text-sm font-medium">Mois offerts et remises</p>
          <ul className="space-y-1 text-sm text-ink-muted">
            {d.gifts.map((g, i) => (
              <li key={i}>{fmtDate(g.created_at)} · {g.kind === "free_months" ? `${g.months} mois offert${(g.months ?? 1) > 1 ? "s" : ""}` : `Remise de ${g.percent} %`}
                {g.source === "referral" ? " (parrainage)" : ""}{g.detail ? ` — ${g.detail}` : ""}</li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
