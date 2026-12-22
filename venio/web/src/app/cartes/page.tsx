"use client";
// « Mes cartes » : toutes les cartes de fidélité ouvertes sur ce téléphone, celles qui ont une récompense en premier.
import { ChevronRight, Gift, Plus, Trash2, WalletCards } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { CardFlat } from "@/components/loyalty/LoyaltyCard";
import { progress, progressText, type PublicCard } from "@/components/loyalty/model";
import { readCode, removeCard, saveCard, savedCards, type SavedCard } from "@/components/loyalty/myCards";
import { QrScanner } from "@/components/loyalty/QrScanner";
import { Button, ConfirmDialog, Field, Input, Logo, Modal, Spinner } from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";
import { withBase } from "@/lib/routes";

export default function MyCards() {
  const [cards, setCards] = useState<SavedCard[] | null>(null);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [drop, setDrop] = useState<SavedCard | null>(null);
  useEffect(() => {
    const list = savedCards(); setCards(list);
    // Actualisation en arrière-plan : les cartes connues s'affichent tout de suite.
    Promise.all(list.slice(0, 20).map(async (c) => {
      try { saveCard(c.token, await api<PublicCard>(`/public/loyalty/${encodeURIComponent(c.token)}`)); }
      catch (e) { if (e instanceof ApiError && e.status === 404) removeCard(c.token); }
    })).then(() => setCards(savedCards()));
  }, []);
  const shown = useMemo(() => (cards ?? []).filter((c) => c.view.business.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => Number(progress(b.view.program, b.view.card).ready) - Number(progress(a.view.program, a.view.card).ready)
      || (b.view.card.last_visit_at ?? b.added_at).localeCompare(a.view.card.last_visit_at ?? a.added_at)), [cards, q]);
  const add = async (value: string): Promise<string | void> => {
    const r = readCode(value);
    if (!r) return "Ce code n'est pas une carte de fidélité Veanio.";
    if ("join" in r) { window.location.href = withBase(`/fidelite/inscription?slug=${encodeURIComponent(r.join)}`); return; }
    try { saveCard(r.token, await api<PublicCard>(`/public/loyalty/${encodeURIComponent(r.token)}`)); window.location.href = withBase(`/fidelite?c=${encodeURIComponent(r.token)}`); }
    catch (e) { return errorMessage(e); }
  };
  if (!cards) return <main className="grid min-h-screen place-items-center"><Spinner label="Chargement de vos cartes…" /></main>;
  return (
    <main className="mx-auto max-w-md px-5 pb-10 pt-5">
      <div className="mb-5 flex items-center justify-between"><Logo />
        {cards.length > 0 && <Button variant="secondary" icon={<Plus aria-hidden className="h-4 w-4" />} className="h-11!" onClick={() => setAdding(true)}>Ajouter</Button>}</div>
      <h1 className="text-2xl font-semibold tracking-tight text-ink">Mes cartes</h1>
      {cards.length === 0 ? (
        <div className="mt-8 text-center">
          <WalletCards aria-hidden className="mx-auto h-12 w-12 text-ink-subtle" strokeWidth={1.4} />
          <p className="mt-4 text-lg font-medium text-ink">Aucune carte sur ce téléphone</p>
          <p className="mx-auto mt-1 max-w-xs text-ink-muted">Scannez le QR code affiché chez votre commerçant, ou celui d&apos;une carte que vous avez déjà.</p>
          <Button size="lg" className="mt-5 w-full" icon={<Plus aria-hidden className="h-5 w-5" />} onClick={() => setAdding(true)}>Ajouter une carte</Button>
        </div>
      ) : (
        <>
          {cards.length > 5 && <Input className="mt-4" type="search" aria-label="Chercher un commerce" placeholder="Chercher un commerce" value={q} onChange={(e) => setQ(e.target.value)} />}
          <ul className="mt-5 space-y-7">
            {shown.map((c) => { const { view: v } = c, ready = progress(v.program, v.card).ready && v.program.mode === "tampons"; return (
              <li key={c.token}>
                <a href={withBase(`/fidelite?c=${encodeURIComponent(c.token)}`)} aria-label={`Ouvrir la carte ${v.business.name}`} className="block rounded-[1.4rem] shadow-float transition-transform duration-150 active:scale-[.985]"><CardFlat business={v.business} program={v.program} card={v.card} /></a>
                <div className="mt-2.5 flex items-center gap-2">
                  <p className="flex min-w-0 flex-1 items-center gap-2 text-sm text-ink">{ready && <Gift aria-hidden className="h-4 w-4 shrink-0 text-signal-strong" />}<span className={ready ? "font-semibold" : ""}>{progressText(v.program, v.card)}</span></p>
                  <button type="button" aria-label={`Retirer la carte ${v.business.name} de ce téléphone`} onClick={() => setDrop(c)} className="grid h-11 w-11 shrink-0 place-items-center rounded-control text-ink-subtle"><Trash2 aria-hidden className="h-4 w-4" /></button>
                </div>
              </li>); })}
            {shown.length === 0 && <li className="text-sm text-ink-muted">Aucun commerce ne correspond à « {q} ».</li>}
          </ul>
          <p className="mt-8 text-center text-xs text-ink-muted">Cette liste est gardée uniquement sur ce téléphone.</p>
        </>
      )}
      <Modal open={adding} onClose={() => { setAdding(false); setError(""); }} title="Ajouter une carte" size="sm">
        {adding && <div className="space-y-5">
          <QrScanner onCode={add} hint="Visez le QR code de la boutique ou de votre carte." />
          <form className="space-y-2" onSubmit={async (e) => { e.preventDefault(); setError((await add(link)) || ""); }}>
            <Field label="Ou collez le lien reçu par SMS ou email" error={error}><Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://veanio.fr/fidelite?c=…" inputMode="url" /></Field>
            <Button type="submit" variant="secondary" className="h-11! w-full" disabled={!link.trim()}>Ajouter<ChevronRight aria-hidden className="h-4 w-4" /></Button>
          </form>
        </div>}
      </Modal>
      <ConfirmDialog open={!!drop} onCancel={() => setDrop(null)} title="Retirer cette carte ?" confirmLabel="Retirer"
        onConfirm={() => { if (drop) { removeCard(drop.token); setCards(savedCards()); } setDrop(null); }}>
        La carte {drop?.view.business.name} disparaît de ce téléphone. Vos avantages sont conservés : rouvrez son lien pour la retrouver.
      </ConfirmDialog>
    </main>
  );
}
