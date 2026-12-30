"use client";
// « Veanio », la secrétaire à qui on parle : même conversation, mêmes droits et mêmes cartes à confirmer que l'assistant écrit.
// Le plein écran ; le tour de parole est dans useVoice, partagé avec la petite icône.
import { ArrowUp, Bell, CalendarCheck, CalendarX2, Check, Ear, Keyboard, Mail, MessageSquareText, Mic, Square, Volume2, VolumeX, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { DocCard } from "@/components/devis/Cards";
import { Logo, cx } from "@/components/ui";
import { calm } from "@/lib/motion";
import { demand, wakeVoice } from "@/lib/voice";
import { RowIcon, RowLink, STATE, isOpen, quickFor, type Action, type AssistantClient, type Talk, type Turn } from "./conversation";
import { Orb, type Mood } from "./Orb";
import { useVoice } from "./useVoice";

/** Les guillemets et « ? » ne restent jamais seuls en bout de ligne ; la première lettre prend une majuscule. */
const set = (t: string) => t.replace(/«\s/g, "«\u00a0").replace(/\s([»?!:])/g, "\u00a0$1").replace(/^\p{Ll}/u, (c) => c.toUpperCase());
export const HINT: Record<Mood, string> = { idle: "Touchez pour parler", listen: "Je vous écoute", think: "Je regarde", speak: "Touchez pour m'interrompre", act: "Je m'en occupe", done: "C'est fait", trouble: "Je n'ai pas pu" };

export function Voice({ talk, client, name, onClose }: { talk: Talk; client?: AssistantClient | null; name: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), slot = useRef<HTMLDivElement>(null), [text, setText] = useState("");
  const leave = () => {
    v.next();
    const d = dialog.current;
    if (!d || calm()) { onClose(); return; }
    d.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: "ease-in", fill: "forwards" }).onfinish = onClose;
  };
  const v = useVoice(talk, { full: true, leave });
  const { signal, mood, heard, note, can, app, speaks, typing, mute, first, free, touch, type, pick, settle, take, sound, toggleHands } = v;
  const send = (e: React.FormEvent) => { e.preventDefault(); const q = text.trim(); if (!q || talk.busy) return; setText(""); v.write(q); };
  useEffect(() => {
    const d = dialog.current!, { overflow } = document.body.style;
    if (!d.open) d.showModal();
    d.focus();
    if (!calm()) d.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out" });
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; };
  }, []);

  const { turns, status } = talk, last = turns[turns.length - 1], shown = last?.role === "assistant" ? last : undefined;
  const question = heard || [...turns].reverse().find((t) => t.role === "user")?.text || "", full = turns.length > 0 || !!heard;
  const list = quickFor("", client, !!status?.numbers).slice(0, 4);
  const foot = "press grid h-12 w-12 place-items-center rounded-full text-white/75 hover:bg-white/10 hover:text-white";
  const soundButton = <button type="button" onClick={sound} aria-pressed={mute} aria-label={mute ? "Remettre la voix" : "Couper la voix"} className={foot}>{mute ? <VolumeX aria-hidden className="h-6 w-6" /> : <Volume2 aria-hidden className="h-6 w-6" />}</button>;
  return (
    <dialog ref={dialog} tabIndex={-1} data-full={full || undefined} aria-label="Parler à Veanio" onCancel={(e) => { e.preventDefault(); leave(); }} className="voice night text-white !outline-none">
      <Orb mood={mood} signal={signal} slot={slot} />
      <header className="voice-head relative flex items-center justify-between"><Logo inverted /><span className="flex items-center gap-1">{can && !app && <button type="button" role="switch" aria-checked={free} onClick={toggleHands} className={cx("press mr-1 inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium", free ? "border-signal bg-signal text-ink" : "border-white/25 text-white/85 hover:border-white/60")}><Ear aria-hidden className="h-4 w-4" />Mains libres</button>}{!can && speaks && soundButton}<button type="button" onClick={leave} aria-label="Fermer" className={foot}><X aria-hidden className="h-6 w-6" /></button></span></header>
      <div ref={slot} className="voice-orb relative">{can && <button type="button" onClick={touch} tabIndex={-1} aria-hidden className="absolute inset-0 m-auto aspect-square h-[78%] max-w-full rounded-full" />}</div>

      <main className="voice-say relative min-h-0 overflow-y-auto overscroll-contain" aria-live="polite">
        {!full ? (
          <div className="text-center"><p className="text-balance text-[1.9rem] font-semibold leading-[1.12] tracking-[-0.03em] md:text-[2.6rem]">Bonjour {name}. {client ? `On parle de ${client.name} ?` : "Que puis-je faire ?"}</p>
            <ul className="mx-auto mt-6 flex max-w-xl flex-wrap justify-center gap-2">{list.map(([k, l]) => <li key={k}><button type="button" onClick={() => pick(k, l)} className="press min-h-11 rounded-full border border-white/25 px-4 text-[0.95rem] font-medium hover:border-white/60">{l}</button></li>)}</ul></div>
        ) : (
          <div className="mx-auto w-full max-w-xl space-y-4">
            {question && <p className={cx("text-balance text-lg font-medium leading-snug text-signal", heard && "text-[1.6rem] tracking-[-0.02em]")}>«&nbsp;{set(question)}&nbsp;»</p>}
            {shown && !heard && mood !== "think" && <Reply key={turns.length} turn={shown} onNavigate={leave} onDecide={(a, ok) => settle(a, ok, false)} onAsk={(q) => { wakeVoice(); v.setNote(""); take(q, !can || !typing); }} />}
          </div>
        )}
      </main>

      <footer className="voice-foot relative">
        {note && <p role="alert" className="mx-auto mb-3 max-w-md text-center text-sm text-[#ffd2a1]">{note}</p>}
        {typing ? (
          <form onSubmit={send} className="mx-auto flex w-full max-w-xl items-center gap-2 rounded-full border border-white/25 bg-[#0b1430]/80 p-1.5 focus-within:border-white/60">
            {can && <button type="button" onClick={() => { type(false); touch(); }} aria-label="Parler" className={foot}><Mic aria-hidden className="h-5 w-5" /></button>}
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} enterKeyHint="send" aria-label="Votre demande" placeholder={client ? "Mets-le jeudi à 14h" : "Mets Nora jeudi à 14h"} className={cx("h-12 min-w-0 flex-1 bg-transparent text-base !outline-none placeholder:text-white/45", !can && "pl-4")} />
            <button type="submit" disabled={!text.trim() || talk.busy} aria-label="Envoyer" className="press grid h-12 w-12 place-items-center rounded-full bg-signal text-ink disabled:opacity-40"><ArrowUp aria-hidden className="h-5 w-5" /></button>
          </form>
        ) : (
          <><p role="status" className="mb-3 text-center text-sm text-white/75">{free && mood === "listen" ? "Dites « Veanio », puis votre demande" : HINT[mood]}</p>
            <div className="flex items-center justify-center gap-7">
              <button type="button" onClick={() => type(true)} aria-label="Écrire plutôt" className={foot}><Keyboard aria-hidden className="h-6 w-6" /></button>
              <button type="button" onClick={touch} disabled={mood === "think" || mood === "act"} aria-label={mood === "listen" ? "J'ai fini de parler" : "Parler"} className="press grid h-[76px] w-[76px] place-items-center rounded-full bg-signal text-ink disabled:opacity-60">{mood === "listen" ? <Square aria-hidden className="h-6 w-6" fill="currentColor" /> : <Mic aria-hidden className="h-8 w-8" />}</button>
              {soundButton}
            </div></>
        )}
        {!full && can && <p className="mx-auto mt-4 max-w-md text-center text-[13px] leading-snug text-white/65">{first ? `${app ? "L'application" : "Votre navigateur"} va demander l'accès au micro. ` : ""}Votre voix est transformée en texte par {app ? "le service vocal de votre téléphone, le plus souvent Google" : "votre navigateur (Google pour Chrome, Apple pour Safari)"}. Veanio ne garde aucun enregistrement.</p>}
      </footer>
    </dialog>
  );
}

