"use client";
// L'écran Assistant de l'espace pro, dans la démonstration : les mêmes composants, nourris par la journée fictive. Rien ne sort de la page.
import { ArrowLeft, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Clock, DayPanel, useWide, type Today } from "@/components/ai/Day";
import { Noticed, Tasks, type Pilot, type Task } from "@/components/ai/Pilot";
import { Voice } from "@/components/ai/Voice";
import { Composer, QuickChips, Turns, quickFor, type Talk } from "@/components/ai/conversation";
import { Core, type Module } from "@/components/ai/core/Core";
import { ToastProvider, cx } from "@/components/ui";
import type { api } from "@/lib/api";
import { appelOuvert, decider, idees, type Did, type Monde } from "./moteur";

const instant = (min: number) => new Date(Date.UTC(2027, 0, 12, 0, min)), ZONE = "UTC";
const LIEUX: [string, string][] = [["/app/agenda", "votre agenda"], ["/app/clients", "vos fiches clients"], ["/app/messages", "vos messages"], ["/app/appels", "vos appels manqués"], ["/app/assistant", "ce réglage"]];

type Props = { monde: Monde; act: (d: Partial<Did>) => void; talk: Talk; metier: string; depuis: { x: number; y: number }; taches: [Task[], (f: (t: Task[]) => Task[]) => void]; onClose: () => void };

export function EcranAssistant(props: Props) {
  return createPortal(<ToastProvider><Ecran {...props} /></ToastProvider>, document.body);
}

