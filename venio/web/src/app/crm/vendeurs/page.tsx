"use client";
// Back-office : vendeurs indépendants (création, code, rattachement manuel) et commissions à verser.
import { Link2, UserPlus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { PageTitle, useStaff } from "@/components/crm/CrmShell";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Select, Spinner, useToast, type BadgeTone } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { euros } from "@/lib/format";
import { PageSkeleton } from "@/components/motion";

type Seller = { id: string; code: string; phone: string | null; sector: string | null; active: boolean; created_at: string;
  full_name: string; email: string; last_login_at: string | null; clients: number; link: string;
  to_pay_cents: number; upcoming_cents: number; paid_cents: number; conversions: number };
type DemoInfo = { exists: boolean; ready: boolean; tenant_id: string | null; number_display: string | null; booking_url: string | null;
  bookings: { id: string }[]; sms: { business_name: string; to: string; seller: string; created_at: string }[] };
type Com = { id: string; tenant_name: string; installment: number; plan_kind: string; amount_cents: number; earned_on: string;
  status: string; paid_at: string | null; code: string; seller: string; earned: boolean };

const STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  a_payer: { label: "À payer", tone: "warning" }, versee: { label: "Versée", tone: "good" }, annulee: { label: "Annulée", tone: "neutral" },
};
const d = (s: string) => new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "2-digit" });