const ICON: [RegExp, LucideIcon][] = [[/^SMS/, MessageSquareText], [/^E-mail/, Mail], [/^Annuler/, CalendarX2], [/^(Rendez-vous|Déplacer)/, CalendarCheck]];

function Reply({ turn, onNavigate, onDecide, onAsk }: { turn: Turn; onNavigate: () => void; onDecide: (a: Action, ok: boolean) => void; onAsk: (q: string) => void }) {
  const rows = turn.rows ?? [], card = turn.actions?.[0];
  const many = !!card && (turn.actions!.length > 1 || rows.length > 0 || !!turn.speech), title = !card || many ? turn.text : isOpen(card) ? demand(card.summary) : card.state === "done" ? "C'est fait." : card.state === "cancelled" ? "Très bien, je ne fais rien." : "Je n'ai pas pu le faire.";
  // Plusieurs cartes : celle qui attend une réponse reste sous les yeux.
  const box = useRef<HTMLDivElement>(null), waiting = turn.actions?.find((a) => !a.state || a.state === "pending")?.id, decided = turn.actions?.some((a) => !isOpen(a));
  useEffect(() => { if (decided && waiting) box.current?.querySelector(`[data-card="${waiting}"]`)?.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" }); }, [decided, waiting]);
  return (
    <div ref={box} className="scene-in space-y-4">
      <p className={cx("whitespace-pre-line text-pretty font-semibold tracking-[-0.025em]", title.length < 70 ? "text-[1.75rem] leading-[1.15] md:text-[2.4rem]" : title.length < 160 ? "text-[1.35rem] leading-snug md:text-[1.7rem]" : "text-lg leading-snug")}>{set(title)}</p>
      {turn.documents?.map((d) => <div key={d.id} className="espace-carte text-ink"><DocCard doc={d} onNavigate={onNavigate} /></div>)}
      {turn.actions?.map((a) => { const Icon = ICON.find(([re]) => re.test(a.summary))?.[1] ?? Bell, open = isOpen(a), done = a.state === "done"; return (
        <section key={a.id} data-card={a.id} aria-label="Action préparée" className="rounded-frame bg-paper p-5 text-ink shadow-float">
          <p className="flex items-center gap-2.5 text-sm font-semibold"><span className={cx("grid h-9 w-9 place-items-center rounded-full", done ? "bg-success-soft text-success" : "bg-signal-soft text-signal-strong")}>{done ? <Check aria-hidden className="h-[18px] w-[18px]" /> : <Icon aria-hidden className="h-[18px] w-[18px]" />}</span>{STATE[a.state ?? "pending"]}</p>
          <p className="mt-3 whitespace-pre-line text-[1.05rem] leading-snug">{set(a.summary)}</p>
          {a.error && <p role="alert" className="mt-3 text-sm text-danger">{a.error}</p>}
          {open && <div className="mt-4 flex gap-2"><button type="button" disabled={a.state === "busy"} onClick={() => onDecide(a, true)} className="press min-h-12 flex-1 rounded-full bg-signal px-5 font-semibold text-ink disabled:opacity-60">Confirmer</button><button type="button" disabled={a.state === "busy"} onClick={() => onDecide(a, false)} className="press min-h-12 rounded-full border border-line-strong px-5 font-medium disabled:opacity-60">Non merci</button></div>}
          {done && a.href && <Link href={a.href} onClick={onNavigate} className="mt-3 inline-flex min-h-11 items-center font-medium underline underline-offset-2">Voir</Link>}
        </section>); })}
      {rows.length > 0 && <ul className="overflow-hidden rounded-frame border border-white/15 bg-[#0d1733]/85">{rows.map((r, k) => { return <li key={k} className="border-t border-white/10 first:border-0"><RowLink href={r.href} onNavigate={onNavigate} className="flex min-h-14 items-center gap-3 px-5 py-3" hover="hover:bg-white/5"><span className="min-w-0 flex-1"><span className="block font-semibold">{r.title}</span>{r.sub && <span className="line-clamp-2 text-sm text-white/75">{r.sub}</span>}</span><RowIcon href={r.href} className="text-white/50" /></RowLink></li>; })}</ul>}
      {!!turn.suggestions?.length && !turn.actions?.some(isOpen) && <div className="flex flex-wrap gap-2">{turn.suggestions.map((x) => <button key={x} type="button" onClick={() => onAsk(x)} className="press min-h-11 rounded-full border border-white/25 px-4 text-[0.95rem] font-medium hover:border-white/60">{x}</button>)}</div>}
    </div>
  );
}

/** Carte d'invitation, en tête de l'assistant. */
export function VoiceCard({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} aria-label="Parler à Veanio" className="press-soft night relative flex w-full items-center gap-4 overflow-hidden rounded-frame p-4 pr-6 text-left text-white shadow-float">
      <span aria-hidden className="relative block h-28 w-28 shrink-0"><Orb mood="idle" turns={16} threads={false} /></span>
      <span className="min-w-0"><span className="block text-xl font-semibold leading-tight tracking-[-0.02em]">Parler à Veanio</span><span className="mt-1.5 block text-sm leading-snug text-white/80">Dites « Organise ma journée » ou « Mets Nora jeudi à 14h ».</span></span>
    </button>
  );
}
