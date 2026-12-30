"use client";
import { Plus, Trash2 } from "lucide-react";
import { Button, Field, Input, Textarea } from "@/components/ui";
import type { Draft } from "./CreateTab";
import { Group } from "./fields";

/** Tous les textes de la page au même endroit : en-tête, présentation, annonce, questions. */
export function TextsTab({ d, set }: { d: Draft; set: (patch: Partial<Draft>, show?: string) => void }) {
  return (
    <div>
      <Group title="En-tête">
        <Field label="Phrase d'accueil"><Textarea rows={2} maxLength={120} placeholder="Coiffure femme, homme et enfant" value={d.tagline} onChange={(e) => set({ tagline: e.target.value }, "haut")} /></Field>
        {d.template === "libre" && <Field label="Au-dessus du nom" hint="Vide : votre métier et votre ville."><Input maxLength={60} value={d.hero.over} onChange={(e) => set({ hero: { ...d.hero, over: e.target.value } }, "haut")} /></Field>}
        <Field label="Texte du bouton de réservation"><Input maxLength={28} placeholder="Prendre rendez-vous" value={d.cta} onChange={(e) => set({ cta: e.target.value }, "haut")} /></Field>
      </Group>
      <Group title="Présentation" text="Qui vous êtes, votre façon de travailler. Deux à cinq phrases suffisent.">
        <Textarea aria-label="Présentation" rows={6} maxLength={1500} value={d.description} onChange={(e) => set({ description: e.target.value }, "presentation")} />
      </Group>
      <Group title="Annonce">
        <Field label="Annonce en haut de la page (facultatif)" hint="Fermeture, nouveauté, ouverture exceptionnelle…"><Input maxLength={160} placeholder="Ouvert exceptionnellement le 24 décembre" value={d.notice} onChange={(e) => set({ notice: e.target.value }, "haut")} /></Field>
        {d.notice && <Field label="La retirer automatiquement après le"><Input type="date" value={d.notice_until} onChange={(e) => set({ notice_until: e.target.value })} /></Field>}
      </Group>
      <Group title="Questions fréquentes" text="Elles évitent des appels : parking, moyens de paiement, retard, annulation…">
        {d.questions.map((x, i) => { const u = (patch: Partial<typeof x>) => set({ questions: d.questions.map((y, k) => (k === i ? { ...y, ...patch } : y)) }, "questions"); return (
          <div key={i} className="space-y-2 rounded-control border border-line p-3"><div className="flex gap-2"><Input aria-label="Question" maxLength={140} placeholder="Où se garer ?" value={x.q} onChange={(e) => u({ q: e.target.value })} /><button type="button" aria-label="Supprimer cette question" className="shrink-0 rounded-control p-2 text-ink-muted hover:text-danger" onClick={() => set({ questions: d.questions.filter((_, k) => k !== i) })}><Trash2 className="h-4 w-4" /></button></div>
            <Textarea aria-label="Réponse" rows={2} maxLength={800} placeholder="Parking gratuit à 50 m, rue des Écoles." value={x.a} onChange={(e) => u({ a: e.target.value })} /></div>); })}
        {d.questions.length < 10 && <Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => set({ questions: [...d.questions, { q: "", a: "" }] })}>Ajouter une question</Button>}
      </Group>
    </div>
  );
}
