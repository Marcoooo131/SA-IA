"use client";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button, Field, Input, Select, Textarea, Toggle, cx } from "@/components/ui";
import { BLOCKS, type Block, type BlockKind, HEADS, LISTS, type PageDesign, type Photo, type SectionKey, TONES, WIDES, blockOf, labelOf } from "@/lib/page-design";
import { Pic } from "@/components/page/Pic";
import { Group, Pick } from "./fields";

const MAX_BLOCKS = 8;
const options = <K extends string>(o: Record<K, string>) => (Object.keys(o) as K[]).map((value) => ({ value, label: o[value] }));

export function SectionsTab({ d, set, slug, open, setOpen, filled }: { d: PageDesign; set: (patch: Partial<PageDesign>, show?: string) => void; slug: string; open: SectionKey | null; setOpen: (k: SectionKey | null) => void; filled: (k: SectionKey) => boolean }) {
  const list = useRef<HTMLUListElement>(null);
  const upd = (i: number, patch: Partial<(typeof d.sections)[number]>) => set({ sections: d.sections.map((s, k) => (k === i ? { ...s, ...patch } : s)) }, d.sections[i].key);
  const move = (i: number, k: number) => { const l = [...d.sections]; [l[i], l[i + k]] = [l[i + k], l[i]]; set({ sections: l }, l[i + k].key); };
  const link = (k: keyof PageDesign["links"]) => ({ value: d.links[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ links: { ...d.links, [k]: e.target.value } }) });
  // Rubrique touchée dans l'aperçu : sa ligne vient sous les yeux.
  useEffect(() => { if (open) list.current?.querySelector(`[data-ligne="${open}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [open]);
  const add = (kind: BlockKind) => {
    const used = new Set(d.blocks.map((b) => b.id)); let n = 1; while (used.has(`b${n}`)) n++;
    const id = `b${n}`, key: SectionKey = `bloc_${id}`, at = Math.max(1, d.sections.findIndex((s) => s.key === "reservation") + 1);
    set({ blocks: [...d.blocks, { id, kind, text: "", items: kind === "etapes" || kind === "atouts" ? [{ t: "", d: "" }, { t: "", d: "" }] : [], photo: kind === "photo" ? d.gallery[0] ?? d.covers[0] ?? null : null }], sections: [...d.sections.slice(0, at), { key, on: true, title: "" }, ...d.sections.slice(at)] }, key);
    setOpen(key);
  };
  const drop = (key: SectionKey) => { set({ blocks: d.blocks.filter((b) => `bloc_${b.id}` !== key), sections: d.sections.filter((s) => s.key !== key) }); setOpen(null); };
  return (
    <div>
      <Group title="Rubriques" text="Choisissez ce qui s'affiche et dans quel ordre. Une rubrique vide n'apparaît jamais aux clients.">
        <ul ref={list} className="divide-y divide-line rounded-control border border-line bg-surface">{d.sections.map((s, i) => { const m = labelOf(d, s.key), fixed = s.key === "reservation", empty = !filled(s.key), block = blockOf(d, s.key), on = open === s.key; return (
          <li key={s.key} data-ligne={s.key} className="px-3 py-2.5">
            <div className="flex items-center gap-1">
              <button type="button" className="min-w-0 flex-1 py-1 text-left" aria-expanded={on} onClick={() => setOpen(on ? null : s.key)}><span className="block text-sm font-medium">{s.title || m.label}</span><span className={cx("block truncate text-xs", empty && s.on ? "text-warning" : "text-ink-muted")}>{empty && s.on ? "Vide pour l'instant : pas affichée" : m.text}</span></button>
              <button type="button" aria-label={`Monter ${m.label}`} disabled={i === 0} onClick={() => move(i, -1)} className="rounded-control p-2 text-ink-muted hover:bg-sunken disabled:opacity-25"><ChevronUp className="h-5 w-5" /></button>
              <button type="button" aria-label={`Descendre ${m.label}`} disabled={i === d.sections.length - 1} onClick={() => move(i, 1)} className="rounded-control p-2 text-ink-muted hover:bg-sunken disabled:opacity-25"><ChevronDown className="h-5 w-5" /></button>
              <span className="ml-1"><Toggle checked={s.on || fixed} label={`Afficher ${m.label}`} disabled={fixed} onChange={(v) => upd(i, { on: v })} /></span>
            </div>
            {on && <div className="space-y-3 pb-2 pt-1">
              {fixed ? <p className="text-sm text-ink-muted">La réservation reste toujours affichée.</p> : <Field label="Titre affiché"><Input maxLength={60} placeholder={m.title} value={s.title ?? ""} onChange={(e) => upd(i, { title: e.target.value })} /></Field>}
              {block && <BlockEditor b={block} slug={slug} photos={[...d.covers, ...d.gallery]} onChange={(patch) => set({ blocks: d.blocks.map((b) => (b.id === block.id ? { ...b, ...patch } : b)) }, s.key)} />}
              {d.template === "libre" && <>
                <Field label="Fond de la rubrique"><Select value={s.tone ?? "fond"} onChange={(e) => upd(i, { tone: e.target.value as keyof typeof TONES })}>{options(TONES).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
                {!fixed && s.key !== "avis" && <div className="grid grid-cols-2 gap-3">
                  <Field label="Place du titre"><Select value={s.head ?? "haut"} onChange={(e) => upd(i, { head: e.target.value as keyof typeof HEADS })}>{options(HEADS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
                  <Field label="Largeur"><Select value={s.wide ?? "normal"} onChange={(e) => upd(i, { wide: e.target.value as keyof typeof WIDES })}>{options(WIDES).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field></div>}
                {s.key === "prestations" && <Field label="Présentation des prestations"><Select value={s.list ?? "menu"} onChange={(e) => upd(i, { list: e.target.value as keyof typeof LISTS })}>{options(LISTS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>}
              </>}
              {block && <Button size="sm" variant="secondary" icon={<Trash2 className="h-4 w-4" />} onClick={() => drop(s.key)}>Supprimer ce bloc</Button>}
            </div>}
          </li>); })}</ul>
      </Group>
      {d.blocks.length < MAX_BLOCKS && <Group title="Ajouter un bloc" text="Il se place après la réservation. Déplacez-le ensuite avec les flèches.">
        <div className="grid grid-cols-2 gap-2">{(Object.keys(BLOCKS) as BlockKind[]).map((k) => <button key={k} type="button" onClick={() => add(k)} className="flex min-h-11 gap-2 rounded-control border border-line-strong bg-surface p-2.5 text-left text-sm hover:border-ink/50"><Plus aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" /><span><span className="block font-medium">{BLOCKS[k].label}</span><span className="block text-xs text-ink-muted">{BLOCKS[k].text}</span></span></button>)}</div>
      </Group>}
      <Group title="Vos réseaux">
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Instagram"><Input placeholder="@votre.salon" {...link("instagram")} /></Field><Field label="TikTok"><Input placeholder="@votre.salon" {...link("tiktok")} /></Field><Field label="Facebook"><Input placeholder="facebook.com/votre.salon" {...link("facebook")} /></Field><Field label="Site internet"><Input placeholder="votre-site.fr" {...link("site")} /></Field></div>
      </Group>
    </div>
  );
}

function BlockEditor({ b, slug, photos, onChange }: { b: Block; slug: string; photos: Photo[]; onChange: (patch: Partial<Block>) => void }) {
  const items = b.kind === "etapes" || b.kind === "atouts", one = (i: number, patch: Partial<Block["items"][number]>) => onChange({ items: b.items.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  return (
    <div className="space-y-3">
      <Field label={b.kind === "citation" ? "Votre phrase" : "Texte"}><Textarea rows={b.kind === "texte" ? 5 : 3} maxLength={900} value={b.text} onChange={(e) => onChange({ text: e.target.value })} /></Field>
      {items && b.items.map((x, i) => (
        <div key={i} className="space-y-2 rounded-control border border-line p-3"><div className="flex gap-2"><Input aria-label={`Titre ${i + 1}`} maxLength={60} placeholder="Titre" value={x.t} onChange={(e) => one(i, { t: e.target.value })} /><button type="button" aria-label={`Supprimer l'élément ${i + 1}`} className="shrink-0 rounded-control p-2 text-ink-muted hover:text-danger" onClick={() => onChange({ items: b.items.filter((_, k) => k !== i) })}><Trash2 className="h-4 w-4" /></button></div>
          <Input aria-label={`Détail ${i + 1}`} maxLength={200} placeholder="Détail (facultatif)" value={x.d} onChange={(e) => one(i, { d: e.target.value })} /></div>))}
      {items && b.items.length < 6 && <Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => onChange({ items: [...b.items, { t: "", d: "" }] })}>Ajouter un élément</Button>}
      {b.kind === "photo" && (photos.length ? <Pick label="Photo du bloc" value={b.photo?.id ?? ""} onChange={(id) => onChange({ photo: photos.find((p) => p.id === id) ?? null })} items={photos.map((p, i) => ({ value: p.id, label: p.text || `Photo ${i + 1}`, visual: <Pic slug={slug} photo={p} small alt="" className="mb-2 aspect-square w-full rounded-control object-cover" /> }))} />
        : <p className="text-sm text-ink-muted">Ajoutez d&apos;abord une photo dans l&apos;onglet Photos.</p>)}
    </div>
  );
}
