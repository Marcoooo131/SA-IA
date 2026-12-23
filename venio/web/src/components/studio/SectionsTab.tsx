"use client";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, Field, Input, Textarea, cx } from "@/components/ui";
import { type PageDesign, SECTION_LABELS, type SectionKey } from "@/lib/page-design";
import { Group } from "./fields";

export function SectionsTab({ d, set, filled }: { d: PageDesign; set: (patch: Partial<PageDesign>, show?: string) => void; filled: (k: SectionKey) => boolean }) {
  const [open, setOpen] = useState<SectionKey | null>(null);
  const upd = (i: number, patch: Partial<(typeof d.sections)[number]>) => set({ sections: d.sections.map((s, k) => (k === i ? { ...s, ...patch } : s)) }, d.sections[i].key);
  const move = (i: number, k: number) => { const l = [...d.sections]; [l[i], l[i + k]] = [l[i + k], l[i]]; set({ sections: l }, l[i + k].key); };
  const link = (k: keyof PageDesign["links"]) => ({ value: d.links[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ links: { ...d.links, [k]: e.target.value } }) });
  return (
    <div>
      <Group title="Rubriques" text="Choisissez ce qui s'affiche et dans quel ordre. Une rubrique vide n'apparaît jamais aux clients.">
        <ul className="divide-y divide-line rounded-control border border-line bg-surface">{d.sections.map((s, i) => { const m = SECTION_LABELS[s.key], fixed = s.key === "reservation", empty = !filled(s.key); return (
          <li key={s.key} className="px-3 py-2.5">
            <div className="flex items-center gap-1">
              <button type="button" className="min-w-0 flex-1 py-1 text-left" aria-expanded={open === s.key} onClick={() => setOpen(open === s.key ? null : s.key)}><span className="block text-sm font-medium">{s.title || m.label}</span><span className={cx("block text-xs", empty && s.on ? "text-warning" : "text-ink-muted")}>{empty && s.on ? "Vide pour l'instant : pas affichée" : m.text}</span></button>
              <button type="button" aria-label={`Monter ${m.label}`} disabled={i === 0} onClick={() => move(i, -1)} className="rounded-control p-2 text-ink-muted hover:bg-sunken disabled:opacity-25"><ChevronUp className="h-5 w-5" /></button>
              <button type="button" aria-label={`Descendre ${m.label}`} disabled={i === d.sections.length - 1} onClick={() => move(i, 1)} className="rounded-control p-2 text-ink-muted hover:bg-sunken disabled:opacity-25"><ChevronDown className="h-5 w-5" /></button>
              <button type="button" role="switch" aria-checked={s.on || fixed} aria-label={`Afficher ${m.label}`} disabled={fixed} onClick={() => upd(i, { on: !s.on })} className={cx("relative ml-1 h-6 w-11 shrink-0 rounded-full disabled:opacity-40", s.on || fixed ? "bg-ink" : "bg-line-strong")}><span className={cx("absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform", (s.on || fixed) && "translate-x-5")} /></button>
            </div>
            {open === s.key && (fixed ? <p className="pb-2 text-sm text-ink-muted">La réservation reste toujours affichée.</p> : <div className="pb-2 pt-1"><Field label="Titre affiché"><Input maxLength={60} placeholder={m.title} value={s.title ?? ""} onChange={(e) => upd(i, { title: e.target.value })} /></Field>{s.key === "presentation" && <p className="mt-2 text-sm text-ink-muted">Le texte se modifie dans <Link className="underline" href="/app/ma-page">Ma page</Link>, étape Infos pratiques.</p>}</div>)}
          </li>); })}</ul>
      </Group>
      <Group title="Bouton et annonce">
        <Field label="Texte du bouton de réservation"><Input maxLength={28} placeholder="Prendre rendez-vous" value={d.cta} onChange={(e) => set({ cta: e.target.value }, "haut")} /></Field>
        <Field label="Annonce en haut de la page (facultatif)" hint="Fermeture, nouveauté, ouverture exceptionnelle…"><Input maxLength={160} placeholder="Ouvert exceptionnellement le 24 décembre" value={d.notice} onChange={(e) => set({ notice: e.target.value }, "haut")} /></Field>
        {d.notice && <Field label="La retirer automatiquement après le"><Input type="date" value={d.notice_until} onChange={(e) => set({ notice_until: e.target.value })} /></Field>}
      </Group>
      <Group title="Questions fréquentes" text="Elles évitent des appels : parking, moyens de paiement, retard, annulation…">
        {d.questions.map((x, i) => { const u = (patch: Partial<typeof x>) => set({ questions: d.questions.map((y, k) => (k === i ? { ...y, ...patch } : y)) }, "questions"); return (
          <div key={i} className="space-y-2 rounded-control border border-line p-3"><div className="flex gap-2"><Input aria-label="Question" maxLength={140} placeholder="Où se garer ?" value={x.q} onChange={(e) => u({ q: e.target.value })} /><button type="button" aria-label="Supprimer cette question" className="shrink-0 rounded-control p-2 text-ink-muted hover:text-danger" onClick={() => set({ questions: d.questions.filter((_, k) => k !== i) })}><Trash2 className="h-4 w-4" /></button></div>
            <Textarea aria-label="Réponse" rows={2} maxLength={800} placeholder="Parking gratuit à 50 m, rue des Écoles." value={x.a} onChange={(e) => u({ a: e.target.value })} /></div>); })}
        {d.questions.length < 10 && <Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => set({ questions: [...d.questions, { q: "", a: "" }] })}>Ajouter une question</Button>}
      </Group>
      <Group title="Vos réseaux">
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Instagram"><Input placeholder="@votre.salon" {...link("instagram")} /></Field><Field label="TikTok"><Input placeholder="@votre.salon" {...link("tiktok")} /></Field><Field label="Facebook"><Input placeholder="facebook.com/votre.salon" {...link("facebook")} /></Field><Field label="Site internet"><Input placeholder="votre-site.fr" {...link("site")} /></Field></div>
      </Group>
    </div>
  );
}
