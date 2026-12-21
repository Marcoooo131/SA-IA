"use client";
import { ArrowLeft, ExternalLink, Gift, LogOut, Mail, ShieldOff, ShieldCheck, Trash2, UserX } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BarChart, Meter } from "@/components/crm/BarChart";
import { useStaff } from "@/components/crm/CrmShell";
import { Alert, Badge, Button, Card, CardHeader, ConfirmDialog, Field, Input, Modal, Select, Spinner, Tabs, Textarea, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import {
  AUDIT_ACTIONS, type AccountDetail, HEALTH, LIFECYCLE, MEMBER_ROLES, NOTE_KINDS, STAGES, STAGE_TONE, type Stage, VERTICALS,
  eur, eurExact, monthLabel, months, num, shortDate, sinceLabel,
} from "@/lib/crm";
import { NOTIF_STATUS, TEMPLATE_LABELS } from "@/lib/format";
import { publicPagePath, withBase } from "@/lib/routes";

type Tab = "overview" | "usage" | "access" | "phone" | "reviews" | "follow" | "billing";

export default function AccountPage() {
  const staff = useStaff();
  const toast = useToast();
  const [id, setId] = useState<string | null>(null);
  const [d, setD] = useState<AccountDetail | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("overview");

  const load = useCallback(async (tid: string) => {
    try { setD(await api<AccountDetail>(`/crm/accounts/${tid}`)); } catch (e) { setError(errorMessage(e)); }
  }, []);
  useEffect(() => {
    const tid = new URLSearchParams(window.location.search).get("id");
    setId(tid);
    if (tid) load(tid); else setError("Compte non précisé.");
  }, [load]);

  /** Action d'écriture : message, rechargement de la fiche. */
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast(ok); if (id) await load(id); return true; } catch (e) { toast(errorMessage(e), "error"); return false; }
  };

  if (error) return <div className="space-y-4"><BackLink /><Alert>{error}</Alert></div>;
  if (!d || !id) return <Spinner label="Chargement de la fiche…" />;
  const a = d.account;

  return (
    <div className="space-y-6">
      <BackLink />
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{a.name}</h1>
            <Badge tone={LIFECYCLE[a.lifecycle].tone}>{LIFECYCLE[a.lifecycle].label}</Badge>
            <Badge tone={STAGE_TONE[a.stage]}>{STAGES[a.stage]}</Badge>
            {d.tenant.status === "suspended" && <Badge tone="bad">Espace suspendu</Badge>}
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            {VERTICALS[a.vertical] ?? a.vertical}{d.tenant.city && ` · ${d.tenant.city}`} · client créé le {shortDate(a.created_at)}
            {" · "}<a className="inline-flex items-center gap-1 underline underline-offset-2" href={withBase(publicPagePath(a.slug))} target="_blank" rel="noreferrer">page de réservation<ExternalLink aria-hidden className="h-3 w-3" /></a>
          </p>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {a.owner_email && <a className="inline-flex items-center gap-1.5 text-ink hover:underline" href={`mailto:${a.owner_email}`}><Mail aria-hidden className="h-3.5 w-3.5 text-ink-muted" />{a.owner_name} · {a.owner_email}</a>}
            {d.account.crm_tags.map((t) => <Badge key={t}>{t}</Badge>)}
          </p>
        </div>
        <HealthCard d={d} />
      </header>

      <Tabs label="Sections de la fiche" value={tab} onChange={setTab} items={[
        { value: "overview", label: "Vue d'ensemble" }, { value: "usage", label: "Utilisation & consommation" },
        { value: "access", label: "Accès", count: d.members.length }, { value: "phone", label: "Numéro Veanio" }, { value: "reviews", label: "Avis" }, { value: "follow", label: "Suivi & notes", count: d.notes.length },
        { value: "billing", label: "Abonnement & CA" },
      ]} />

      {tab === "overview" && <Overview d={d} canEdit={staff.can.edit} act={act} id={id} />}
      {tab === "usage" && <Usage d={d} />}
      {tab === "access" && <Access d={d} act={act} id={id} />}
      {tab === "phone" && id && <AccountNumber id={id} canAssign={staff.can.manage_access} />}
      {tab === "reviews" && id && <AccountReviews id={id} />}
      {tab === "follow" && <Follow d={d} act={act} id={id} />}
      {tab === "billing" && <Billing d={d} act={act} id={id} />}
    </div>
  );
}

type Act = (fn: () => Promise<unknown>, ok: string) => Promise<boolean>;

function BackLink() {
  return <Link href="/crm/comptes" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft aria-hidden className="h-4 w-4" />Comptes clients</Link>;
}

