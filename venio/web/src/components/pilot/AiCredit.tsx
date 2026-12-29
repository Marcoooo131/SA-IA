"use client";
// Crédit d'IA restant : la carte détaillée (page « Coût de l'IA ») et son résumé sur le tableau de bord.
import { ChevronRight, ExternalLink, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { PriceInput } from "@/components/SettingsFields";
import { Alert, Badge, type BadgeTone, Button, Card, Field, buttonClass, cx } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { type AiCosts, type Credit, type CreditLevel, balance, dayAndHour, plural, usd } from "@/lib/ia";
import { useLoad } from "./common";

const LEVEL: Record<CreditLevel, { label: string; tone: BadgeTone; bar: string }> = {
  inconnu: { label: "Solde à noter", tone: "neutral", bar: "bg-line-strong" }, ok: { label: "Tout va bien", tone: "good", bar: "bg-[#3a6fb5]" },
  bas: { label: "Bientôt épuisé", tone: "warning", bar: "bg-warning" }, vide: { label: "Épuisé", tone: "bad", bar: "bg-danger" },
};

/** Pourquoi le fournisseur refuse, et quoi faire. */
function why(c: Credit): React.ReactNode {
  const { kind } = c.refusal!;
  if (kind === "credit") return <>Crédit épuisé ou limite de dépense atteinte. Rechargez, puis notez ici le nouveau solde.{!!c.left_usd && ` Veanio comptait encore ${balance(c.left_usd)} : la clé a peut-être servi ailleurs, ou une limite est réglée sur votre compte.`}</>;
  if (kind === "espace") return <>La clé n&apos;est liée à aucun espace de travail. Copiez l&apos;identifiant de <a href="https://platform.claude.com/settings/workspaces" target="_blank" rel="noopener noreferrer">votre espace</a> (il commence par wrkspc_) et ajoutez-le sur Render, sous le nom VENIO_AI_WORKSPACE_ID.</>;
  if (kind === "cle") return "La clé n'est pas acceptée : effacée, expirée ou sans les droits nécessaires. Créez-en une autre et remplacez-la sur Render.";
  if (kind === "modele") return "Le modèle demandé n'est pas accessible avec cette clé.";
  return "La demande envoyée par Veanio n'est pas acceptée. C'est à corriger dans Veanio, pas sur votre compte.";
}

function Gauge({ c, thick }: { c: Credit; thick?: boolean }) {
  const left = c.left_usd ?? 0, full = c.amount_usd || 1;
  return <div role="meter" aria-label={`Crédit ${c.label} restant`} aria-valuemin={0} aria-valuemax={full} aria-valuenow={left} aria-valuetext={`${balance(left)} sur ${balance(full)}`} className={cx("overflow-hidden rounded-full bg-sunken", thick ? "h-4" : "h-2")}>
    <div className={cx("grow-x h-full rounded-full", LEVEL[c.level].bar)} style={{ width: `${left > 0 ? Math.max(2, Math.min(100, (left / full) * 100)) : 0}%` }} /></div>;
}

const longer = (d: number) => (d > 365 ? "plus d'un an" : d < 1 ? "moins d'un jour" : `environ ${plural(d, "jour")}`);

export function CreditCard({ c, admin, onChange }: { c: Credit; admin: boolean; onChange: () => void }) {
  const [edit, setEdit] = useState(false);
  const out = c.url && <a href={c.url} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "md", "w-full sm:w-auto")}>Voir mon solde {c.label}<ExternalLink aria-hidden className="h-4 w-4" /></a>;
  const enter = admin && <Button className="w-full sm:w-auto" onClick={() => setEdit(true)}>{c.amount_usd === null ? "Noter mon solde" : "Mettre à jour le solde"}</Button>;
  return (
    <Card>
      <div className="flex items-start justify-between gap-3"><h2 className="font-semibold">Crédit {c.label}</h2><Badge tone={c.refusal ? "bad" : LEVEL[c.level].tone} dot>{c.refusal ? "Refusé" : LEVEL[c.level].label}</Badge></div>
      {c.refusal && <Alert className="mt-3" title={`${c.label} a refusé une question`}><p>Le {dayAndHour(c.refusal.at)}. {why(c)}</p><p className="mt-2">En attendant, Veanio répond sans IA.{c.refusal.kind !== "credit" && ` Ce message disparaît dès que ${c.label} répond à une question.`}</p></Alert>}
      {c.amount_usd === null ? (
        <p className="mt-2 max-w-prose text-sm text-ink-muted">Veanio ne peut pas lire ce solde tout seul. Regardez-le une fois sur votre compte {c.label} et notez-le ici : chaque dépense en sera ensuite retirée.</p>
      ) : c.refusal?.kind !== "credit" && (
        <>
          <p className="mt-3 flex flex-wrap items-baseline gap-x-2"><strong className="tabular text-4xl font-semibold tracking-tight">{balance(c.left_usd!)}</strong><span className="text-sm text-ink-muted">restants (estimation) sur {balance(c.amount_usd)}</span></p>
          <div className="mt-3"><Gauge c={c} thick /></div>
          <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:flex sm:flex-wrap">
            <div className="flex gap-1.5"><dt className="text-ink-muted">Solde noté le</dt><dd>{dayAndHour(c.at!)}</dd></div>
            <div className="flex gap-1.5"><dt className="text-ink-muted">Dépensé depuis</dt><dd className="tabular">{usd(c.used_usd!)}</dd></div>
            {c.days_left !== null && <div className="flex gap-1.5"><dt className="text-ink-muted">À ce rythme</dt><dd>{longer(c.days_left)}</dd></div>}
          </dl>
        </>
      )}
      {(enter || out) && <div className="mt-4 flex flex-col gap-2 sm:flex-row">{c.amount_usd === null ? <>{out}{enter}</> : <>{enter}{out}</>}</div>}
      {edit && <BalanceSheet c={c} onClose={() => setEdit(false)} onDone={() => { setEdit(false); onChange(); }} />}
    </Card>
  );
}