export default function SellersPage() {
  const me = useStaff();
  const toast = useToast();
  const [sellers, setSellers] = useState<Seller[] | null>(null);
  const [coms, setComs] = useState<Com[] | null>(null);
  const [filter, setFilter] = useState("a_payer");
  const [error, setError] = useState("");
  const [form, setForm] = useState({ full_name: "", email: "", phone: "", sector: "", code: "" });
  const [attach, setAttach] = useState({ seller: "", account: "" });
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState<DemoInfo | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([api<{ sellers: Seller[] }>("/crm/vendeurs"), api<{ commissions: Com[] }>(`/crm/vendeurs/commissions?status=${filter}`)]);
      setSellers(s.sellers); setComs(c.commissions);
      setDemo(await api<DemoInfo>("/crm/vendeurs/demo"));
    } catch (e) { setError(errorMessage(e)); }
  }, [filter]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast(ok); await load(); return true; } catch (e) { toast(errorMessage(e), "error"); return false; }
  };
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const dueTotal = (coms ?? []).filter((c) => c.status === "a_payer" && c.earned).reduce((a, c) => a + c.amount_cents, 0);

  return (
    <div className="space-y-6">
      <PageTitle title="Vendeurs" sub="Commerciaux indépendants : 80 € par client sans engagement (40 + 40), 120 € avec engagement d'un an (60 + 60), sur les mois payés." />
      {error && <Alert>{error}</Alert>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,21fr)_minmax(0,13fr)]">
        <div className="space-y-6">
          <Card padded={false} className="relative overflow-x-auto">
            {!sellers ? <div className="p-5"><Spinner /></div> : (
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b border-line text-xs text-ink-muted"><tr><th className="px-5 py-2">Vendeur</th><th className="px-3 py-2">Code</th><th className="px-3 py-2">Clients</th><th className="px-3 py-2">À payer</th><th className="px-3 py-2">Versé</th><th className="px-3 py-2" /></tr></thead>
                <tbody className="divide-y divide-line">
                  {sellers.length === 0 && <tr><td colSpan={6} className="px-5 py-4 text-ink-muted">Aucun vendeur. Créez le premier avec le formulaire.</td></tr>}
                  {sellers.map((s) => (
                    <tr key={s.id} className={s.active ? "" : "opacity-60"}>
                      <td className="px-5 py-2.5"><p className="font-medium">{s.full_name}</p><p className="text-xs text-ink-muted">{s.email}{s.sector ? ` · ${s.sector}` : ""}</p></td>
                      <td className="px-3 py-2.5 font-mono">{s.code}</td>
                      <td className="px-3 py-2.5">{s.clients}</td>
                      <td className="px-3 py-2.5 font-medium">{euros(s.to_pay_cents)}{s.upcoming_cents > 0 && <span className="block text-xs font-normal text-ink-muted">+ {euros(s.upcoming_cents)} à venir</span>}</td>
                      <td className="px-3 py-2.5">{euros(s.paid_cents)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">{me.can.edit && (<>
                        <Button size="sm" variant="ghost" onClick={() => act(() => api(`/crm/vendeurs/${s.id}`, { method: "PATCH", body: { active: !s.active } }), s.active ? "Vendeur désactivé" : "Vendeur réactivé")}>
                          {s.active ? "Désactiver" : "Réactiver"}
                        </Button>
                        {!s.active && (
                          <Button size="sm" variant="danger" onClick={() => {
                            if (!window.confirm(`Supprimer définitivement ${s.full_name} (${s.code}) ?\n\nSes ${s.clients} client(s) seront détachés (plus de commission sur leurs prochains paiements), son code ne fonctionnera plus et son accès sera supprimé. L'historique des commissions versées est conservé.`)) return;
                            act(() => api(`/crm/vendeurs/${s.id}`, { method: "DELETE" }), "Vendeur supprimé");
                          }}>Supprimer</Button>
                        )}
                      </>)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card padded={false} className="relative overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
              <p className="font-medium">Commissions{filter === "a_payer" && coms ? ` · ${euros(dueTotal)} à verser aujourd'hui` : ""}</p>
              <Select aria-label="Filtrer les commissions" value={filter} onChange={(e) => setFilter(e.target.value)} className="w-auto py-1">
                <option value="a_payer">À payer</option><option value="versee">Versées</option><option value="annulee">Annulées</option><option value="all">Toutes</option>
              </Select>
            </div>
            {!coms ? <div className="p-5"><Spinner /></div> : (
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b border-line text-xs text-ink-muted"><tr><th className="px-5 py-2">Vendeur</th><th className="px-3 py-2">Client</th><th className="px-3 py-2">Échéance</th><th className="px-3 py-2">Montant</th><th className="px-3 py-2">État</th><th className="px-3 py-2" /></tr></thead>
                <tbody className="divide-y divide-line">
                  {coms.length === 0 && <tr><td colSpan={6} className="px-5 py-4 text-ink-muted">Rien ici.</td></tr>}
                  {coms.map((c) => (
                    <tr key={c.id}>
                      <td className="px-5 py-2.5">{c.seller}<span className="block text-xs text-ink-muted">{c.code}</span></td>
                      <td className="px-3 py-2.5">{c.tenant_name}<span className="block text-xs text-ink-muted">Versement {c.installment}/2 · {c.plan_kind === "engagement_12m" ? "1 an" : "sans engagement"}</span></td>
                      <td className="px-3 py-2.5">{d(c.earned_on)}</td>
                      <td className="px-3 py-2.5 font-medium">{euros(c.amount_cents)}</td>
                      <td className="px-3 py-2.5">{!c.earned && c.status === "a_payer" ? <Badge tone="info">À venir</Badge> : <Badge tone={STATUS[c.status]?.tone ?? "neutral"}>{STATUS[c.status]?.label ?? c.status}</Badge>}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">{me.can.edit && c.status === "a_payer" && c.earned && (
                        <Button size="sm" onClick={() => act(() => api(`/crm/vendeurs/commissions/${c.id}/versee`, { method: "POST" }), "Commission marquée versée")}>Marquer versée</Button>
                      )}{me.can.edit && c.status === "a_payer" && (
                        <Button size="sm" variant="ghost" onClick={() => {
                          if (window.confirm(`Annuler la commission de ${euros(c.amount_cents)} (${c.tenant_name}) ? Elle ne sera pas versée.`))
                            act(() => api(`/crm/vendeurs/commissions/${c.id}/annulee`, { method: "POST" }), "Commission annulée");
                        }}>Annuler</Button>
                      )}{me.can.edit && c.status === "versee" && (
                        <Button size="sm" variant="ghost" onClick={() => act(() => api(`/crm/vendeurs/commissions/${c.id}/a_payer`, { method: "POST" }), "Remise à payer")}>Annuler le versement</Button>
                      )}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Salon de démo vendeurs" description="Un vrai numéro Veanio au nom de « Salon Démo Veanio » : le pro l'appelle, personne ne décroche, il reçoit le SMS et réserve." />
            {!demo ? <PageSkeleton rows={3} /> : !demo.exists ? (
              me.can.edit ? <Button loading={busy} onClick={async () => { setBusy(true); await act(() => api("/crm/vendeurs/demo", { method: "POST" }), "Salon de démo créé"); setBusy(false); }}>Créer le salon de démo</Button>
                : <p className="text-sm text-ink-muted">Pas encore créé.</p>
            ) : (
              <div className="space-y-3 text-sm">
                {demo.ready ? <p>Numéro : <b className="font-mono">{demo.number_display}</b></p>
                  : <Alert>Aucun numéro : ajoutez-en un au stock (Numéros Veanio) puis attribuez-le depuis la fiche du compte.</Alert>}
                {demo.tenant_id && <a className="underline" href={`/crm/compte?id=${demo.tenant_id}`}>Fiche du compte (numéro, réglages)</a>}
                <p className="text-ink-muted">{demo.bookings.length} réservation(s) de prospects ces dernières 24 h · {demo.sms.length} SMS de démo récents. Données effacées après 24 h.</p>
                {demo.sms.slice(0, 5).map((m) => (
                  <p key={m.created_at + m.to} className="text-ink-muted">{d(m.created_at)} · {m.seller} → {m.business_name} ({m.to})</p>
                ))}
              </div>
            )}
          </Card>
        {me.can.edit && (<>
            <Card>
              <CardHeader title="Nouveau vendeur" description="Il reçoit un email pour choisir son mot de passe, puis se connecte sur son espace vendeur." />
              <form className="space-y-3" onSubmit={async (e) => {
                e.preventDefault(); setBusy(true);
                const body = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim() || null]));
                if (await act(() => api("/crm/vendeurs", { method: "POST", body }), "Vendeur créé, invitation envoyée")) setForm({ full_name: "", email: "", phone: "", sector: "", code: "" });
                setBusy(false);
              }}>
                <Field label="Nom complet"><Input required minLength={2} value={form.full_name} onChange={set("full_name")} /></Field>
                <Field label="Email"><Input required type="email" value={form.email} onChange={set("email")} /></Field>
                <Field label="Téléphone"><Input type="tel" value={form.phone} onChange={set("phone")} /></Field>
                <Field label="Secteur"><Input value={form.sector} onChange={set("sector")} placeholder="Ex. Rennes" /></Field>
                <Field label="Code (facultatif)" hint="Créé automatiquement sinon (prénom + 2 chiffres)."><Input value={form.code} onChange={set("code")} maxLength={16} /></Field>
                <Button type="submit" loading={busy} icon={<UserPlus className="h-4 w-4" />}>Créer le vendeur</Button>
              </form>
            </Card>
            <Card>
              <CardHeader title="Rattacher un client" description="Si le client a oublié le code à l'inscription." />
              <form className="space-y-3" onSubmit={async (e) => {
                e.preventDefault();
                if (await act(() => api(`/crm/vendeurs/${attach.seller}/clients`, { method: "POST", body: { account: attach.account.trim() } }), "Client rattaché")) setAttach({ ...attach, account: "" });
              }}>
                <Field label="Vendeur"><Select required value={attach.seller} onChange={(e) => setAttach({ ...attach, seller: e.target.value })}>
                  <option value="">Choisir…</option>
                  {(sellers ?? []).filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.code})</option>)}
                </Select></Field>
                <Field label="Adresse de la page ou email du client"><Input required value={attach.account} onChange={(e) => setAttach({ ...attach, account: e.target.value })} /></Field>
                <Button type="submit" variant="secondary" icon={<Link2 className="h-4 w-4" />}>Rattacher</Button>
              </form>
            </Card>
        </>)}
        </div>
      </div>
    </div>
  );
}