function HealthCard({ d }: { d: AccountDetail }) {
  const h = d.account.health;
  if (h.score == null) return null;
  return (
    <Card className="w-full max-w-xs py-3">
      <div className="flex items-center justify-between">
        <span className="text-sm text-ink-muted">Santé du compte</span>
        <Badge tone={HEALTH[h.level].tone} dot>{HEALTH[h.level].label}</Badge>
      </div>
      <p className="tabular mt-1 text-2xl font-semibold">{h.score}<span className="text-sm font-normal text-ink-subtle">/100</span></p>
      {h.reasons.length > 0 && <ul className="mt-1 list-inside list-disc text-xs text-ink-muted">{h.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
    </Card>
  );
}

// ----------------------------------------------------------------------------- Vue d'ensemble

function Compare({ label, value, avg, fmt, ratio }: { label: string; value: number | null; avg: number | null; fmt: (n: number | null) => string; ratio: number | null }) {
  const diff = ratio != null ? Math.round((ratio - 1) * 100) : null;
  return (
    <Card>
      <p className="text-sm text-ink-muted">{label}</p>
      <p className="tabular mt-1 text-2xl font-semibold">{fmt(value)}</p>
      <p className="mt-1 text-xs text-ink-subtle">Moyenne Veanio : {fmt(avg)}</p>
      {diff != null && (
        <p className={`mt-1 text-xs font-medium ${diff >= 0 ? "text-success" : "text-danger"}`}>
          {diff >= 0 ? "+" : ""}{diff} % par rapport à la moyenne
        </p>
      )}
      {avg != null && value != null && <div className="mt-2"><Meter value={value} max={Math.max(value, avg * 2)} tone={diff != null && diff < 0 ? "danger" : "signal"} /></div>}
    </Card>
  );
}

function Overview({ d, canEdit, act, id }: { d: AccountDetail; canEdit: boolean; act: Act; id: string }) {
  const c = d.comparison;
  const a = d.account;
  return (
    <div className="space-y-6">
      <section aria-label="Comparaison avec la moyenne Veanio">
        <h2 className="mb-3 font-semibold">Ce client par rapport à la moyenne Veanio</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Compare label="Fidélité (abonné depuis)" {...c.tenure_months} fmt={months} />
          <Compare label="Rendez-vous (30 j)" {...c.bookings_30d} fmt={num} />
          <Compare label="SMS envoyés ce mois" {...c.sms_month} fmt={num} />
          <Compare label="Emails envoyés ce mois" {...c.emails_month} fmt={num} />
          <Compare label="CA encaissé (total)" {...c.revenue_cents} fmt={eur} />
        </div>
        <p className="mt-2 text-xs text-ink-subtle">Moyennes calculées sur les {d.benchmarks.paying_accounts} client(s) abonné(s) ; la fidélité, sur tous les clients ayant été abonnés.</p>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Abonnement" />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <Dt label="Offre">{d.subscription?.plan_name ?? "—"} {d.subscription && `(${d.subscription.billing_interval === "year" ? "annuel" : "mensuel"})`}</Dt>
            <Dt label="Prix mensuel">{eur(a.price_cents)}</Dt>
            <Dt label="Client payant depuis">{shortDate(a.started_at)}</Dt>
            <Dt label="Fin d'essai">{shortDate(d.subscription?.trial_ends_at)}</Dt>
            <Dt label="Prochaine échéance">{shortDate(d.subscription?.current_period_end)}</Dt>
            <Dt label="CA encaissé">{eur(a.revenue_cents)}</Dt>
            {a.canceled_at && <Dt label="Résilié le">{shortDate(a.canceled_at)}</Dt>}
            {(a.canceled_at || a.cancel_at_period_end) && <Dt label="Motif">{a.cancel_reason_label ?? "Non renseigné"}</Dt>}
          </dl>
        </Card>
        <CrmForm d={d} canEdit={canEdit} act={act} id={id} />
      </div>
    </div>
  );
}

function Dt({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt className="text-xs text-ink-muted">{label}</dt><dd className="font-medium">{children}</dd></div>;
}

function CrmForm({ d, canEdit, act, id }: { d: AccountDetail; canEdit: boolean; act: Act; id: string }) {
  const a = d.account;
  const [f, setF] = useState({
    stage: a.crm_stage as Stage, owner: a.crm_owner_id ?? "", tags: a.crm_tags.join(", "),
    next_action: a.next_action ?? "", next_action_at: a.next_action_at ?? "",
  });
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await act(() => api(`/crm/accounts/${id}/crm`, { method: "PATCH", body: {
      stage: f.stage, owner_user_id: f.owner || null, clear_owner: !f.owner, tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean),
      next_action: f.next_action || null, next_action_at: f.next_action_at || null, clear_next_action: !f.next_action && !f.next_action_at,
    } }), "Fiche enregistrée");
    setBusy(false);
  };
  return (
    <Card>
      <CardHeader title="Suivi commercial" description={a.crm_stage === "auto" ? `Étape automatique : ${STAGES[a.stage]}` : undefined} />
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <fieldset disabled={!canEdit} className="contents">
          <Field label="Étape"><Select value={f.stage} onChange={(e) => setF({ ...f, stage: e.target.value as Stage })}>
            {Object.entries(STAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select></Field>
          <Field label="Chargé de compte"><Select value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })}>
            <option value="">Personne</option>{d.staff.map((s) => <option key={s.user_id} value={s.user_id}>{s.full_name}</option>)}
          </Select></Field>
          <Field label="Étiquettes" hint="Séparées par des virgules" className="sm:col-span-2"><Input value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} placeholder="salon, parrainage, multi-sites" /></Field>
          <Field label="Prochaine action"><Input value={f.next_action} maxLength={200} onChange={(e) => setF({ ...f, next_action: e.target.value })} placeholder="Appel de suivi" /></Field>
          <Field label="Pour le"><Input type="date" value={f.next_action_at} onChange={(e) => setF({ ...f, next_action_at: e.target.value })} /></Field>
          {canEdit && <div className="sm:col-span-2"><Button type="submit" loading={busy}>Enregistrer</Button></div>}
        </fieldset>
      </form>
    </Card>
  );
}

