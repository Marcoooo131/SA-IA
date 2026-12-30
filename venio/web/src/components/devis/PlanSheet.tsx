"use client";
// Un plan : les vues, la légende, des meubles qui se déplacent au doigt, et chaque mesure qui se corrige. Le dessin est refait par le serveur, qui refuse ce qui ne rentre pas.
import { Check, Move, Trash2, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Button, Checkbox, ConfirmDialog, Field, Input, Select, Skeleton, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { FAMILIES, LIBRARY, WALLS, type Family, type PlanDoc, type PlanSpec, type Thing } from "@/lib/devis";
import { PdfActions, Views } from "./Cards";
import { PlanMover } from "./PlanMover";

const SIDES: Record<Thing["depuis"], string> = { gauche: "Depuis la gauche", droite: "Depuis la droite", centre: "Centré", apres: "À droite de", avant: "À gauche de", au_dessus: "Au-dessus de", sous: "Sous", derriere: "Derrière" };
const RELATIVE: string[] = ["apres", "avant", "au_dessus", "sous", "derriere"];
const POINTS = /^(prise|sortie de c|interrupteur|point lumineux|applique|luminaire|spot|arriv|eau |[ée]vacuation|gaz|gaine|vmc|sortie de h)/i;
/** On écrit en millimètres, comme sur le plan ; le serveur garde des centimètres au dixième. */
const num = (v: string) => { const n = Math.round(Number(v.replace(",", "."))); return v.trim() && Number.isFinite(n) && n >= 0 ? n / 10 : null; };
const show = (v: number | null) => (v === null ? "" : Math.round(v * 10));
const NEW: Omit<Thing, "nom"> = { mur: "fond", forme: "", largeur: null, hauteur: null, profondeur: null, bas: null, depuis: "gauche", distance: 0, repere: "", recul: 0, charnieres: "gauche", ouvre: "interieur" };
/** La première place libre le long du mur du fond, dans la rangée basse ou haute. */
const gap = (p: PlanDoc, l: number, haut: boolean) => {
  let at = 0;
  for (const o of p.geo.objets.filter((x) => x.mur === "fond" && x.l > 0 && x.bas !== haut).sort((a, b) => a.a - b.a)) { if (o.a - at >= l) break; at = Math.max(at, o.a + o.l); }
  return at + l <= p.geo.long ? at : 0;
};

export function PlanSheet({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const toast = useToast(), [p, setP] = useState<PlanDoc | null>(null), [edit, setEdit] = useState<PlanSpec | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [gone, setGone] = useState(false);
  const [moving, setMoving] = useState(false), [past, setPast] = useState<PlanSpec[]>([]), [codes, setCodes] = useState<string[]>([]);
  const load = useCallback(() => { api<PlanDoc>(`/plans-cotes/${id}`).then(setP).catch((e) => setError(errorMessage(e))); }, [id]);
  useEffect(() => { load(); }, [load]);
  const put = async (plan: PlanSpec) => { setBusy(true); setError(""); try { setP(await api<PlanDoc>(`/plans-cotes/${id}`, { method: "PUT", body: { plan } })); onChanged(); return true; } catch (e) { setError(errorMessage(e)); return false; } finally { setBusy(false); } };
  const save = async () => { if (edit && await put(edit)) { setEdit(null); toast("Plan redessiné"); } };
  const change = async (plan: PlanSpec) => { const before = p!.plan; if (await put(plan)) setPast((x) => [...x.slice(-19), before]); };
  const undo = async () => { const before = past[past.length - 1]; if (before && await put(before)) setPast((x) => x.slice(0, -1)); };
  const add = (nom: string) => { const it = LIBRARY.flatMap((g) => g.items).find((x) => x.nom === nom); if (it && p) change({ ...p.plan, objets: [...p.plan.objets, { ...NEW, nom, ...(nom === "Îlot" ? { mur: "sol", depuis: "centre" } : it.l ? { distance: gap(p, it.l, !!it.haut) } : { depuis: "centre" }) }] }); };
  const remove = async () => { setBusy(true); try { await api(`/plans-cotes/${id}`, { method: "DELETE" }); toast("Plan supprimé"); onChanged(); onClose(); } catch (e) { setError(errorMessage(e)); setGone(false); } setBusy(false); };
  const thing = (i: number, t: Partial<Thing>) => setEdit((e) => e && { ...e, objets: e.objets.map((o, k) => (k === i ? { ...o, ...t } : o)) });
  const cm = (i: number, k: "largeur" | "hauteur" | "profondeur" | "bas", label: string) => <Field label={label}><Input inputMode="numeric" placeholder="≈" value={show(edit!.objets[i][k])} onChange={(e) => thing(i, { [k]: num(e.target.value) })} /></Field>;
  return (
    <Sheet title={p?.title ?? "Plan"} subtitle={p?.client_name || undefined} onClose={onClose}
      footer={p && (moving ? <div className="flex flex-wrap items-center gap-2"><Button icon={<Check aria-hidden className="h-4 w-4" />} onClick={() => setMoving(false)}>Terminé</Button><Button variant="secondary" disabled={!past.length || busy} icon={<Undo2 aria-hidden className="h-4 w-4" />} onClick={undo}>Annuler</Button></div> : edit ? <div className="flex flex-wrap gap-2"><Button loading={busy} onClick={save}>Redessiner</Button><Button variant="ghost" disabled={busy} onClick={() => { setEdit(null); setError(""); }}>Annuler</Button></div>
        : <div className="flex flex-wrap gap-2"><Button onClick={() => { setEdit(p.plan); setCodes(p.codes); setMoving(false); }}>Corriger les mesures</Button><PdfActions pdf={p.pdf} name={p.title} size="md" /><Button variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => setGone(true)}>Supprimer</Button></div>)}>
      {error && <Alert className="mb-4">{error}</Alert>}
      {!p ? !error && <Skeleton className="h-64" /> : edit ? (
        <div className="space-y-5">
          <Field label="Titre"><Input value={edit.titre} maxLength={160} onChange={(e) => setEdit({ ...edit, titre: e.target.value })} /></Field>
          <div className="grid grid-cols-3 gap-2"><Field label="Mur, en mm"><Input inputMode="numeric" value={show(edit.longueur) || ""} onChange={(e) => setEdit({ ...edit, longueur: num(e.target.value) ?? 0 })} /></Field><Field label="Profondeur"><Input inputMode="numeric" value={show(edit.largeur)} onChange={(e) => setEdit({ ...edit, largeur: num(e.target.value) })} /></Field><Field label="Hauteur"><Input inputMode="numeric" value={show(edit.hauteur)} onChange={(e) => setEdit({ ...edit, hauteur: num(e.target.value) })} /></Field></div>
          <Checkbox checked={edit.alimentations} onChange={(e) => setEdit({ ...edit, alimentations: e.target.checked })} label="Placer les prises et l'eau d'une cuisine" description="Aux hauteurs courantes, à faire valider par l'électricien et le plombier." />
          <ul className="space-y-3">{edit.objets.map((o, i) => (
            <li key={i} className="space-y-2 rounded-card bg-sunken p-3">
              <div className="flex items-center gap-2"><Code code={codes[i] ?? "+"} /><p className="min-w-0 flex-1 truncate font-medium">{o.nom[0].toUpperCase() + o.nom.slice(1)}</p><button type="button" aria-label={`Retirer ${o.nom}`} onClick={() => { setEdit({ ...edit, objets: edit.objets.filter((_, k) => k !== i) }); setCodes(codes.filter((_, k) => k !== i)); }} className="press grid h-11 w-11 place-items-center rounded-full text-ink-muted"><X aria-hidden className="h-5 w-5" /></button></div>
              {POINTS.test(o.nom) ? <div className="grid grid-cols-2 gap-2">{cm(i, "bas", "Axe, du sol")}</div> : <div className="grid grid-cols-4 gap-2">{cm(i, "largeur", "Largeur")}{cm(i, "hauteur", "Hauteur")}{cm(i, "profondeur", "Profond.")}{cm(i, "bas", "Du sol")}</div>}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_5.5rem]"><Field label="Mur"><Select value={o.mur} onChange={(e) => thing(i, { mur: e.target.value as Thing["mur"] })}>{Object.entries(WALLS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Place"><Select value={o.depuis} onChange={(e) => thing(i, { depuis: e.target.value as Thing["depuis"] })}>{Object.entries(SIDES).filter(([k]) => o.repere || !RELATIVE.includes(k)).map(([k, v]) => <option key={k} value={k}>{v}{RELATIVE.includes(k) ? ` ${o.repere}` : ""}</option>)}</Select></Field>
                <Field label="À, en mm"><Input inputMode="numeric" disabled={o.depuis === "centre"} value={show(o.distance)} onChange={(e) => thing(i, { distance: num(e.target.value) ?? 0 })} /></Field></div>
              {o.mur === "sol" && <Field label="Du mur du fond, en mm"><Input inputMode="numeric" value={show(o.recul)} onChange={(e) => thing(i, { recul: num(e.target.value) ?? 0 })} /></Field>}
              {/^porte(?!-)/i.test(o.nom) && <div className="grid grid-cols-2 gap-2"><Field label="Charnières"><Select value={o.charnieres} onChange={(e) => thing(i, { charnieres: e.target.value as Thing["charnieres"] })}><option value="gauche">À gauche, vue de l&apos;intérieur</option><option value="droite">À droite, vue de l&apos;intérieur</option></Select></Field><Field label="S'ouvre"><Select value={o.ouvre} onChange={(e) => thing(i, { ouvre: e.target.value as Thing["ouvre"] })}><option value="interieur">Vers la pièce</option><option value="exterieur">Vers l&apos;extérieur</option></Select></Field></div>}</li>))}</ul>
        </div>
      ) : (
        <div className="space-y-5">
          {moving ? <div>
            <PlanMover key={`${p.views[0].svg}${past.length}${error}`} plan={p} busy={busy} onMove={change} />
            <div className="mt-3">
              <Select aria-label="Ajouter un élément" value="" disabled={busy} onChange={(e) => add(e.target.value)}><option value="">Ajouter un élément…</option>{LIBRARY.map((g) => <optgroup key={g.label} label={g.label}>{g.items.map((x) => <option key={x.nom} value={x.nom}>{x.nom}</option>)}</optgroup>)}</Select>
            </div>
          </div> : <div><Views views={p.views} /><Button variant="secondary" size="sm" className="mt-3" icon={<Move aria-hidden className="h-4 w-4" />} onClick={() => setMoving(true)}>Déplacer ou ajouter au doigt</Button></div>}
          {p.alerts.length > 0 && <Alert kind="info" title="À regarder"><ul className="list-disc space-y-1 pl-5">{p.alerts.map((a) => <li key={a}>{a}</li>)}</ul></Alert>}
          {(Object.keys(FAMILIES) as Family[]).filter((f) => p.legend.some((l) => l.famille === f)).map((f) => (
            <section key={f} aria-label={FAMILIES[f].label}><h3 className="text-sm font-semibold">{FAMILIES[f].label}</h3>
              <ul className="divide-y divide-line">{p.legend.filter((l) => l.famille === f).map((l) => <li key={l.code} className="flex gap-3 py-2.5"><Code code={l.code} family={f} /><span><span className="block font-medium">{l.nom}{l.taille && `, ${l.taille}`}</span><span className="text-sm text-ink-muted">{l.place}</span></span></li>)}</ul></section>))}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {p.photos.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="Photo du lieu" className="w-full rounded-card" /></a>)}
        </div>)}
      <ConfirmDialog open={gone} title="Supprimer ce plan ?" confirmLabel="Supprimer" busy={busy} onCancel={() => setGone(false)} onConfirm={remove}>Le plan et ses photos sont effacés. Vous ne pourrez pas les récupérer.</ConfirmDialog>
    </Sheet>
  );
}

/** Le repère, tel qu'il est écrit sur le plan. */
function Code({ code, family = "meuble" }: { code: string; family?: Family }) {
  return <span className="mt-0.5 grid h-7 min-w-7 shrink-0 place-items-center rounded-full bg-white px-1 text-xs font-bold ring-1 ring-black/15" style={{ color: FAMILIES[family].color }}>{code}</span>;
}
