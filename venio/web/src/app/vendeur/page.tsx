"use client";
// Espace vendeur indépendant : clients rattachés par code, commissions réelles (80 € sans engagement, 120 € avec 1 an),
// prospects attribués depuis le back-office.
import { Check, Copy, LogOut, Phone, Share2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Logo, Select, Spinner, Textarea, cx, useToast, type BadgeTone } from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";
import { euros } from "@/lib/format";

type Point = { label: string; signups: number; conversions: number; commission_cents: number };
type Period = { signups: number; conversions: number; commission_cents: number; series: Point[] };
type Client = { tenant_id: string; name: string; vertical: string; city: string | null; attributed_at: string; source: string;
  state: "essai" | "abonne" | "resilie"; trial_ends_at: string | null; plan_kind: string | null; earned_cents: number; expected_cents: number };
type Commission = { id: string; tenant_name: string; installment: number; plan_kind: string; amount_cents: number; earned_on: string; status: string; paid_at: string | null };
type Prospect = { id: string; name: string; trade: string | null; city: string | null; postal_code: string | null; phone: string | null;
  email: string | null; status: string; notes: string | null; next_action_at: string | null };
type Home = {
  seller: { name: string; first_name: string; email: string; code: string; link: string; phone: string | null; sector: string | null };
  totals: { clients: number; trials: number; paying: number; canceled: number; earned_cents: number; upcoming_cents: number; to_pay_cents: number; paid_cents: number };
  periods: Record<"today" | "week" | "month", Period>;
  clients: Client[]; commissions: Commission[]; prospects: Prospect[];
};

const TABS = [["today", "Aujourd'hui"], ["week", "Semaine"], ["month", "Mois"], ["clients", "Clients"], ["prospects", "Prospects"], ["paiements", "Paiements"]] as const;
type Tab = (typeof TABS)[number][0];
const STATE: Record<Client["state"], { label: string; tone: BadgeTone }> = {
  essai: { label: "Essai", tone: "info" }, abonne: { label: "Abonné", tone: "good" }, resilie: { label: "Résilié", tone: "neutral" },
};
const PSTATUS: Record<string, string> = { a_visiter: "À visiter", visite: "Visité", rappeler: "À rappeler", interesse: "Intéressé", signe: "Signé", refus: "Refus" };
const COM: Record<string, { label: string; tone: BadgeTone }> = {
  a_payer: { label: "À payer", tone: "warning" }, versee: { label: "Versée", tone: "good" }, annulee: { label: "Annulée", tone: "neutral" },
};
const date = (d: string | null) => (d ? new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "—");
const plan = (k: string | null) => (k === "engagement_12m" ? "Engagement 1 an · 120 €" : k === "sans_engagement" ? "Sans engagement · 80 €" : "Formule à venir");

