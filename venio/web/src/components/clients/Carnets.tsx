"use client";
// Carnets de séances d'un client, et ce qu'il doit encore. Les séances se comptent toutes seules, d'après ses rendez-vous.
import { Minus, Plus, Ticket, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { PriceInput } from "@/components/SettingsFields";
import { Badge, Button, Field, Input, Select, cx } from "@/components/ui";
import { api } from "@/lib/api";
import type { Due, Pack } from "@/lib/extras";
import { euros } from "@/lib/format";

type Run = (name: string, fn: () => Promise<unknown>, done?: string) => Promise<boolean>;

export function ClientPacks({ id, name, packs, dues, busy, run }: { id: string; name: string; packs: Pack[]; dues: Due[]; busy: string; run: Run }) {
  const [form, setForm] = useState<"" | "pack" | "due">("");
  const [services, setServices] = useState<{ id: string; name: string }[]>([]);
  const [pack, setPack] = useState({ total: "10", used: "0", service: "" }), [cents, setCents] = useState<number | null>(null), [what, setWhat] = useState("");
  useEffect(() => { if (form === "pack" && !services.length) api<{ id: string; name: string; is_active: boolean }[]>("/settings/services").then((r) => setServices(r.filter((s) => s.is_active))).catch(() => {}); }, [form, services.length]);
  const round = "press grid h-11 w-11 place-items-center rounded-full border border-line hover:border-ink/40 disabled:opacity-40";
  const fix = (p: Pack, used: number) => run(p.id, () => api(`/carnets/${p.id}`, { method: "PATCH", body: { used } }));

  return (
    <section className="space-y-3" aria-label="Carnets et sommes à régler">
      {dues.map((d) => (
        <div key={d.id} className="flex items-center justify-between gap-3 rounded-control bg-warning-soft p-3 text-sm">
          <p className="min-w-0"><strong className="font-semibold">Doit encore {d.cents ? euros(d.cents) : "une somme"}</strong>{d.what && <span className="block text-ink-muted">{d.what}</span>}</p>
          <Button size="sm" variant="secondary" className="shrink-0" loading={busy === d.id} onClick={() => run(d.id, () => api(`/carnets/doit/${d.id}`, { method: "DELETE" }), "Réglé : c'est effacé.")}>C&apos;est réglé</Button>
        </div>
      ))}
      {packs.map((p) => (
        <div key={p.id} className="rounded-control border border-line p-3">
          <div className="flex items-start justify-between gap-3 text-sm">
            <p className="flex min-w-0 items-start gap-2"><Ticket aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-signal-strong" /><span className="min-w-0"><span className="block font-semibold">{p.name}</span>
              <span className="block text-ink-muted">{p.used} séance{p.used > 1 && "s"} faite{p.used > 1 && "s"} sur {p.total}{p.planned > 0 && `, ${p.planned} déjà prévue${p.planned > 1 ? "s" : ""}`}</span></span></p>
            <Badge tone={p.left === 0 ? "bad" : p.left <= 2 ? "warning" : "good"}>{p.left === 0 ? "Terminé" : `Reste ${p.left}`}</Badge>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-sunken" role="img" aria-label={`${p.used} sur ${p.total}`}><span className={cx("block h-full rounded-full", p.left === 0 ? "bg-danger" : "bg-signal")} style={{ width: `${(100 * p.used) / p.total}%` }} /></div>
          <div className="mt-2 flex items-center gap-2 text-sm text-ink-muted">
            <button type="button" className={round} aria-label="Rendre une séance" disabled={busy === p.id || p.used === 0} onClick={() => fix(p, p.used - 1)}><Minus aria-hidden className="h-4 w-4" /></button>
            <button type="button" className={round} aria-label="Compter une séance de plus" disabled={busy === p.id || p.left === 0} onClick={() => fix(p, p.used + 1)}><Plus aria-hidden className="h-4 w-4" /></button>
            <span className="min-w-0 flex-1">Corriger</span>
            <button type="button" className={round} aria-label={`Supprimer le carnet ${p.name}`} disabled={busy === p.id} onClick={() => { if (window.confirm(`Supprimer « ${p.name} » ? Ses rendez-vous restent.`)) run(p.id, () => api(`/carnets/${p.id}`, { method: "DELETE" }), "Carnet supprimé"); }}><Trash2 aria-hidden className="h-4 w-4" /></button>
          </div>
        </div>
      ))}
      {form === "pack" && (
        <form className="space-y-3 rounded-card bg-paper p-4" onSubmit={async (e) => { e.preventDefault(); if (await run("pack", () => api(`/carnets/client/${id}`, { method: "POST", body: { total: Number(pack.total), used: Number(pack.used), service_id: pack.service || null } }), "Carnet ajouté : les séances se décomptent toutes seules.")) setForm(""); }}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Nombre de séances"><Input required type="number" inputMode="numeric" min={1} max={200} value={pack.total} onChange={(e) => setPack({ ...pack, total: e.target.value })} /></Field>
            <Field label="Déjà faites"><Input required type="number" inputMode="numeric" min={0} max={200} value={pack.used} onChange={(e) => setPack({ ...pack, used: e.target.value })} /></Field>
          </div>
          <Field label="Pour quelle prestation"><Select value={pack.service} onChange={(e) => setPack({ ...pack, service: e.target.value })}><option value="">Toutes</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <p className="text-xs text-ink-muted">Chaque rendez-vous honoré, à partir d&apos;aujourd&apos;hui, compte une séance. Annulé ou manqué, il ne compte pas.</p>
          <div className="flex gap-2"><Button type="submit" loading={busy === "pack"}>Ajouter le carnet</Button><Button variant="ghost" onClick={() => setForm("")}>Annuler</Button></div>
        </form>
      )}
      {form === "due" && (
        <form className="space-y-3 rounded-card bg-paper p-4" onSubmit={async (e) => { e.preventDefault(); if (cents && await run("due", () => api(`/carnets/client/${id}/doit`, { method: "POST", body: { cents, what } }), "Noté : je vous le rappelle à sa prochaine visite.")) { setForm(""); setCents(null); setWhat(""); } }}>
          <div className="grid grid-cols-2 gap-3"><Field label="Somme (€)"><PriceInput cents={cents} onChange={setCents} placeholder="40" /></Field><Field label="Pour quoi" optional><Input maxLength={120} value={what} onChange={(e) => setWhat(e.target.value)} placeholder="Couleur" /></Field></div>
          <p className="text-xs text-ink-muted">C&apos;est un pense-bête pour vous. {name} ne reçoit aucun message.</p>
          <div className="flex gap-2"><Button type="submit" loading={busy === "due"} disabled={!cents}>Noter</Button><Button variant="ghost" onClick={() => setForm("")}>Annuler</Button></div>
        </form>
      )}
      {!form && <div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" icon={<Ticket className="h-4 w-4" />} onClick={() => setForm("pack")}>Ajouter un carnet</Button><Button size="sm" variant="secondary" onClick={() => setForm("due")}>Noter une somme due</Button></div>}
    </section>
  );
}
