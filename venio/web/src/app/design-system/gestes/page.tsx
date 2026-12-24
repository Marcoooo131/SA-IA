"use client";
// Les dix gestes des boutons, à essayer un par un. Rien n'est envoyé ni supprimé ici.
import { useRef, useState, type ReactNode } from "react";
import { PageSkeleton, Pills } from "@/components/motion";
import { HoldButton, LiquidHeart, OpenSearch, useFollow } from "@/components/motion/gestes";
import { Cta } from "@/components/site/Cta";
import { Button, Logo, Toggle } from "@/components/ui";

const Tile = ({ name, where, children }: { name: string; where: string; children: ReactNode }) => (
  <div className="flex flex-col rounded-card border border-line bg-surface p-5">
    <div className="grid min-h-40 flex-1 place-items-center">{children}</div>
    <p className="mt-4 font-semibold text-ink">{name}</p><p className="text-sm text-ink-muted">{where}</p>
  </div>
);

export default function Gestes() {
  const [on, setOn] = useState(false), [gone, setGone] = useState(false), [tab, setTab] = useState("accueil"), [ready, setReady] = useState(true);
  const [send, setSend] = useState<"" | "busy" | "done">(""), [heart, setHeart] = useState(false), menu = useRef<HTMLDivElement>(null), [open, setOpen] = useState(false);
  const { zone, tag } = useFollow<HTMLDivElement, HTMLSpanElement>();
  const go = () => { setSend("busy"); setTimeout(() => setSend("done"), 1500); setTimeout(() => setSend(""), 3200); };
  const reload = () => { setReady(false); setTimeout(() => setReady(true), 1700); };
  const shut = () => { menu.current?.classList.add("leaving"); setTimeout(() => setOpen(false), 140); };
  return (
    <div className="mx-auto max-w-6xl px-5 pb-24 pt-10">
      <Logo className="text-lg" />
      <h1 className="mt-6 font-display text-4xl font-semibold text-ink md:text-6xl">Les dix gestes</h1>
      <p className="mb-8 mt-3 max-w-2xl text-lg text-ink-muted">Ce que font les boutons de Veanio quand on les touche. Essayez-les : rien n&apos;est envoyé ni supprimé.</p>
      <div id="gestes" className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      <Tile name="1. Interrupteur écrasé" where="Tous les réglages"><Toggle checked={on} onChange={setOn} label="Exemple d'interrupteur" /></Tile>
      <Tile name="2. Maintenir pour confirmer" where="Toutes les suppressions">{gone ? <Button variant="secondary" onClick={() => setGone(false)}>Supprimé. Recommencer</Button> : <HoldButton onConfirm={() => setGone(true)}>Supprimer la prestation</HoldButton>}</Tile>
      <Tile name="3. Bouton magnétique" where="Boutons principaux du site, à la souris"><Cta href="/design-system/gestes">Essai gratuit 14 jours</Cta></Tile>
      <Tile name="4. Onglet glissant" where="Menus, onglets et choix de métier"><Pills label="Exemple d'onglets" value={tab} onChange={setTab} items={[["accueil", "Jour"], ["semaine", "Semaine"], ["mois", "Mois"]]} /></Tile>
      <Tile name="5. Chargement qui passe le relais" where="Tous les écrans de l'espace pro">
        <div className="w-full">{ready ? <ul className="overflow-hidden rounded-card bg-surface shadow-card">{[["Inès", "Coupe et brushing, 9:00"], ["Hugo", "Coupe homme, 11:00"]].map(([n, t]) => <li key={n} className="flex items-center gap-4 border-b border-line px-5 py-4 last:border-b-0"><span className="grid h-10 w-10 place-items-center rounded-full bg-ink font-semibold text-white">{n[0]}</span><span><span className="block font-medium">{n}</span><span className="block text-sm text-ink-muted">{t}</span></span></li>)}</ul> : <PageSkeleton rows={2} />}
          <Button size="sm" variant="ghost" className="mt-2" onClick={reload}>Recharger</Button></div></Tile>
      <Tile name="6. Bouton qui devient une barre" where="Formulaires, réservation, enregistrements"><Button size="lg" loading={send === "busy"} done={send === "done" && "Envoyé"} onClick={go}>Envoyer le rappel</Button></Tile>
      <Tile name="7. Menu qui sait d'où il vient" where="Menu Plus, menu du téléphone, menu du compte">
        <div className="relative h-52 w-44"><Button variant="secondary" aria-expanded={open} onClick={() => (open ? shut() : setOpen(true))}>Options</Button>
          {open && <div ref={menu} className="menu-in absolute left-0 top-12 w-44 rounded-card bg-surface p-2 shadow-float [--from:44px_top]">{["Déplacer", "Prévenir", "Annuler"].map((x) => <button key={x} type="button" onClick={shut} className="block w-full rounded-control px-3 py-2.5 text-left hover:bg-sunken">{x}</button>)}</div>}</div></Tile>
      <Tile name="8. Recherche qui s'ouvre" where="En-tête et bas de l'accueil"><OpenSearch label="Trouver un pro" size="lg" side="left" className="w-full max-w-[300px]" /></Tile>
      <Tile name="9. Étiquette qui penche" where="Vidéo de l'accueil, à la souris"><div ref={zone} className="night relative h-40 w-full overflow-hidden rounded-card"><span ref={tag} aria-hidden className="follow rounded-full bg-signal px-4 py-2 text-sm font-bold text-ink">Regarder</span></div></Tile>
      <Tile name="10. Cœur liquide" where="Client favori et fidélité"><button type="button" aria-pressed={heart} aria-label="Mettre en favori" onClick={() => setHeart(!heart)} className="press rounded-full p-3 text-ink"><LiquidHeart on={heart} className="h-24 w-24" /></button></Tile>
      </div>
    </div>
  );
}
