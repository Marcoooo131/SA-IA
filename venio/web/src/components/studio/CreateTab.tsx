"use client";
// « Créer » : une phrase, et Veanio compose la page. Le résultat s'affiche dans l'aperçu ; rien n'est en ligne avant « Enregistrer ».
import { ArrowRight, Check, Circle, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button, Textarea, Toggle } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import type { PageDesign } from "@/lib/page-design";
import { fromWords } from "@/lib/page-words";
import { LANGUE } from "@/langues/langue";
import { Group } from "./fields";

export type Draft = PageDesign & { tagline: string; description: string };
type Made = { design: PageDesign | null; tagline?: string; description?: string; idea?: string; steps?: string[]; dropped?: number; ai: { name: string; place: string } | null; why: string | null };
type Done = { idea: string; steps: string[]; dropped: number; ai: boolean; why: string | null; wrote: boolean };

const IDEAS = ["Sombre et élégant", "Clair et minimal", "Chaleureux, couleurs terre", "Pop et joyeux", "Comme une vitrine la nuit"];
const WHY: Record<string, string> = {
  accord: "Composée avec les règles de Veanio, sans IA. Autorisez l'IA dans les réglages de l'assistant pour des pages et des textes vraiment sur mesure.",
  limite: "La limite d'IA du mois est atteinte : cette page est composée avec les règles de Veanio.",
  panne: "L'IA ne répond pas pour le moment : cette page est composée avec les règles de Veanio.",
};

export function CreateTab({ d, vertical, first, missing, onMade, onGo }: { d: Draft; vertical: string; first: string | null; missing: { label: string; tab: string; href?: string }[]; onMade: (d: Partial<Draft>) => void; onGo: (tab: string) => void }) {
  const [wish, setWish] = useState(first ?? ""), [texts, setTexts] = useState(true), [busy, setBusy] = useState(false), [done, setDone] = useState<Done | null>(null);
  const started = useRef(false), box = useRef<HTMLDivElement>(null);

  const create = async (words: string) => {
    if (busy) return;
    setBusy(true); setDone(null);
    const { tagline, description, ...design } = d;
    let r: Made;
    try { r = await api<Made>("/settings/page/create", { method: "POST", body: { wish: words, design, tagline, description, texts } }); }
    catch (e) { r = { design: null, ai: null, why: e instanceof ApiError && e.status === 429 ? "limite" : "panne" }; }
    if (r.design) {
      onMade({ ...r.design, ...(r.tagline ? { tagline: r.tagline } : {}), ...(r.description ? { description: r.description } : {}) });
      setDone({ idea: r.idea ?? "", steps: r.steps ?? [], dropped: r.dropped ?? 0, ai: true, why: null, wrote: !!(r.tagline || r.description || r.design.blocks.length) });
    } else {
      const own = fromWords(words, vertical, design, Math.floor(Math.random() * 2_000_000_000) + 1, texts);
      onMade(own.design);
      setDone({ idea: "", steps: own.steps, dropped: 0, ai: false, why: r.why, wrote: false });
    }
    setBusy(false);
  };
  // Demandée à l'assistant (« crée ma page, sombre et chic ») : la composition démarre toute seule.
  useEffect(() => { if (first === null || started.current) return; started.current = true; create(first); });
  useEffect(() => { if (done) box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [done]);

  return (
    <div>
      <Group title="Décrivez votre page" text={"Une ambiance, des couleurs, une idée. Ou rien du tout\u00a0: Veanio décide."}>
        <Textarea aria-label="Ce que vous voulez" rows={3} maxLength={600} placeholder="Une page douce, avec mon nom en très grand et mes prestations tout de suite." value={wish} onChange={(e) => setWish(e.target.value)} />
        <div className="flex flex-wrap gap-2">{IDEAS.map((x) => <button key={x} type="button" disabled={busy} onClick={() => setWish(x)} className="press min-h-9 rounded-full border border-line-strong bg-surface px-3.5 text-sm font-medium">{x}</button>)}</div>
        <div className="flex items-center justify-between gap-4 text-sm"><span>Veanio propose aussi les textes</span><Toggle checked={texts} label="Veanio propose aussi les textes" onChange={setTexts} /></div>
        <Button className="w-full" loading={busy} icon={<Sparkles className="h-4 w-4" />} onClick={() => create(wish)}>{busy ? "Veanio compose…" : wish.trim() ? "Créer ma page" : "Laisser faire Veanio"}</Button>
        <p className="text-sm text-ink-muted">Vos photos restent. Rien n&apos;est en ligne avant « Enregistrer ».</p>
      </Group>
      <div ref={box} aria-live="polite">{done && (
        <Group title={done.idea || "Voici votre page"}>
          {done.steps.length > 0 && <ul className="space-y-2 text-sm">{done.steps.map((s) => <li key={s} className="flex gap-2"><Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-signal-strong" />{s}</li>)}</ul>}
          {done.wrote && <p className="text-sm text-ink-muted">Relisez les textes avant d&apos;enregistrer : ce sont vos clients qui les liront. <button type="button" className="font-medium text-ink underline" onClick={() => onGo("textes")}>Voir les textes</button></p>}
          {done.dropped > 0 && <p className="text-sm text-ink-muted">J&apos;ai retiré ce que je ne pouvais pas vérifier (chiffres, diplômes, promesses). Ajoutez-le vous-même si c&apos;est vrai.</p>}
          {done.why && WHY[done.why] && (done.why !== "accord" || LANGUE === "fr") && <p className="text-sm text-ink-muted">{WHY[done.why]}{done.why === "accord" && <> <Link className="font-medium text-ink underline" href="/app/assistant?reglages=1">Ouvrir les réglages</Link></>}</p>}
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => create(wish)}>Une autre proposition</Button>
        </Group>)}</div>
      {missing.length > 0 && (
        <Group title="Pour une page complète" text="Ce que vos clients aimeraient encore trouver.">
          <ul className="divide-y divide-line rounded-control border border-line bg-surface">{missing.map((m) => { const inner = <><Circle aria-hidden className="h-4 w-4 shrink-0 text-ink-subtle" /><span className="flex-1">{m.label}</span><ArrowRight aria-hidden className="h-4 w-4 text-ink-muted" /></>, cls = "flex min-h-12 w-full items-center gap-3 px-3 text-left text-sm hover:bg-sunken";
            return <li key={m.label}>{m.href ? <Link href={m.href} className={cls}>{inner}</Link> : <button type="button" className={cls} onClick={() => onGo(m.tab)}>{inner}</button>}</li>; })}</ul>
        </Group>)}
    </div>
  );
}
