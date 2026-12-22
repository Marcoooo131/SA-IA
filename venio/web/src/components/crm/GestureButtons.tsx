"use client";
// Fiche client du back-office : offrir des mois, appliquer une remise, offrir des SMS.
import { Gift, MessageSquare, Percent } from "lucide-react";
import { useState } from "react";
import { useStaff } from "@/components/crm/CrmShell";
import { Button, Field, Input, Modal, Select } from "@/components/ui";
import { api } from "@/lib/api";

export function GestureButtons({ id, act }: { id: string; act: (fn: () => Promise<unknown>, ok: string) => Promise<boolean> }) {
  const staff = useStaff();
  const [credits, setCredits] = useState({ open: false, n: 50, reason: "" });
  const [free, setFree] = useState({ open: false, months: 1, reason: "" });
  const [disc, setDisc] = useState({ open: false, percent: 20, duration: "repeating", months: 3, reason: "" });
  const [busy, setBusy] = useState(false);
  if (!staff.can.manage_access) return null;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={<Gift className="h-4 w-4" />} onClick={() => setFree({ ...free, open: true })}>Offrir des mois</Button>
        <Button size="sm" variant="secondary" icon={<Percent className="h-4 w-4" />} onClick={() => setDisc({ ...disc, open: true })}>Faire une remise</Button>
        <Button size="sm" variant="secondary" icon={<MessageSquare className="h-4 w-4" />} onClick={() => setCredits({ ...credits, open: true })}>Offrir des SMS</Button>
      </div>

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
            if (await act(() => api(`/crm/accounts/${id}/free-months`, { method: "POST", body: { months: free.months, reason: free.reason } }), `${free.months} mois offert${free.months > 1 ? "s" : ""}`)) { setFree({ open: false, months: 1, reason: "" }); }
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
            if (await act(() => api(`/crm/accounts/${id}/discount`, { method: "POST", body: { percent: disc.percent, duration: disc.duration, months: disc.duration === "repeating" ? disc.months : null, reason: disc.reason } }), `Remise de ${disc.percent} % appliquée`)) { setDisc({ ...disc, open: false, reason: "" }); }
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
    </>
  );
}
