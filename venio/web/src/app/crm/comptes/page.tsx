"use client";
import { Download, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PageTitle, useStaff } from "@/components/crm/CrmShell";
import { DeleteAccount } from "@/components/crm/DeleteAccount";
import { Alert, Badge, Card, Input, Select, Tabs, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { type Account, type Benchmarks, HEALTH, LIFECYCLE, STAGES, STAGE_TONE, VERTICALS, accountPath, eur, months, num, sinceLabel } from "@/lib/crm";
import { DEMO } from "@/lib/routes";
import { PageSkeleton } from "@/components/motion";

type Filter = "all" | "paying" | "trial" | "risk" | "lost" | "internal";
const FILTERS: Record<Filter, (a: Account) => boolean> = {
  all: (a) => !a.internal,
  paying: (a) => !a.internal && a.paying,
  trial: (a) => !a.internal && a.lifecycle === "trial",
  risk: (a) => !a.internal && (a.stage === "a_risque" || a.health.level === "risk" || a.lifecycle === "canceling" || a.lifecycle === "past_due"),
  lost: (a) => !a.internal && (a.lifecycle === "canceled" || a.lifecycle === "trial_expired"),
  internal: (a) => !!a.internal,   // salon de démonstration et espaces de l'équipe : jamais comptés comme clients
};
type Sort = "recent" | "mrr" | "health" | "tenure" | "activity" | "sms" | "name";

export default function AccountsPage() {
  const staff = useStaff(), toast = useToast();
  const [removing, setRemoving] = useState<string | null>(null);
  const [rows, setRows] = useState<Account[] | null>(null);
  const [bench, setBench] = useState<Benchmarks | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("recent");

  useEffect(() => {
    const f = new URLSearchParams(window.location.search).get("filtre");
    if (f === "risque") setFilter("risk");
    api<{ accounts: Account[]; benchmarks: Benchmarks }>("/crm/accounts")
      .then((r) => { setRows(r.accounts); setBench(r.benchmarks); }).catch((e) => setError(errorMessage(e)));
  }, []);

  const list = useMemo(() => {
    if (!rows) return [];
    const needle = q.trim().toLowerCase();
    const out = rows.filter(FILTERS[filter]).filter((a) => !needle || [a.name, a.slug, a.city, a.owner_name, a.owner_email, a.owner_phone, ...a.crm_tags]
      .some((v) => v?.toLowerCase().includes(needle)));
    const by: Record<Sort, (a: Account, b: Account) => number> = {
      recent: (a, b) => b.created_at.localeCompare(a.created_at),
      mrr: (a, b) => b.mrr_cents - a.mrr_cents,
      health: (a, b) => (a.health.score ?? 999) - (b.health.score ?? 999),
      tenure: (a, b) => (b.tenure_months ?? -1) - (a.tenure_months ?? -1),
      activity: (a, b) => (b.last_login_at ?? "").localeCompare(a.last_login_at ?? ""),
      sms: (a, b) => b.sms_credits_month - a.sms_credits_month,
      name: (a, b) => a.name.localeCompare(b.name, "fr"),
    };
    return [...out].sort(by[sort]);
  }, [rows, q, filter, sort]);

  if (error) return <Alert>{error}</Alert>;
  if (!rows) return <PageSkeleton />;
  const count = (f: Filter) => rows.filter(FILTERS[f]).length;

  return (
    <div className="space-y-5">
      <PageTitle title="Comptes clients" sub={bench && <>Moyenne Veanio (abonnés) : {months(bench.avg_tenure_months)} de fidélité · {num(bench.avg_bookings_30d)} RDV / 30 j · {num(bench.avg_sms_month)} SMS et {num(bench.avg_emails_month)} emails / mois</>}
        action={!DEMO && <a href="/api/crm/accounts.csv" className="inline-flex items-center gap-1.5 rounded-control border border-line-strong bg-surface px-3 py-1.5 text-sm font-medium hover:bg-sunken"><Download aria-hidden className="h-4 w-4" />Exporter (CSV)</a>} />

      <div className="grid gap-3 sm:grid-cols-[1fr_233px]">
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
          <Input aria-label="Rechercher un compte" placeholder="Entreprise, ville, contact, email, étiquette…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-[37px]" />
        </div>
        <Select aria-label="Trier" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="recent">Plus récents</option><option value="mrr">MRR décroissant</option><option value="health">Santé (à risque d&apos;abord)</option>
          <option value="tenure">Ancienneté</option><option value="activity">Dernière connexion</option><option value="sms">Consommation SMS</option><option value="name">Nom</option>
        </Select>
      </div>
      <Tabs label="Filtrer les comptes" value={filter} onChange={setFilter} items={[
        { value: "all", label: "Tous", count: count("all") }, { value: "paying", label: "Abonnés", count: count("paying") },
        { value: "trial", label: "Essais", count: count("trial") }, { value: "risk", label: "À risque", count: count("risk") },
        { value: "lost", label: "Perdus", count: count("lost") },
        ...(count("internal") ? [{ value: "internal" as const, label: "Équipe et démo", count: count("internal") }] : []),
      ]} />

      {removing && <DeleteAccount id={removing} onClose={() => setRemoving(null)} onDeleted={(n) => { toast(`${n} a été supprimé`); setRows(rows.filter((r) => r.id !== removing)); setRemoving(null); }} />}
      {list.length === 0 ? <Card><p className="text-sm text-ink-muted">{count("all") === 0 && filter !== "internal" && !q.trim() ? <>Aucun client inscrit pour l&apos;instant. Chaque inscription apparaît ici toute seule, et dans <Link className="underline underline-offset-2" href="/crm/contacts">Contacts du site</Link>.</> : "Aucun compte ne correspond."}</p></Card> : (
        <Card padded={false} className="relative overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-sm">
            <thead className="border-b border-line text-xs text-ink-muted">
              <tr>
                <th className="px-4 py-2 font-medium">Entreprise</th><th className="px-3 py-2 font-medium">État</th>
                <th className="px-3 py-2 text-right font-medium">MRR</th><th className="px-3 py-2 text-right font-medium">Ancienneté</th>
                <th className="px-3 py-2 text-right font-medium">RDV 30 j</th><th className="px-3 py-2 text-right font-medium">SMS / emails du mois</th>
                <th className="px-3 py-2 font-medium">Santé</th><th className="px-3 py-2 font-medium">Connexion</th>{staff.can.manage_access && <th className="px-3 py-2"><span className="sr-only">Supprimer</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.map((a) => (
                <tr key={a.id} className="hover:bg-sunken/60">
                  <td className="px-4 py-2.5">
                    <Link href={accountPath(a.id)} className="font-medium text-ink hover:underline">{a.name}</Link>
                    <p className="text-xs text-ink-muted">{VERTICALS[a.vertical] ?? a.vertical}{a.city && ` · ${a.city}`}{a.owner_name && ` · ${a.owner_name}`}</p>
                    {(a.owner_phone || a.owner_email) && <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs">{a.owner_phone && <a className="font-medium text-ink underline underline-offset-2" href={`tel:${a.owner_phone.replace(/[^\d+]/g, "")}`}>{a.owner_phone}</a>}{a.owner_email && <a className="text-ink-muted underline underline-offset-2" href={`mailto:${a.owner_email}`}>{a.owner_email}</a>}</p>}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap gap-1">
                      <Badge tone={LIFECYCLE[a.lifecycle].tone}>{LIFECYCLE[a.lifecycle].label}</Badge>
                      {a.stage !== "actif" && a.stage !== "onboarding" && a.stage !== "perdu" && <Badge tone={STAGE_TONE[a.stage]}>{STAGES[a.stage]}</Badge>}
                      {a.status === "suspended" && <Badge tone="bad">Suspendu</Badge>}
                    </div>
                  </td>
                  <td className="tabular px-3 py-2.5 text-right">{a.mrr_cents ? eur(a.mrr_cents) : "—"}</td>
                  <td className="tabular px-3 py-2.5 text-right">{a.tenure_months != null ? months(a.tenure_months) : <span className="text-ink-subtle">{a.account_age_days} j (essai)</span>}</td>
                  <td className="tabular px-3 py-2.5 text-right">{a.bookings_30d}</td>
                  <td className="tabular px-3 py-2.5 text-right">{a.sms_month} / {a.emails_month}</td>
                  <td className="px-3 py-2.5">{a.health.score != null ? <Badge tone={HEALTH[a.health.level].tone} dot>{a.health.score}</Badge> : <span className="text-ink-subtle">—</span>}</td>
                  <td className="px-3 py-2.5 text-ink-muted">{sinceLabel(a.last_login_at)}</td>
                  {staff.can.manage_access && <td className="px-3 py-2.5 text-right"><button type="button" aria-label={`Supprimer ${a.name}`} title="Supprimer ce client" className="rounded-control p-2 text-ink-subtle hover:bg-danger-soft hover:text-danger" onClick={() => setRemoving(a.id)}><Trash2 aria-hidden className="h-4 w-4" /></button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