export default function SellerSpace() {
  const router = useRouter();
  const toast = useToast();
  const [data, setData] = useState<Home | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("week");
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => api<Home>("/vendeur").then(setData).catch((e) => {
    if (e instanceof ApiError && e.status === 401) router.replace("/connexion?suite=/vendeur");
    else setError(errorMessage(e));
  }), [router]);
  useEffect(() => { load(); }, [load]);

  const logout = async () => { try { await api("/auth/logout", { method: "POST" }); } catch { /* redirection quand même */ } router.push("/connexion"); };
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { toast("Copie impossible", "error"); } };
  const share = async () => {
    if (!data) return;
    const text = `Testez Veanio gratuitement avec mon code ${data.seller.code} : ${data.seller.link}`;
    if (navigator.share) { try { await navigator.share({ title: "Veanio", text, url: data.seller.link }); } catch { /* annulé */ } } else copy(text);
  };
  const updateProspect = async (id: string, body: Partial<Prospect>) => {
    try { await api(`/vendeur/prospects/${id}`, { method: "PATCH", body }); toast("Prospect mis à jour"); await load(); }
    catch (e) { toast(errorMessage(e), "error"); }
  };

  if (error) return <main className="mx-auto max-w-lg px-5 py-16"><Logo className="text-lg" /><div className="mt-8"><Alert>{error}</Alert></div>
    <Link href="/connexion" className="mt-4 inline-block underline">Retour à la connexion</Link></main>;
  if (!data) return <main className="grid min-h-dvh place-items-center"><Spinner /></main>;
  const t = data.totals;
  const period = tab === "today" || tab === "week" || tab === "month" ? data.periods[tab] : null;
  const max = Math.max(1, ...(period?.series ?? []).map((p) => p.commission_cents));

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-5">
      <header className="flex items-center justify-between">
        <Logo className="text-lg" />
        <button type="button" onClick={logout} className="flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink"><LogOut className="h-4 w-4" />Déconnexion</button>
      </header>
      <h1 className="mt-6 font-display text-3xl font-semibold">Bonjour {data.seller.first_name}</h1>
      <p className="text-ink-muted">Votre espace vendeur{data.seller.sector ? ` · ${data.seller.sector}` : ""}</p>

      <Card className="mt-5">
        <p className="text-sm text-ink-muted">Votre code vendeur</p>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <span className="font-display text-3xl font-semibold tracking-wider">{data.seller.code}</span>
          <Button size="sm" variant="secondary" icon={copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} onClick={() => copy(data.seller.code)}>{copied ? "Copié" : "Copier"}</Button>
          <Button size="sm" icon={<Share2 className="h-4 w-4" />} onClick={share}>Partager mon lien</Button>
        </div>
        <p className="mt-2 break-all text-xs text-ink-muted">{data.seller.link}</p>
        <p className="mt-3 text-sm">Le client saisit ce code à la création de son compte (ou ouvre votre lien) : il vous est rattaché automatiquement.</p>
      </Card>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["Commissions gagnées", euros(t.earned_cents)], ["À recevoir", euros(t.to_pay_cents)], ["À venir", euros(t.upcoming_cents)], ["Clients abonnés", `${t.paying} / ${t.clients}`]].map(([k, v]) => (
          <Card key={k} className="p-4"><p className="text-xs text-ink-muted">{k}</p><p className="mt-1 font-display text-2xl font-semibold">{v}</p></Card>
        ))}
      </div>

      <nav className="mt-6 flex gap-1 overflow-x-auto rounded-card bg-sunken p-1" aria-label="Sections">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} aria-pressed={tab === k}
            className={cx("shrink-0 rounded-control px-3 py-2 text-sm font-medium", tab === k ? "bg-surface shadow-sm" : "text-ink-muted")}>{label}</button>
        ))}
      </nav>

      {period && (
        <Card className="mt-4">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div><p className="font-display text-2xl font-semibold">{period.signups}</p><p className="text-xs text-ink-muted">Inscriptions</p></div>
            <div><p className="font-display text-2xl font-semibold">{period.conversions}</p><p className="text-xs text-ink-muted">Abonnements payés</p></div>
            <div><p className="font-display text-2xl font-semibold">{euros(period.commission_cents)}</p><p className="text-xs text-ink-muted">Commissions</p></div>
          </div>
          {period.series.length > 0 && (
            <div className="mt-6 flex h-36 items-end gap-2" role="img" aria-label="Commissions par période">
              {period.series.map((p) => (
                <div key={p.label} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-[10px] text-ink-muted">{p.commission_cents ? euros(p.commission_cents) : ""}</span>
                  <div className="w-full rounded-t bg-signal" style={{ height: `${Math.max(3, (p.commission_cents / max) * 100)}px`, opacity: p.commission_cents ? 1 : 0.2 }} />
                  <span className="text-xs text-ink-muted">{p.label}</span>
                </div>
              ))}
            </div>
          )}
          <p className="mt-4 text-xs text-ink-muted">Commission versée sur les mois réellement payés : 40 € + 40 € sans engagement, 60 € + 60 € avec engagement d&apos;un an.</p>
        </Card>
      )}

      {tab === "clients" && (
        <div className="mt-4 space-y-2">
          {data.clients.length === 0 && <Card><p className="text-ink-muted">Aucun client pour l&apos;instant. Partagez votre code pour démarrer.</p></Card>}
          {data.clients.map((c) => (
            <Card key={c.tenant_id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div><p className="font-medium">{c.name}</p><p className="text-xs text-ink-muted">{c.city ?? "—"} · inscrit le {date(c.attributed_at)}{c.state === "essai" && c.trial_ends_at ? ` · essai jusqu'au ${date(c.trial_ends_at)}` : ""}</p></div>
                <Badge tone={STATE[c.state].tone}>{STATE[c.state].label}</Badge>
              </div>
              <p className="mt-2 text-sm">{plan(c.plan_kind)} — gagné {euros(c.earned_cents)}{c.expected_cents ? ` sur ${euros(c.expected_cents)}` : ""}</p>
            </Card>
          ))}
        </div>
      )}

      {tab === "prospects" && (
        <div className="mt-4 space-y-2">
          {data.prospects.length === 0 && <Card><p className="text-ink-muted">Aucun prospect attribué. Votre responsable peut vous en confier depuis le back-office.</p></Card>}
          {data.prospects.map((p) => (
            <Card key={p.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div><p className="font-medium">{p.name}</p><p className="text-xs text-ink-muted">{[p.trade, p.postal_code, p.city].filter(Boolean).join(" · ")}</p></div>
                {p.phone && <a href={`tel:${p.phone}`} className="flex items-center gap-1 rounded-control bg-sunken px-3 py-1.5 text-sm font-medium"><Phone className="h-4 w-4" />Appeler</a>}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-[180px_1fr]">
                <Select aria-label={`Statut de ${p.name}`} value={p.status in PSTATUS ? p.status : "a_visiter"} onChange={(e) => updateProspect(p.id, { status: e.target.value })}>
                  {Object.entries(PSTATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
                <Textarea aria-label={`Notes sur ${p.name}`} rows={2} defaultValue={p.notes ?? ""} placeholder="Notes (rappel, démo…)"
                  onBlur={(e) => { if (e.target.value !== (p.notes ?? "")) updateProspect(p.id, { notes: e.target.value }); }} />
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === "paiements" && (
        <Card padded={false} className="mt-4 overflow-x-auto">
          {data.commissions.length === 0 ? <p className="p-5 text-ink-muted">Aucune commission pour l&apos;instant : elle apparaît dès le premier mois payé par un client.</p> : (
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead className="border-b border-line text-xs text-ink-muted"><tr><th className="px-4 py-2">Client</th><th className="px-3 py-2">Échéance</th><th className="px-3 py-2">Montant</th><th className="px-3 py-2">État</th></tr></thead>
              <tbody className="divide-y divide-line">
                {data.commissions.map((c) => {
                  const future = new Date(c.earned_on) > new Date();
                  return (
                    <tr key={c.id}>
                      <td className="px-4 py-2.5"><p className="font-medium">{c.tenant_name}</p><p className="text-xs text-ink-muted">Versement {c.installment}/2 · {c.plan_kind === "engagement_12m" ? "engagement 1 an" : "sans engagement"}</p></td>
                      <td className="px-3 py-2.5">{date(c.earned_on)}</td>
                      <td className="px-3 py-2.5 font-medium">{euros(c.amount_cents)}</td>
                      <td className="px-3 py-2.5">{future && c.status === "a_payer" ? <Badge tone="info">À venir</Badge> : <Badge tone={COM[c.status]?.tone ?? "neutral"}>{COM[c.status]?.label ?? c.status}</Badge>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p className="border-t border-line px-4 py-3 text-xs text-ink-muted">Déjà versé : {euros(t.paid_cents)}</p>
        </Card>
      )}
    </main>
  );
}