function BalanceSheet({ c, onClose, onDone }: { c: Credit; onClose: () => void; onDone: () => void }) {
  const [cents, setCents] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (usd: number | null) => {
    setBusy(true);
    try { await api("/crm/ia/solde", { method: "PUT", body: { provider: c.provider, usd } }); onDone(); } catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  return (
    <Sheet title={`Solde ${c.label}`} onClose={onClose} footer={<div className="space-y-2">{error && <Alert>{error}</Alert>}<Button form="solde" type="submit" size="lg" className="w-full" loading={busy}>Enregistrer</Button></div>}>
      <form id="solde" className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (cents === null) setError("Notez le solde affiché sur votre compte."); else save(cents / 100); }}>
        <Field label="Solde affiché maintenant ($)" hint={`Le montant en dollars écrit sur votre compte ${c.label}, pas ce que vous avez payé au départ.`}><PriceInput cents={cents} placeholder="5,00" onChange={(x) => { setCents(x); setError(""); }} /></Field>
        {c.url && <a href={c.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium underline underline-offset-2">Voir mon solde {c.label}<ExternalLink aria-hidden className="h-4 w-4" /></a>}
        {c.amount_usd !== null && <Button variant="ghost" className="w-full" disabled={busy} onClick={() => save(null)}>Ne plus suivre ce solde</Button>}
      </form>
    </Sheet>
  );
}

/** Résumé sur le tableau de bord. Rien ne s'affiche tant qu'aucune IA n'est branchée. */
export function AiCard() {
  const { data: d } = useLoad<AiCosts>("/crm/ia");
  if (!d?.ready || (!d.configured && !d.cost_month_usd)) return null;
  const rank: CreditLevel[] = ["vide", "bas", "ok", "inconnu"];
  const c = [...d.credits].sort((a, b) => Number(!!b.refusal) - Number(!!a.refusal) || rank.indexOf(a.level) - rank.indexOf(b.level))[0];
  const empty = c?.refusal?.kind === "credit", warn = !c ? null : c.refusal && !empty ? `${c.label} refuse les questions : voir pourquoi.` : c.level === "vide" ? "Crédit épuisé ou limite atteinte : Veanio répond sans IA." : c.level === "bas" ? "Crédit bientôt épuisé : pensez à recharger." : null;
  return (
    <Link href="/crm/ia" className="group block rounded-card bg-surface p-5 shadow-card hover:shadow-float">
      <span className="flex items-center justify-between gap-3"><span className="font-semibold">Coût de l&apos;IA</span><ChevronRight aria-hidden className="h-5 w-5 text-ink-subtle transition-transform group-hover:translate-x-0.5" /></span>
      <span className="mt-3 grid grid-cols-2 gap-3">
        <span><span className="block text-sm text-ink-muted">Ce mois-ci</span><span className="tabular block text-2xl font-semibold tracking-tight">{usd(d.cost_month_usd)}</span></span>
        {c && <span><span className="block text-sm text-ink-muted">Crédit {c.label} restant</span><span className="tabular block text-2xl font-semibold tracking-tight">{empty || c.left_usd === null ? <span className="text-base font-medium">{empty ? "Refusé" : "À noter"}</span> : balance(c.left_usd)}</span></span>}
      </span>
      {c?.amount_usd != null && !empty && <span className="mt-3 block"><Gauge c={c} /></span>}
      {warn && <span className={cx("mt-2 flex items-center gap-1.5 text-sm font-medium", c.refusal || c.level === "vide" ? "text-danger" : "text-warning")}><TriangleAlert aria-hidden className="h-4 w-4 shrink-0" />{warn}</span>}
    </Link>
  );
}
