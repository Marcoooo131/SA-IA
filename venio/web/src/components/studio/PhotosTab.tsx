"use client";
import { ArrowLeft, ArrowRight, ImagePlus, Lightbulb, Trash2 } from "lucide-react";
import { useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { Pic } from "@/components/page/Pic";
import { Button, Field, Input, Spinner, Textarea, cx, useToast } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import type { PageDesign, Photo, TeamMember } from "@/lib/page-design";
import { ANY_IDEAS, IDEAS, uploadPhoto } from "./photos";
import { Group } from "./fields";

type Set = (patch: Partial<PageDesign>, show?: string) => void;
type Editing = { photo: Photo; title: string; save: (p: Photo) => void; remove: () => void; move?: (d: -1 | 1) => void; caption?: boolean };
const max = { covers: 6, gallery: 24, pairs: 8 };

export function PhotosTab({ d, set, slug, vertical, team }: { d: PageDesign; set: Set; slug: string; vertical: string; team: (TeamMember & { visible: boolean })[] }) {
  const toast = useToast();
  const [busy, setBusy] = useState("");
  const [edit, setEdit] = useState<Editing | null>(null);
  const [half, setHalf] = useState<Photo | null>(null);      // « avant » choisi, en attente de l'« après »

  const send = async (key: string, files: FileList | null, room: number, done: (p: Photo[]) => void) => {
    const list = [...(files ?? [])].slice(0, room); if (!list.length) return;
    setBusy(key);
    const ok: Photo[] = [];
    for (const f of list) { try { ok.push({ id: await uploadPhoto(f), text: "", x: 50, y: 50 }); } catch (e) { toast(e instanceof Error && e.message === "illisible" ? `${f.name} : format non reconnu. Essayez en JPEG ou PNG.` : errorMessage(e), "error"); break; } }
    if (ok.length) done(ok);
    if ((files?.length ?? 0) > room) toast(`${room} photo${room > 1 ? "s" : ""} au maximum ici.`);
    setBusy("");
  };
  const add = (key: string, label: string, room: number, done: (p: Photo[]) => void, multiple = true, cls = "aspect-square") => room > 0 && (
    <label className={cx("relative flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-control border border-dashed border-line-strong bg-sunken/60 p-2 text-center text-xs font-medium hover:border-ink has-[:focus-visible]:outline-2", cls)}>
      {busy === key ? <Spinner /> : <ImagePlus aria-hidden className="h-6 w-6 text-ink-muted" />}{label}
      <input type="file" accept="image/*" multiple={multiple} disabled={!!busy} className="absolute inset-0 cursor-pointer opacity-0" onChange={(e) => { const f = e.target.files; void send(key, f, room, done).then(() => { e.target.value = ""; }); }} />
    </label>
  );
  const thumb = (p: Photo, onClick: () => void, key: string, cls = "aspect-square") => (
    <button key={key} type="button" onClick={onClick} aria-label={p.text ? `Régler la photo « ${p.text} »` : "Régler cette photo"} className={cx("relative overflow-hidden rounded-control border border-line hover:border-ink", cls)}>
      <Pic slug={slug} photo={p} small alt="" className="h-full w-full object-cover" />{p.text && <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1.5 py-0.5 text-left text-[11px] text-white">{p.text}</span>}
    </button>
  );
  const swap = <T,>(l: T[], i: number, k: -1 | 1) => { const out = [...l], j = i + k; if (j < 0 || j >= l.length) return l; [out[i], out[j]] = [out[j], out[i]]; return out; };
  const listed = (key: "covers" | "gallery", i: number): Editing => {
    const l = d[key];
    return { photo: l[i], title: key === "covers" ? "Photo de couverture" : "Photo de la galerie", caption: key === "gallery",
      save: (p) => set({ [key]: l.map((x, k) => (k === i ? p : x)) }, key === "covers" ? "haut" : "galerie"), remove: () => set({ [key]: l.filter((_, k) => k !== i) }), move: l.length > 1 ? (k) => set({ [key]: swap(l, i, k) }) : undefined };
  };

  return (
    <div>
      <Group title="Couverture" text={`En haut de la page. Avec plusieurs photos, elles se succèdent. ${d.covers.length} sur ${max.covers}.`}>
        <div className="grid grid-cols-3 gap-2">{d.covers.map((p, i) => thumb(p, () => setEdit(listed("covers", i)), `${i}`))}{add("covers", "Ajouter", max.covers - d.covers.length, (p) => set({ covers: [...d.covers, ...p] }, "haut"))}</div>
      </Group>
      <Group title="Le lieu et vos réalisations" text={`Votre galerie. ${d.gallery.length} sur ${max.gallery}.`}>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{d.gallery.map((p, i) => thumb(p, () => setEdit(listed("gallery", i)), `${i}`))}{add("gallery", "Ajouter", max.gallery - d.gallery.length, (p) => set({ gallery: [...d.gallery, ...p] }, "galerie"))}</div>
      </Group>
      <Group title="Avant / après" text="Le client fait glisser pour comparer. Demandez l'accord de la personne photographiée.">
        <ul className="space-y-2">{d.before_after.map((x, i) => {
          const upd = (patch: Partial<typeof x>) => set({ before_after: d.before_after.map((y, k) => (k === i ? { ...y, ...patch } : y)) }, "avant_apres");
          return (
            <li key={i} className="flex items-center gap-2 rounded-control border border-line p-2">
              {thumb(x.before, () => setEdit({ photo: x.before, title: "Avant", save: (p) => upd({ before: p }), remove: () => set({ before_after: d.before_after.filter((_, k) => k !== i) }) }), "a", "h-16 w-14 shrink-0")}
              {thumb(x.after, () => setEdit({ photo: x.after, title: "Après", save: (p) => upd({ after: p }), remove: () => set({ before_after: d.before_after.filter((_, k) => k !== i) }) }), "b", "h-16 w-14 shrink-0")}
              <Input aria-label="Légende" maxLength={120} placeholder="Balayage caramel" value={x.text ?? ""} onChange={(e) => upd({ text: e.target.value })} />
              <button type="button" aria-label="Retirer cet avant / après" onClick={() => set({ before_after: d.before_after.filter((_, k) => k !== i) })} className="shrink-0 rounded-control p-2 text-ink-muted hover:text-danger"><Trash2 className="h-4 w-4" /></button>
            </li>); })}</ul>
        {d.before_after.length < max.pairs && (
          <div className="flex items-center gap-2">
            {half ? <div className="relative h-24 w-20 overflow-hidden rounded-control border border-ink"><Pic slug={slug} photo={half} small alt="Avant" className="h-full w-full object-cover" /></div> : add("avant", "1. Avant", 1, ([p]) => setHalf(p), false, "h-24 w-20")}
            {half ? add("apres", "2. Après", 1, ([p]) => { set({ before_after: [...d.before_after, { before: half, after: p, text: "" }] }, "avant_apres"); setHalf(null); }, false, "h-24 w-20") : <span className="grid h-24 w-20 place-items-center rounded-control border border-dashed border-line text-center text-xs text-ink-subtle">2. Après</span>}
            <p className="flex-1 text-sm text-ink-muted">{half ? "Choisissez maintenant la photo « après »." : "Même angle et même lumière : l'effet est bien plus fort."}</p>
          </div>)}
      </Group>
      <Group title="L'équipe" text="Portrait et spécialité de chacun. Les portraits s'affichent aussi quand le client choisit la personne.">
        <ul className="space-y-3">{team.map((m) => {
          const c = d.team[m.id] ?? {}, upd = (patch: Partial<typeof c>) => set({ team: { ...d.team, [m.id]: { ...c, ...patch } } }, "equipe");
          return (
            <li key={m.id} className={cx("flex gap-3", !m.visible && "opacity-60")}>
              {c.photo ? thumb(c.photo, () => setEdit({ photo: c.photo!, title: m.name, save: (p) => upd({ photo: p }), remove: () => upd({ photo: null }) }), "p", "h-24 w-20 shrink-0") : add(`t${m.id}`, "Portrait", 1, ([p]) => upd({ photo: p }), false, "h-24 w-20 shrink-0")}
              <div className="min-w-0 flex-1 space-y-1.5"><p className="text-sm font-medium">{m.name}{m.job_title && <span className="font-normal text-ink-muted">, {m.job_title}</span>}</p>
                {m.visible ? <Textarea aria-label={`Présentation de ${m.name}`} rows={2} maxLength={240} placeholder="Sa spécialité, en une phrase" value={c.text ?? ""} onChange={(e) => upd({ text: e.target.value })} /> : <p className="text-sm text-ink-muted">Masqué aux clients dans sa fiche employé.</p>}</div>
            </li>); })}</ul>
        <p className="text-xs text-ink-muted">Publiez un portrait seulement avec l&apos;accord de la personne. Pour ajouter quelqu&apos;un : rubrique Employés.</p>
      </Group>
      <Group title="Quelles photos prendre ?">
        <ul className="space-y-2 text-sm">{(IDEAS[vertical] ?? ANY_IDEAS).map((x) => <li key={x} className="flex gap-2"><Lightbulb aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-signal-strong" />{x}</li>)}</ul>
        <p className="text-sm text-ink-muted">Un téléphone suffit : lumière du jour, objectif propre, et on range avant. Utilisez uniquement vos propres photos.</p>
      </Group>
      {edit && <PhotoSheet slug={slug} e={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

/** Réglage d'une photo : on touche ce qui doit rester visible, quel que soit le recadrage. */
function PhotoSheet({ slug, e, onClose }: { slug: string; e: Editing; onClose: () => void }) {
  const [p, setP] = useState(e.photo);
  return (
    <Sheet title={e.title} onClose={onClose} footer={<Button className="w-full" onClick={() => { e.save(p); onClose(); }}>Valider</Button>}>
      <div className="space-y-4">
        <p className="text-sm text-ink-muted">Touchez l&apos;endroit le plus important : il restera toujours visible.</p>
        <button type="button" aria-label="Choisir le point important de la photo" className="relative block w-full cursor-crosshair overflow-hidden rounded-card" onClick={(ev) => { const r = ev.currentTarget.getBoundingClientRect(); setP({ ...p, x: Math.round(((ev.clientX - r.left) / r.width) * 100), y: Math.round(((ev.clientY - r.top) / r.height) * 100) }); }}>
          <Pic slug={slug} photo={p} alt="" className="w-full" /><span aria-hidden className="pointer-events-none absolute h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow-[0_0_0_2px_rgb(0_0_0/.55)]" style={{ left: `${p.x ?? 50}%`, top: `${p.y ?? 50}%` }} />
        </button>
        {e.caption && <Field label="Légende (facultatif)"><Input maxLength={120} value={p.text ?? ""} onChange={(ev) => setP({ ...p, text: ev.target.value })} placeholder="Le salon, rue Faidherbe" /></Field>}
        <div className="flex flex-wrap gap-2">
          {e.move && <><Button size="sm" variant="secondary" icon={<ArrowLeft className="h-4 w-4" />} onClick={() => { e.move!(-1); onClose(); }}>Avancer</Button><Button size="sm" variant="secondary" icon={<ArrowRight className="h-4 w-4" />} onClick={() => { e.move!(1); onClose(); }}>Reculer</Button></>}
          <Button size="sm" variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => { e.remove(); onClose(); }}>Retirer</Button>
        </div>
      </div>
    </Sheet>
  );
}
