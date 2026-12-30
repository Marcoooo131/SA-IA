"use client";
// Un plan : les vues, la légende, et chaque mesure qui se corrige. Le dessin est refait par le serveur, qui refuse ce qui ne rentre pas.
import { Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Button, ConfirmDialog, Field, Input, Select, Skeleton, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { WALLS, type PlanDoc, type PlanSpec, type Thing } from "@/lib/devis";
import { PdfActions, Views } from "./Cards";

const SIDES: Record<Thing["depuis"], string> = { gauche: "Depuis la gauche", droite: "Depuis la droite", centre: "Centré", apres: "À droite de", avant: "À gauche de", au_dessus: "Au-dessus de", sous: "Sous", derriere: "Derrière" };
const RELATIVE: string[] = ["apres", "avant", "au_dessus", "sous", "derriere"];
const num = (v: string) => { const n = Math.round(Number(v.replace(",", "."))); return v.trim() && Number.isFinite(n) && n >= 0 ? n : null; };

export function PlanSheet({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const toast = useToast(), [p, setP] = useState<PlanDoc | null>(null), [edit, setEdit] = useState<PlanSpec | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [gone, setGone] = useState(false);
  const load = useCallback(() => { api<PlanDoc>(`/plans-cotes/${id}`).then(setP).catch((e) => setError(errorMessage(e))); }, [id]);
  useEffect(() => { load(); }, [load]);
  const save = async () => { setBusy(true); setError(""); try { setP(await api<PlanDoc>(`/plans-cotes/${id}`, { method: "PUT", body: { plan: edit } })); setEdit(null); toast("Plan redessiné"); onChanged(); } catch (e) { setError(errorMessage(e)); } setBusy(false); };
  const remove = async () => { setBusy(true); try { await api(`/plans-cotes/${id}`, { method: "DELETE" }); toast("Plan supprimé"); onChanged(); onClose(); } catch (e) { setError(errorMessage(e)); setGone(false); } setBusy(false); };
  const thing = (i: number, t: Partial<Thing>) => setEdit((e) => e && { ...e, objets: e.objets.map((o, k) => (k === i ? { ...o, ...t } : o)) });
  const cm = (i: number, k: "largeur" | "hauteur" | "profondeur" | "bas", label: string) => <Field label={label}><Input inputMode="numeric" placeholder="≈" value={edit!.objets[i][k] ?? ""} onChange={(e) => thing(i, { [k]: num(e.target.value) })} /></Field>;
  return (
    <Sheet title={p?.title ?? "Plan"} subtitle={p?.client_name || undefined} onClose={onClose}
      footer={p && (edit ? <div className="flex flex-wrap gap-2"><Button loading={busy} onClick={save}>Redessiner</Button><Button variant="ghost" disabled={busy} onClick={() => { setEdit(null); setError(""); }}>Annuler</Button></div>
        : <div className="flex flex-wrap gap-2"><Button onClick={() => setEdit(p.plan)}>Corriger les mesures</Button><PdfActions pdf={p.pdf} name={p.title} size="md" /><Button variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => setGone(true)}>Supprimer</Button></div>)}>
      {error && <Alert className="mb-4">{error}</Alert>}
      {!p ? !error && <Skeleton className="h-64" /> : edit ? (
        <div className="space-y-5">
          <Field label="Titre"><Input value={edit.titre} maxLength={160} onChange={(e) => setEdit({ ...edit, titre: e.target.value })} /></Field>
          <div className="grid grid-cols-3 gap-2"><Field label="Mur, en cm"><Input inputMode="numeric" value={edit.longueur || ""} onChange={(e) => setEdit({ ...edit, longueur: num(e.target.value) ?? 0 })} /></Field><Field label="Profondeur"><Input inputMode="numeric" value={edit.largeur ?? ""} onChange={(e) => setEdit({ ...edit, largeur: num(e.target.value) })} /></Field><Field label="Hauteur"><Input inputMode="numeric" value={edit.hauteur ?? ""} onChange={(e) => setEdit({ ...edit, hauteur: num(e.target.value) })} /></Field></div>
          <ul className="space-y-3">{edit.objets.map((o, i) => (
            <li key={i} className="space-y-2 rounded-card bg-sunken p-3">
              <div className="flex items-center gap-2"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-signal text-xs font-semibold text-signal-strong">{i + 1}</span><p className="min-w-0 flex-1 truncate font-medium">{o.nom[0].toUpperCase() + o.nom.slice(1)}</p><button type="button" aria-label={`Retirer ${o.nom}`} onClick={() => setEdit({ ...edit, objets: edit.objets.filter((_, k) => k !== i) })} className="press grid h-11 w-11 place-items-center rounded-full text-ink-muted"><X aria-hidden className="h-5 w-5" /></button></div>
              <div className="grid grid-cols-4 gap-2">{cm(i, "largeur", "Largeur")}{cm(i, "hauteur", "Hauteur")}{cm(i, "profondeur", "Profond.")}{cm(i, "bas", "Du sol")}</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_5.5rem]"><Field label="Mur"><Select value={o.mur} onChange={(e) => thing(i, { mur: e.target.value as Thing["mur"] })}>{Object.entries(WALLS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Place"><Select value={o.depuis} onChange={(e) => thing(i, { depuis: e.target.value as Thing["depuis"] })}>{Object.entries(SIDES).filter(([k]) => o.repere || !RELATIVE.includes(k)).map(([k, v]) => <option key={k} value={k}>{v}{RELATIVE.includes(k) ? ` ${o.repere}` : ""}</option>)}</Select></Field>
                <Field label="À, en cm"><Input inputMode="numeric" disabled={o.depuis === "centre"} value={o.distance} onChange={(e) => thing(i, { distance: num(e.target.value) ?? 0 })} /></Field></div></li>))}</ul>
        </div>
      ) : (
        <div className="space-y-5">
          <Views views={p.views} />
          {p.alerts.length > 0 && <Alert kind="info" title="À regarder"><ul className="list-disc space-y-1 pl-5">{p.alerts.map((a) => <li key={a}>{a}</li>)}</ul></Alert>}
          <ul className="divide-y divide-line">{p.legend.map((l) => <li key={l.n} className="flex gap-3 py-2.5"><span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border border-signal text-xs font-semibold text-signal-strong">{l.n}</span><span><span className="block font-medium">{l.nom}, {l.taille}</span><span className="text-sm text-ink-muted">{l.place}</span></span></li>)}</ul>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {p.photos.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="Photo du lieu" className="w-full rounded-card" /></a>)}
        </div>)}
      <ConfirmDialog open={gone} title="Supprimer ce plan ?" confirmLabel="Supprimer" busy={busy} onCancel={() => setGone(false)} onConfirm={remove}>Le plan et ses photos sont effacés. Vous ne pourrez pas les récupérer.</ConfirmDialog>
    </Sheet>
  );
}