// ----------------------------------------------------------------------------- Utilisation & consommation

function Usage({ d }: { d: AccountDetail }) {
  const s = d.sms, u = d.usage;
  const byTemplate = new Map<string, { channel: string; key: string; counts: Record<string, number> }>();
  for (const n of d.notifications) {
    const k = `${n.channel}:${n.template_key}`;
    const row = byTemplate.get(k) ?? { channel: n.channel, key: n.template_key, counts: {} };
    row.counts[n.status] = (row.counts[n.status] ?? 0) + n.n;
    byTemplate.set(k, row);
  }
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title="Crédits SMS du mois" />
          <p className="tabular text-2xl font-semibold">{s.used_this_month} <span className="text-sm font-normal text-ink-subtle">/ {s.included_per_month} inclus</span></p>
          <div className="my-2"><Meter value={s.used_this_month} max={Math.max(1, s.included_per_month)} tone={s.used_this_month >= s.included_per_month ? "danger" : "signal"} /></div>
          <p className="text-sm text-ink-muted">Reste {s.left_this_month} crédit(s) du forfait · {s.extra_balance} crédit(s) achetés ou offerts (sans expiration)</p>
        </Card>
        <Card>
          <CardHeader title="Utilisation de l'outil" />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <Dt label="Dernière connexion">{sinceLabel(d.account.last_login_at)}</Dt>
            <Dt label="Dernier rendez-vous">{sinceLabel(u.last_booking_at)}</Dt>
            <Dt label="RDV pris (total)">{num(d.account.bookings_total)}</Dt>
            <Dt label="Visites de la page (30 j)">{num(u.page_views_30d)}</Dt>
            <Dt label="Prestations actives">{num(u.services)}</Dt>
            <Dt label="Collaborateurs / agendas">{num(u.resources)}</Dt>
          </dl>
        </Card>
        <Card>
          <CardHeader title="Clients & appels" />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <Dt label="Dossiers clients">{num(u.case_files)}</Dt>
            <Dt label="Contacts">{num(u.contacts)}</Dt>
            <Dt label="Annulations">{num(u.cancelled_bookings)}</Dt>
            <Dt label="Absences (no-show)">{num(u.no_shows)}</Dt>
            <Dt label="Appels reçus (30 j)">{num(u.calls_30d)}</Dt>
            <Dt label="SMS après appel manqué (30 j)">{u.missed_calls_enabled ? num(u.recoveries_30d) : "désactivé"}</Dt>
          </dl>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card><BarChart title="SMS et emails envoyés par mois" rows={d.series} label={(r) => monthLabel(r.month)}
          value={(r, k) => (k === "sms" ? r.sms : r.emails)} series={[{ key: "sms", label: "SMS" }, { key: "emails", label: "Emails" }]} /></Card>
        <Card><BarChart title="Rendez-vous pris par mois" rows={d.series} label={(r) => monthLabel(r.month)} value={(r) => r.bookings} series={[{ key: "rdv", label: "Rendez-vous" }]} /></Card>
      </div>

      <Card padded={false} className="overflow-x-auto">
        <div className="px-5 pt-5"><CardHeader title="Messages des 3 derniers mois" description="Par type de message et par statut d'envoi." /></div>
        {byTemplate.size === 0 ? <p className="px-5 pb-5 text-sm text-ink-muted">Aucun message.</p> : (
          <table className="w-full text-left text-sm">
            <thead className="border-y border-line text-xs text-ink-muted"><tr><th className="px-5 py-2">Message</th><th className="px-3 py-2">Canal</th><th className="px-3 py-2 text-right">Envoyés</th><th className="px-3 py-2 text-right">Mode test</th><th className="px-3 py-2 text-right">Échecs</th><th className="px-3 py-2 text-right">Autres</th></tr></thead>
            <tbody className="divide-y divide-line">
              {[...byTemplate.values()].map((r) => {
                const other = Object.entries(r.counts).filter(([k]) => !["sent", "logged", "failed"].includes(k)).reduce((x, [, v]) => x + v, 0);
                return (
                  <tr key={`${r.channel}${r.key}`}>
                    <td className="px-5 py-2">{TEMPLATE_LABELS[r.key] ?? r.key}</td><td className="px-3 py-2 uppercase text-ink-muted">{r.channel}</td>
                    <td className="tabular px-3 py-2 text-right">{r.counts.sent ?? 0}</td><td className="tabular px-3 py-2 text-right">{r.counts.logged ?? 0}</td>
                    <td className={`tabular px-3 py-2 text-right ${r.counts.failed ? "text-danger" : ""}`}>{r.counts.failed ?? 0}</td><td className="tabular px-3 py-2 text-right">{other}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
      {d.failures.length > 0 && (
        <Card>
          <CardHeader title="Derniers échecs d'envoi" />
          <ul className="divide-y divide-line text-sm">{d.failures.map((f, i) => (
            <li key={i} className="py-2"><span className="font-medium">{TEMPLATE_LABELS[f.template_key] ?? f.template_key}</span> <span className="text-ink-muted">· {f.channel.toUpperCase()} · {shortDate(f.created_at)}</span>
              {f.last_error && <span className="block text-xs text-danger">{f.last_error}</span>}</li>
          ))}</ul>
        </Card>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------- Accès

function Access({ d, act, id }: { d: AccountDetail; act: Act; id: string }) {
  const staff = useStaff();
  const [confirm, setConfirm] = useState<null | { title: string; body: string; label: string; run: () => Promise<unknown>; ok: string }>(null);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [statusOpen, setStatusOpen] = useState(false);
  const suspended = d.tenant.status === "suspended";
  const run = async () => { if (!confirm) return; setBusy(true); await act(confirm.run, confirm.ok); setBusy(false); setConfirm(null); };

  return (
    <div className="space-y-6">
      <Card padded={false} className="overflow-x-auto">
        <div className="px-5 pt-5"><CardHeader title="Utilisateurs de l'espace" description="Qui peut se connecter à l'espace de ce client, avec quel rôle." /></div>
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-y border-line text-xs text-ink-muted"><tr><th className="px-5 py-2">Utilisateur</th><th className="px-3 py-2">Rôle</th><th className="px-3 py-2">Dernière connexion</th><th className="px-3 py-2">Sessions ouvertes</th><th className="px-3 py-2 text-right">Actions</th></tr></thead>
          <tbody className="divide-y divide-line">
            {d.members.map((m) => (
              <tr key={m.id}>
                <td className="px-5 py-2.5"><p className="font-medium">{m.full_name}</p><p className="text-xs text-ink-muted">{m.email}{!m.email_verified_at && " · email non confirmé"}</p></td>
                <td className="px-3 py-2.5">
                  {staff.can.manage_access ? (
                    <Select aria-label={`Rôle de ${m.full_name}`} value={m.role} className="w-auto py-1"
                      onChange={(e) => act(() => api(`/crm/accounts/${id}/members/${m.id}`, { method: "PATCH", body: { role: e.target.value } }), "Rôle modifié")}>
                      {Object.entries(MEMBER_ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </Select>
                  ) : MEMBER_ROLES[m.role]}
                </td>
                <td className="px-3 py-2.5 text-ink-muted">{sinceLabel(m.last_login_at)}</td>
                <td className="tabular px-3 py-2.5">{m.sessions}</td>
                <td className="px-3 py-2.5">
                  <div className="flex justify-end gap-1">
                    {staff.can.edit && <Button size="sm" variant="ghost" icon={<LogOut className="h-4 w-4" />} disabled={!m.sessions}
                      onClick={() => setConfirm({ title: "Déconnecter cet utilisateur ?", body: `${m.full_name} sera déconnecté de tous ses appareils (${m.sessions} session(s)). Il pourra se reconnecter avec son mot de passe.`, label: "Déconnecter partout", ok: "Utilisateur déconnecté", run: () => api(`/crm/accounts/${id}/members/${m.id}/revoke-sessions`, { method: "POST" }) })}>Déconnecter</Button>}
                    {staff.can.manage_access && <Button size="sm" variant="ghost" icon={<UserX className="h-4 w-4" />}
                      onClick={() => setConfirm({ title: "Retirer l'accès ?", body: `${m.full_name} n'aura plus accès à l'espace « ${d.account.name} ». Son compte Veanio est conservé.`, label: "Retirer l'accès", ok: "Accès retiré", run: () => api(`/crm/accounts/${id}/members/${m.id}`, { method: "DELETE" }) })}>Retirer</Button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card>
        <CardHeader title="Accès à l'espace" description={suspended ? "L'espace est suspendu : ni le client ni ses visiteurs n'y ont accès. Les données sont conservées." : "L'espace est actif."}
          action={staff.can.manage_access && (
            <Button variant={suspended ? "primary" : "danger"} icon={suspended ? <ShieldCheck className="h-4 w-4" /> : <ShieldOff className="h-4 w-4" />} onClick={() => { setReason(""); setStatusOpen(true); }}>
              {suspended ? "Réactiver l'espace" : "Suspendre l'espace"}
            </Button>
          )} />
        <p className="text-sm text-ink-muted">Suspendre bloque la connexion à l&apos;espace et la page de réservation publique (rendez-vous existants conservés). À utiliser en cas de fraude, d&apos;abus ou à la demande du client.</p>
      </Card>

      <Modal open={statusOpen} onClose={() => setStatusOpen(false)} title={suspended ? "Réactiver l'espace" : "Suspendre l'espace"} size="sm"
        footer={<><Button variant="secondary" onClick={() => setStatusOpen(false)}>Annuler</Button>
          <Button variant={suspended ? "primary" : "danger"} loading={busy} disabled={reason.trim().length < 3} onClick={async () => {
            setBusy(true);
            if (await act(() => api(`/crm/accounts/${id}/status`, { method: "POST", body: { status: suspended ? "active" : "suspended", reason } }), suspended ? "Espace réactivé" : "Espace suspendu")) setStatusOpen(false);
            setBusy(false);
          }}>{suspended ? "Réactiver" : "Suspendre"}</Button></>}>
        <Field label="Raison (visible dans l'historique)"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} /></Field>
      </Modal>
      <ConfirmDialog open={!!confirm} title={confirm?.title ?? ""} confirmLabel={confirm?.label ?? ""} busy={busy} onCancel={() => setConfirm(null)} onConfirm={run}>{confirm?.body}</ConfirmDialog>
    </div>
  );
}

// ----------------------------------------------------------------------------- Suivi & notes

function Follow({ d, act, id }: { d: AccountDetail; act: Act; id: string }) {
  const staff = useStaff();
  const [kind, setKind] = useState("note");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    if (await act(() => api(`/crm/accounts/${id}/notes`, { method: "POST", body: { kind, body } }), "Note ajoutée")) setBody("");
    setBusy(false);
  };
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        {staff.can.edit && (
          <Card>
            <form onSubmit={add} className="space-y-3">
              <div className="flex gap-2">
                <Select aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value)} className="w-auto">
                  {Object.entries(NOTE_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </div>
              <Textarea aria-label="Note" required rows={3} maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Compte rendu d'appel, demande du client, engagement pris…" />
              <Button type="submit" loading={busy} disabled={!body.trim()}>Ajouter au dossier</Button>
            </form>
          </Card>
        )}
        <Card>
          <CardHeader title="Dossier client" description="Échanges et événements notés par l'équipe." />
          {d.notes.length === 0 ? <p className="text-sm text-ink-muted">Aucune note pour l&apos;instant.</p> : (
            <ol className="space-y-4">
              {d.notes.map((n) => (
                <li key={n.id} className="border-l-2 border-line pl-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-ink-muted"><Badge tone={n.kind === "resiliation" ? "warning" : n.kind === "geste" ? "accent" : n.kind === "acces" ? "info" : "neutral"}>{NOTE_KINDS[n.kind] ?? n.kind}</Badge> {n.author ?? "—"} · {shortDate(n.created_at)}</p>
                    {staff.can.manage_access && <button type="button" aria-label="Supprimer la note" className="text-ink-subtle hover:text-danger"
                      onClick={() => confirm("Supprimer cette note ?") && act(() => api(`/crm/accounts/${id}/notes/${n.id}`, { method: "DELETE" }), "Note supprimée")}><Trash2 className="h-3.5 w-3.5" /></button>}
                  </div>
                  <p className="mt-1 whitespace-pre-line text-sm">{n.body}</p>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
      <Card>
        <CardHeader title="Historique des actions" description="Toutes les modifications faites par l'équipe sur ce compte." />
        {d.history.length === 0 ? <p className="text-sm text-ink-muted">Aucune action.</p> : (
          <ul className="space-y-2.5 text-sm">
            {d.history.map((h, i) => (
              <li key={i}><p className="font-medium">{AUDIT_ACTIONS[h.action] ?? h.action}</p><p className="text-xs text-ink-muted">{h.actor ?? "—"} · {shortDate(h.created_at)}</p></li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

// ----------------------------------------------------------------------------- Abonnement & CA

function Billing({ d, act, id }: { d: AccountDetail; act: Act; id: string }) {
  const staff = useStaff();
  const a = d.account;
  const [credits, setCredits] = useState({ open: false, n: 50, reason: "" });
  const [free, setFree] = useState({ open: false, months: 1, reason: "" });
  const [disc, setDisc] = useState({ open: false, percent: 20, duration: "repeating", months: 3, reason: "" });
  type Gifts = { code: string | null; gifts: { kind: string; months: number | null; percent: number | null; source: string; reason: string | null; detail: string | null; created_at: string }[];
    referrals: { name: string; status: string; sponsor: boolean; created_at: string }[] };
  const [gifts, setGifts] = useState<Gifts | null>(null);
  const loadGifts = useCallback(() => api<Gifts>(`/crm/accounts/${id}/gifts`).then(setGifts).catch(() => {}), [id]);
  useEffect(() => { loadGifts(); }, [loadGifts]);
  const [cancel, setCancel] = useState({ open: false, reason: "too_expensive", comment: "", date: "" });
  const [busy, setBusy] = useState(false);
  const sub = d.subscription;
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title="Chiffre d'affaires" />
          <p className="tabular text-2xl font-semibold">{eur(a.revenue_cents)}</p>
          <p className="text-sm text-ink-muted">encaissé depuis le début · {eur(a.mrr_cents)} / mois actuellement</p>
          <div className="mt-4"><BarChart title="CA encaissé par mois" rows={d.series} label={(r) => monthLabel(r.month)} value={(r) => r.revenue_cents} format={eur} series={[{ key: "ca", label: "CA" }]} height={120} /></div>
        </Card>
        <Card>
          <CardHeader title="Résiliation" />
          {a.canceled_at || a.cancel_at_period_end ? (
            <div className="space-y-1 text-sm">
              <p><Badge tone="warning">{a.canceled_at ? `Résilié le ${shortDate(a.canceled_at)}` : `Résiliation au ${shortDate(sub?.current_period_end)}`}</Badge></p>
              <p>Motif : <strong>{a.cancel_reason_label ?? "non renseigné"}</strong></p>
              {sub?.cancel_comment && <p className="text-ink-muted">« {sub.cancel_comment} »</p>}
              <p className="text-ink-muted">Fidélité : {months(a.tenure_months)} (moyenne Veanio : {months(d.benchmarks.avg_tenure_months)})</p>
            </div>
          ) : <p className="text-sm text-ink-muted">Aucune résiliation.</p>}
          {staff.can.manage_access && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => setCancel({ ...cancel, open: true })}>{a.canceled_at || a.cancel_at_period_end ? "Préciser le motif" : "Enregistrer une résiliation"}</Button>
              {a.lifecycle === "canceled" && sub && !sub.has_stripe && <Button size="sm" variant="ghost" onClick={() => act(() => api(`/crm/accounts/${id}/reactivate`, { method: "POST" }), "Compte réactivé")}>Réactiver (essai 14 j)</Button>}
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title="Gestes commerciaux" />
          {staff.can.manage_access && (
            <div className="mb-3 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" icon={<Gift className="h-4 w-4" />} onClick={() => setFree({ ...free, open: true })}>Offrir des mois</Button>
              <Button size="sm" variant="secondary" onClick={() => setDisc({ ...disc, open: true })}>Remise</Button>
              <Button size="sm" variant="ghost" onClick={() => setCredits({ ...credits, open: true })}>Offrir des SMS</Button>
            </div>
          )}
          {gifts && gifts.gifts.length > 0 && (
            <ul className="mb-2 divide-y divide-line text-sm">{gifts.gifts.map((g, i) => (
              <li key={i} className="py-1.5">
                <span className="font-medium">{g.kind === "free_months" ? `${g.months} mois offert${(g.months ?? 1) > 1 ? "s" : ""}` : `Remise ${g.percent} %`}</span>
                <span className="text-ink-muted"> · {g.source === "referral" ? "parrainage" : g.reason} · {shortDate(g.created_at)}</span>
                {g.detail && <span className="block text-xs text-ink-subtle">{g.detail}</span>}
              </li>
            ))}</ul>
          )}
          {gifts && (gifts.code || gifts.referrals.length > 0) && (
            <p className="mb-2 text-xs text-ink-muted">Code de parrainage : <strong>{gifts.code ?? "—"}</strong>
              {gifts.referrals.map((r, i) => <span key={i}> · {r.sponsor ? `a parrainé ${r.name}` : `parrainé par ${r.name}`} ({r.status === "rewarded" ? "mois offert" : "en attente"})</span>)}</p>
          )}
          {d.credit_grants.length === 0 ? <p className="text-sm text-ink-muted">Aucun pack acheté ni crédit offert.</p> : (
            <ul className="divide-y divide-line text-sm">{d.credit_grants.map((g, i) => (
              <li key={i} className="flex justify-between py-1.5"><span>{g.credits} crédits · {g.source === "geste_commercial" ? "offerts" : "pack acheté"}</span><span className="text-ink-muted">{g.amount_cents ? eurExact(g.amount_cents) + " · " : ""}{shortDate(g.created_at)}</span></li>
            ))}</ul>
          )}
        </Card>
      </div>

      <Card padded={false} className="overflow-x-auto">
        <div className="px-5 pt-5"><CardHeader title="Paiements encaissés" description="Factures d'abonnement payées et packs de SMS (source : Stripe)." /></div>
        {d.payments.length === 0 ? <p className="px-5 pb-5 text-sm text-ink-muted">Aucun paiement enregistré.</p> : (
          <table className="w-full text-left text-sm">
            <thead className="border-y border-line text-xs text-ink-muted"><tr><th className="px-5 py-2">Date</th><th className="px-3 py-2">Nature</th><th className="px-3 py-2 text-right">Montant</th></tr></thead>
            <tbody className="divide-y divide-line">{d.payments.map((p, i) => (
              <tr key={i}><td className="px-5 py-2">{shortDate(p.paid_at)}</td><td className="px-3 py-2">{p.kind === "sms_pack" ? "Pack de SMS" : "Abonnement"}</td><td className="tabular px-3 py-2 text-right">{eurExact(p.amount_cents)}</td></tr>
            ))}</tbody>
          </table>
        )}
      </Card>

      <Modal open={credits.open} onClose={() => setCredits({ ...credits, open: false })} title="Offrir des crédits SMS" size="sm"
        footer={<><Button variant="secondary" onClick={() => setCredits({ ...credits, open: false })}>Annuler</Button>
          <Button loading={busy} disabled={credits.reason.trim().length < 3 || credits.n < 1} onClick={async () => {
            setBusy(true);
            if (await act(() => api(`/crm/accounts/${id}/credits`, { method: "POST", body: { credits: credits.n, reason: credits.reason } }), `${credits.n} crédits offerts`)) setCredits({ open: false, n: 50, reason: "" });
            setBusy(false);
          }}>Offrir</Button></>}>
        <div className="space-y-3">
          <Field label="Nombre de crédits"><Input type="number" min={1} max={5000} value={credits.n} onChange={(e) => setCredits({ ...credits, n: Number(e.target.value) })} /></Field>
          <Field label="Raison"><Input value={credits.reason} onChange={(e) => setCredits({ ...credits, reason: e.target.value })} placeholder="Geste suite à un incident" /></Field>
          <p className="text-xs text-ink-muted">Les crédits n&apos;expirent pas et s&apos;ajoutent au forfait mensuel.</p>
        </div>
      </Modal>

      <Modal open={free.open} onClose={() => setFree({ ...free, open: false })} title="Offrir des mois d'abonnement" size="sm"
        footer={<><Button variant="secondary" onClick={() => setFree({ ...free, open: false })}>Annuler</Button>
          <Button loading={busy} disabled={free.reason.trim().length < 3} onClick={async () => {
            setBusy(true);
            if (await act(() => api(`/crm/accounts/${id}/free-months`, { method: "POST", body: { months: free.months, reason: free.reason } }), `${free.months} mois offert${free.months > 1 ? "s" : ""}`)) { setFree({ open: false, months: 1, reason: "" }); loadGifts(); }
            setBusy(false);
          }}>Offrir</Button></>}>
        <div className="space-y-3">
          <Field label="Nombre de mois"><Select value={String(free.months)} onChange={(e) => setFree({ ...free, months: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5, 6, 12].map((n) => <option key={n} value={n}>{n} mois</option>)}
          </Select></Field>
          <Field label="Raison"><Input value={free.reason} onChange={(e) => setFree({ ...free, reason: e.target.value })} placeholder="Geste suite à un incident" /></Field>
          <p className="text-xs text-ink-muted">En essai : l&apos;essai est prolongé. Abonné : un avoir du montant mensuel est déduit des prochaines factures Stripe.</p>
        </div>
      </Modal>

      <Modal open={disc.open} onClose={() => setDisc({ ...disc, open: false })} title="Appliquer une remise" size="sm"
        footer={<><Button variant="secondary" onClick={() => setDisc({ ...disc, open: false })}>Annuler</Button>
          <Button loading={busy} disabled={disc.reason.trim().length < 3 || disc.percent < 1 || disc.percent > 100} onClick={async () => {
            setBusy(true);
            if (await act(() => api(`/crm/accounts/${id}/discount`, { method: "POST", body: { percent: disc.percent, duration: disc.duration, months: disc.duration === "repeating" ? disc.months : null, reason: disc.reason } }), `Remise de ${disc.percent} % appliquée`)) { setDisc({ ...disc, open: false, reason: "" }); loadGifts(); }
            setBusy(false);
          }}>Appliquer</Button></>}>
        <div className="space-y-3">
          <Field label="Remise (%)"><Input type="number" min={1} max={100} value={disc.percent} onChange={(e) => setDisc({ ...disc, percent: Number(e.target.value) })} /></Field>
          <Field label="Durée"><Select value={disc.duration} onChange={(e) => setDisc({ ...disc, duration: e.target.value })}>
            <option value="once">Prochaine facture uniquement</option>
            <option value="repeating">Pendant plusieurs mois</option>
            <option value="forever">Sans limite de durée</option>
          </Select></Field>
          {disc.duration === "repeating" && <Field label="Nombre de mois"><Input type="number" min={1} max={24} value={disc.months} onChange={(e) => setDisc({ ...disc, months: Number(e.target.value) })} /></Field>}
          <Field label="Raison"><Input value={disc.reason} onChange={(e) => setDisc({ ...disc, reason: e.target.value })} placeholder="Client fidèle, partenariat…" /></Field>
          <p className="text-xs text-ink-muted">Client abonné : la remise s&apos;applique tout de suite à son abonnement Stripe. Sinon, elle sera appliquée quand il souscrira.</p>
        </div>
      </Modal>

      <Modal open={cancel.open} onClose={() => setCancel({ ...cancel, open: false })} title="Résiliation" size="sm"
        footer={<><Button variant="secondary" onClick={() => setCancel({ ...cancel, open: false })}>Annuler</Button>
          <Button variant="danger" loading={busy} onClick={async () => {
            setBusy(true);
            if (await act(() => api(`/crm/accounts/${id}/cancellation`, { method: "POST", body: { reason: cancel.reason, comment: cancel.comment || null, canceled_at: cancel.date || null } }), "Résiliation enregistrée")) setCancel({ ...cancel, open: false });
            setBusy(false);
          }}>Enregistrer</Button></>}>
        <div className="space-y-3">
          {sub?.has_stripe
            ? <Alert kind="info">Ce client paie par Stripe : seul le motif est enregistré ici. La résiliation elle-même se fait dans le portail Stripe et sera synchronisée automatiquement.</Alert>
            : <Alert kind="warning">Ce compte n&apos;a pas d&apos;abonnement Stripe : il sera marqué résilié et sa page n&apos;acceptera plus de réservations.</Alert>}
          <Field label="Motif"><Select value={cancel.reason} onChange={(e) => setCancel({ ...cancel, reason: e.target.value })}>
            {Object.entries(d.cancel_reasons).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select></Field>
          <Field label="Commentaire" optional><Textarea rows={2} value={cancel.comment} onChange={(e) => setCancel({ ...cancel, comment: e.target.value })} /></Field>
          {!sub?.has_stripe && <Field label="Date de résiliation" optional><Input type="date" value={cancel.date} onChange={(e) => setCancel({ ...cancel, date: e.target.value })} /></Field>}
        </div>
      </Modal>
    </div>
  );
}


type CrmLine = { id: string; label: string; mode: string; provider: string; provider_number: string | null; business_number: string | null; status: string; created_at: string };

function AccountNumber({ id, canAssign }: { id: string; canAssign: boolean }) {
  const toast = useToast();
  const [lines, setLines] = useState<CrmLine[] | null>(null);
  const [e164, setE164] = useState("");
  const [business, setBusiness] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<{ lines: CrmLine[] }>(`/crm/accounts/${id}/lines`).then((r) => setLines(r.lines)).catch((e) => toast(errorMessage(e), "error")), [id, toast]);
  useEffect(() => { load(); }, [load]);
  const assign = async () => {
    setBusy(true);
    try {
      const r = await api<{ e164: string }>(`/crm/accounts/${id}/lines`, { method: "POST", body: { e164: e164.trim() || null, business_number: business.trim() || null } });
      toast(`Numéro ${r.e164} attribué`); setE164(""); setBusiness(""); await load();
    } catch (e) { toast(errorMessage(e), "error"); }
    setBusy(false);
  };
  const twilio = (lines ?? []).filter((l) => l.provider === "twilio");
  return (
    <Card>
      <CardHeader title="Numéro Veanio (Twilio)" description="Le client renvoie ses appels non répondus vers ce numéro ; Veanio envoie alors le SMS de rappel." />
      {!lines ? <Spinner /> : (
        <ul className="mb-4 divide-y divide-line rounded-card border border-line">
          {lines.length === 0 && <li className="px-4 py-3 text-sm text-ink-muted">Aucune ligne pour ce compte.</li>}
          {lines.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <span className="font-medium">{l.label} {l.provider_number && <code className="ml-1">{l.provider_number}</code>}</span>
              <span className="text-ink-muted">{l.provider === "twilio" ? "Renvoi d'appel" : l.provider === "simulator" ? "Test" : "Téléphone Android"} · {l.status === "active" ? "active" : "en pause"} · {shortDate(l.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
      {canAssign && twilio.length === 0 && (
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="Numéro Twilio" optional hint="Vide : premier numéro libre du stock."><Input type="tel" value={e164} onChange={(e) => setE164(e.target.value)} placeholder="+33 9 70 00 00 00" /></Field>
          <Field label="Numéro du client" optional hint="Exclu des envois."><Input type="tel" value={business} onChange={(e) => setBusiness(e.target.value)} placeholder="06 12 34 56 78" /></Field>
          <Button onClick={assign} loading={busy}>Attribuer</Button>
        </div>
      )}
      {!canAssign && <p className="text-sm text-ink-muted">L&apos;attribution est réservée aux administrateurs.</p>}
    </Card>
  );
}

type CrmReview = { id: string; author_name: string; rating: number; comment: string | null; reply: string | null; status: string;
  reported_at: string | null; report_reason: string | null; submitted_at: string; service_name: string | null };

function AccountReviews({ id }: { id: string }) {
  const toast = useToast();
  const [rows, setRows] = useState<CrmReview[] | null>(null);
  const load = useCallback(() => api<{ reviews: CrmReview[] }>(`/crm/accounts/${id}/reviews`).then((r) => setRows(r.reviews))
    .catch((e) => toast(errorMessage(e), "error")), [id, toast]);
  useEffect(() => { load(); }, [load]);
  const set = async (rid: string, status: "published" | "hidden") => {
    try { await api(`/crm/accounts/${id}/reviews/${rid}`, { method: "POST", body: { status } }); toast(status === "hidden" ? "Avis masqué" : "Avis rétabli"); await load(); }
    catch (e) { toast(errorMessage(e), "error"); }
  };
  return (
    <Card>
      <CardHeader title="Avis clients" description="Masquer uniquement un avis contraire aux règles (injurieux, hors sujet, faux client). Les avis signalés apparaissent en premier." />
      {!rows ? <Spinner /> : rows.length === 0 ? <p className="text-sm text-ink-muted">Aucun avis.</p> : (
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id} className="space-y-1 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{r.rating}/5</span><span>{r.author_name}</span>
                <span className="text-ink-muted">· {r.service_name} · {shortDate(r.submitted_at)}</span>
                {r.status === "hidden" && <Badge tone="bad">Masqué</Badge>}
                {r.reported_at && <Badge tone="warning">Signalé</Badge>}
              </div>
              {r.comment && <p>« {r.comment} »</p>}
              {r.report_reason && <p className="text-ink-muted">Motif du signalement : {r.report_reason}</p>}
              <div className="flex gap-2 pt-1">
                {r.status === "published"
                  ? <Button size="sm" variant="secondary" onClick={() => set(r.id, "hidden")}>Masquer</Button>
                  : <Button size="sm" variant="secondary" onClick={() => set(r.id, "published")}>Rétablir</Button>}
                {r.reported_at && r.status === "published" && <Button size="sm" variant="ghost" onClick={() => set(r.id, "published")}>Classer le signalement</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