function Ecran({ monde, act, talk, metier, depuis, taches: [taches, setTaches], onClose }: Props) {
  const page = useRef<HTMLDivElement>(null), wide = useWide(), [voix, setVoix] = useState(false), [ailleurs, setAilleurs] = useState("");
  const { p, jour, now, did } = monde, heure = instant(now), attend = appelOuvert(monde), propositions = idees(monde), chat = talk.turns.length > 0;

  // Une fenêtre à part entière : le site dessous ne bouge plus, « Retour » la ferme, et on revient là où l'on était.
  const fin = useRef(onClose);
  useEffect(() => { fin.current = onClose; });
  useEffect(() => {
    const site = document.querySelector<HTMLElement>(".studio"), avant = document.activeElement as HTMLElement | null, { overflow } = document.body.style;
    site?.setAttribute("inert", ""); document.body.style.overflow = "hidden"; page.current?.focus({ preventScroll: true });
    window.history.pushState(null, "", window.location.href);
    const retour = () => fin.current();
    window.addEventListener("popstate", retour);
    const v = window.visualViewport, ajuster = () => page.current?.style.setProperty("--seen", `${Math.round(v!.height)}px`);
    v?.addEventListener("resize", ajuster);
    return () => { window.removeEventListener("popstate", retour); v?.removeEventListener("resize", ajuster); site?.removeAttribute("inert"); document.body.style.overflow = overflow; avant?.focus({ preventScroll: true }); };
  }, []);
  const fermer = () => window.history.back();

  // Ce qu'il a remarqué : la carte dit d'abord ce qui est fait, puis la journée change.
  const attente = useRef<Partial<Did> | null>(null), agir = useRef(act), monde_ = useRef(monde);
  useEffect(() => { agir.current = act; monde_.current = monde; });
  const suite = useCallback(async () => { const e = attente.current; attente.current = null; if (e) agir.current(e); }, []);
  useEffect(() => () => { suite(); }, [suite]);
  const call = useCallback((async (chemin: string, o: { method?: string; body?: unknown } = {}) => {
    const m = chemin.match(/initiatives\/([^/]+)\/(confirm|cancel)$/);
    if (m) { const d = decider(m[1], m[2] === "confirm", monde_.current); attente.current = d.effet; await new Promise((r) => setTimeout(r, 500)); return { result: d.dit }; }
    const id = chemin.match(/tasks\/(.+)$/)?.[1], b = (o.body ?? {}) as { title?: string; due_on?: string | null; done?: boolean };
    setTaches((l) => (o.method === "DELETE" ? l.filter((t) => t.id !== id) : o.method === "PATCH" ? l.map((t) => (t.id === id ? { ...t, done: !!b.done } : t)) : [...l, { id: `t${Date.now()}`, title: b.title ?? "", due_on: b.due_on ?? null, due_at: null, urgent: false, done: false }]));
    return {};
  }) as typeof api, [setTaches]);
  const pilote: Pilot = { state: { ready: true, pause: false, can_set: false, by: null, initiatives: propositions, tasks: taches, levels: [] }, load: suite, call };

  const journee = useMemo<Today>(() => {
    const today = jour.map(([m, nom, quoi]) => ({ id: `${m}${nom}`, starts_at: instant(m).toISOString(), ends_at: instant(m + 45).toISOString(), status: "confirmed", case_file_id: null, service_name: quoi, first_name: nom, last_name: null }));
    return { today, upcoming: [], counts: { coming: jour.filter(([m]) => m >= now).length, to_answer: attend ? 1 : 0 } };
  }, [jour, now, attend]);
  const modules = useMemo<Module[]>(() => [
    { key: "agenda", label: "Agenda", on: true, detail: `${jour.length} rendez-vous aujourd'hui`, count: 0, href: "/app/agenda" },
    { key: "clients", label: "Clients", on: true, detail: did.note ? `Dernière note : ${did.note}` : "Les fiches se remplissent seules", count: 0, href: "/app/clients" },
    { key: "messages", label: "Messages", on: true, detail: attend ? "1 en attente" : "Tout est traité", count: attend ? 1 : 0, href: "/app/messages" },
    { key: "telephone", label: "Téléphone", on: true, detail: "Un SMS part après chaque appel manqué", count: 0, href: "/app/appels" },
    { key: "memoire", label: "Mémoire", on: !!did.note, detail: did.note ? "1 note retenue" : "Rien en mémoire", count: 0, href: "/app/assistant?reglages=memoire" },
    { key: "missions", label: "Missions", on: false, detail: "Aucune en cours", count: 0, href: "/app/assistant?vue=missions" },
    { key: "automatisations", label: "Automatismes", on: false, detail: "Aucune active", count: 0, href: "/app/assistant?vue=automatisations" },
    { key: "connexions", label: "Connexions", on: false, detail: "Rien de relié dans la démonstration", count: 0, href: "/app/assistant?vue=connexions" },
    { key: "ordinateur", label: "Ordinateur", on: false, detail: "Aucun allumé", count: 0, href: "/app/assistant?vue=connexions#ordinateur" },
    { key: "ia", label: "Modèles d'IA", on: false, detail: "Ici, je réponds sans IA extérieure", count: 0, href: "/app/assistant?vue=connexions#ia" },
  ], [jour.length, attend, did.note]);

  // Les liens de l'espace pro n'ont pas de page ici : on dit où ils mèneraient, sans quitter la démonstration.
  const lien = (e: React.MouseEvent) => {
    const href = (e.target as Element).closest?.("a[href]")?.getAttribute("href") ?? "", i = href.indexOf("/app/");
    if (i < 0) return;
    e.preventDefault(); e.stopPropagation();
    setAilleurs(`Dans votre espace, ceci ouvre ${LIEUX.find(([l]) => href.slice(i).startsWith(l))?.[1] ?? "la page"}.`);
  };
  useEffect(() => { if (!ailleurs) return; const t = setTimeout(() => setAilleurs(""), 3600); return () => clearTimeout(t); }, [ailleurs]);

  const humeur = propositions.length ? "voici ce que je vous propose." : "tout est à jour.", bonjour = chat ? `Autre chose, ${p.pro} ?` : `Bonjour ${p.pro}, ${humeur}`;
  const puces = quickFor("", null, false).filter(([k]) => k !== "demain");
  const ecrire = (
    <div className="mx-auto w-full max-w-2xl px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-2">
      <QuickChips list={puces} busy={talk.busy} onPick={talk.quick} />
      <Composer talk={talk} onVoice={() => setVoix(true)} className="mt-2 !border-line-strong" />
      <p className="mt-2 text-center text-xs leading-snug text-ink-muted">Noms et rendez-vous fictifs. Rien n&apos;est envoyé ni enregistré.</p>
    </div>);
  const cartes = <><Noticed pilot={pilote} />{!propositions.length && <p className="rounded-card bg-surface p-4 text-ink-muted shadow-card">Rien à signaler pour l&apos;instant. Avancez dans la journée : je vous préviens si une place se libère ou si quelqu&apos;un attend une réponse.</p>}<Tasks pilot={pilote} /></>;
  const jourPanneau = <DayPanel d={journee} off={false} now={heure} zone={ZONE} />;

  return (
    <div ref={page} role="dialog" aria-modal="true" aria-label="L'écran de Veanio, démonstration" tabIndex={-1} onClickCapture={lien} onKeyDown={(e) => { if (e.key === "Escape" && !voix) fermer(); }}
      className="cockpit cockpit-page cockpit-demo night !outline-none" style={{ "--ox": `${depuis.x}px`, "--oy": `${depuis.y}px` } as React.CSSProperties}>
      <header className="relative z-10 flex shrink-0 items-center gap-2 px-2 pt-[calc(env(safe-area-inset-top)+0.35rem)] lg:px-5">
        <button type="button" onClick={fermer} aria-label="Revenir à la démonstration" title="Revenir à la démonstration" className="press grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-sunken hover:text-ink"><ArrowLeft aria-hidden className="h-5 w-5" /></button>
        <h2 className="min-w-0 truncate px-1 font-semibold tracking-tight">Veanio, votre assistant</h2>
        <span className="shrink-0 rounded-full border border-line-strong px-2.5 py-0.5 text-xs font-medium text-ink-muted">Démo</span>
        <span className="flex-1" />
        {chat && <button type="button" onClick={talk.clear} aria-label="Recommencer" title="Recommencer" className="press grid h-11 w-11 place-items-center rounded-full text-ink-muted hover:bg-sunken hover:text-ink"><RotateCcw aria-hidden className="h-[18px] w-[18px]" /></button>}
        <Link href={`/inscription?metier=${metier}`} className="press hidden min-h-10 items-center rounded-full bg-signal px-4 text-sm font-semibold sm:inline-flex">Avoir le mien</Link>
      </header>
      <div className="cockpit-side relative min-h-0 flex-1 lg:grid lg:grid-cols-[300px_minmax(0,1fr)_360px] lg:!overflow-hidden xl:grid-cols-[330px_minmax(0,1fr)_400px]">
        {wide && <aside aria-label="Votre journée" className="cockpit-side space-y-6 px-6 pb-6 pt-4"><Clock now={heure} zone={ZONE} />{jourPanneau}</aside>}
        <div className="flex min-h-0 flex-col lg:h-full">
          {wide ? <p className="px-6 pt-5 text-center text-xl font-semibold tracking-[-0.02em] xl:text-2xl">{bonjour}</p>
            : !chat && <div className="flex items-end justify-between gap-4 px-4 pt-3"><Clock now={heure} zone={ZONE} /><p className="max-w-[46%] pb-0.5 text-right text-sm leading-snug text-ink-muted">{bonjour}</p></div>}
          <Core talk={talk} modules={modules} ideas={propositions.length} onTalk={() => setVoix(true)} className={cx("px-3", wide ? "min-h-0 flex-1" : chat ? "h-[330px]" : "h-[min(56dvh,500px)] min-h-[410px]")} />
          {wide && ecrire}
        </div>
        {wide ? <aside aria-label={chat ? "Conversation" : "Ce que Veanio propose"} className="cockpit-side space-y-6 px-6 pb-6 pt-4">{chat ? <Turns talk={talk} /> : cartes}</aside>
          : <div className="space-y-6 px-4 pb-6 pt-5">{chat ? <Turns talk={talk} /> : <>{cartes}{jourPanneau}</>}</div>}
      </div>
      {!wide && <div className="relative z-10 shrink-0 border-t border-line bg-[#070d20]/90">{ecrire}</div>}
      <p role="status" className={cx("pointer-events-none absolute inset-x-4 bottom-32 z-20 mx-auto w-fit rounded-full bg-white px-5 py-2.5 text-center text-sm font-medium transition-opacity duration-300", !ailleurs && "opacity-0")}>{ailleurs}</p>
      {voix && <Voice talk={talk} name={p.pro} onClose={() => setVoix(false)} />}
    </div>
  );
}
