"use client";
// Parrainage : le code de l'entreprise, son lien d'inscription, les filleuls et les mois offerts.
import { Check, Copy, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, Badge, Button, Card, CardHeader } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { PageSkeleton } from "@/components/motion";

type Referral = {
  code: string; link: string; months_earned: number;
  referrals: { name: string; status: string; created_at: string }[];
  gifts: { kind: string; months: number | null; percent: number | null; source: string; detail: string | null; status: string; created_at: string }[];
};

export function ReferralPanel() {
  const [d, setD] = useState<Referral | null>(null);
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<Referral>("/referral").then(setD).catch((e) => setError(errorMessage(e))); }, []);
  if (error) return <Alert>{error}</Alert>;
  if (!d) return <PageSkeleton />;

  const copy = async (what: "code" | "link") => {
    try { await navigator.clipboard.writeText(what === "code" ? d.code : d.link); setCopied(what); setTimeout(() => setCopied(null), 1800); } catch { /* rien */ }
  };
  const share = async () => {
    const text = `J'utilise Veanio pour mes rendez-vous et je te le recommande. Inscris-toi avec mon code ${d.code} : ${d.link}`;
    try { if (navigator.share) await navigator.share({ title: "Veanio", text }); else await navigator.clipboard.writeText(text); } catch { /* annulé */ }
  };

  const stats: [string, number, string][] = [
    ["Parrainages", d.referrals.length, "professionnels inscrits avec votre code"],
    ["Abonnés", d.referrals.filter((r) => r.status === "rewarded").length, "ont payé leur premier mois"],
    ["Mois gagnés", d.months_earned, "offerts sur votre abonnement"],
  ];

  return (
    <div className="space-y-5">
      <Card className="space-y-4">
        <CardHeader title="Votre code de parrainage"
          description="Donnez-le autour de vous. Quand un professionnel s'inscrit avec et paie son premier mois, vous gagnez un mois d'abonnement. Sans limite." />
        <div className="flex flex-wrap items-center gap-3">
          <span className="tabular rounded-control border border-dashed border-ink/40 bg-sunken px-4 py-2 text-xl font-semibold tracking-widest">{d.code}</span>
          <Button variant="secondary" size="sm" onClick={() => copy("code")}>{copied === "code" ? <Check aria-hidden className="h-4 w-4" /> : <Copy aria-hidden className="h-4 w-4" />}Copier le code</Button>
          <Button variant="secondary" size="sm" onClick={() => copy("link")}>{copied === "link" ? <Check aria-hidden className="h-4 w-4" /> : <Copy aria-hidden className="h-4 w-4" />}Copier le lien</Button>
          <Button size="sm" onClick={share}><Share2 aria-hidden className="h-4 w-4" />Partager</Button>
        </div>
      </Card>

      <div className="grid grid-cols-3 gap-3">
        {stats.map(([label, n, hint]) => (
          <Card key={label} className="p-4">
            <p className="text-sm text-ink-muted">{label}</p>
            <p className="tabular mt-1 text-3xl font-semibold">{n}</p>
            <p className="mt-1 text-xs text-ink-subtle">{hint}</p>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader title="Vos filleuls" />
        {d.referrals.length === 0 ? <p className="text-sm text-ink-muted">Personne pour l&apos;instant. Partagez votre code pour commencer.</p> : (
          <ul className="divide-y divide-line text-sm">
            {d.referrals.map((r, i) => (
              <li key={i} className="flex items-center justify-between gap-3 py-2">
                <span>{r.name} <span className="text-ink-muted">· inscrit le {fmtDate(r.created_at)}</span></span>
                <Badge tone={r.status === "rewarded" ? "good" : "neutral"}>{r.status === "rewarded" ? "Mois offert" : "Pas encore abonné"}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {d.gifts.length > 0 && (
        <Card>
          <CardHeader title="Mois offerts et remises" />
          <ul className="divide-y divide-line text-sm">
            {d.gifts.map((g, i) => (
              <li key={i} className="py-2">
                <span className="font-medium">{g.kind === "free_months" ? `${g.months} mois offert${(g.months ?? 1) > 1 ? "s" : ""}` : `Remise de ${g.percent} %`}</span>
                <span className="text-ink-muted">{g.source === "referral" ? " · parrainage" : ""} · {fmtDate(g.created_at)}</span>
                {g.detail && <span className="block text-xs text-ink-subtle">{g.detail}</span>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
