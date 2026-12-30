"use client";
// La petite icône de Veanio, présente sur toutes les pages : on lui parle ou on lui écrit sans quitter son travail.
// Le panneau ne bloque rien : la page dessous reste utilisable, et se met à jour quand Veanio y a fait quelque chose.
import { ArrowUp, ChevronDown, Ear, Lightbulb, Maximize2, Mic, Square, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cx } from "@/components/ui";
import { DESK, wakeVoice } from "@/lib/voice";
import { QuickList, Turns, quickFor, type Talk } from "./conversation";
import { Orb, type Mood } from "./Orb";
import { usePilot } from "./Pilot";
import { useVoice } from "./useVoice";
import { Voice } from "./Voice";

const SAY: Record<Mood, string> = { idle: "Parlez ou écrivez", listen: "Je vous écoute", think: "Je regarde", speak: "Touchez pour m'interrompre", act: "Je m'en occupe", done: "C'est fait", trouble: "Je n'ai pas pu" };
const wide = () => window.matchMedia("(min-width: 768px)").matches;
export function Companion({ talk, name, path }: { talk: Talk; name: string; path: string }) {
  const [open, setOpen] = useState(false), [full, setFull] = useState(false);
  if (full) return <Voice talk={talk} name={name} onClose={() => setFull(false)} />;
  return <Mini talk={talk} path={path} open={open} setOpen={setOpen} onFull={() => setFull(true)} />;
}

function Mini({ talk, path, open, setOpen, onFull }: { talk: Talk; path: string; open: boolean; setOpen: (o: boolean) => void; onFull: () => void }) {
  const v = useVoice(talk, { leave: () => setOpen(false), onTake: () => setOpen(true) }), pilot = usePilot(300_000);
  const [text, setText] = useState(""), field = useRef<HTMLTextAreaElement>(null), icon = useRef<HTMLButtonElement>(null), body = useRef<HTMLDivElement>(null);
  const { turns, status, busy } = talk, p = pilot.state, ideas = p?.ready && !p.pause ? p.initiatives.length : 0, listening = v.mood === "listen";

  const show = () => { wakeVoice(); setOpen(true); if (wide()) setTimeout(() => field.current?.focus(), 60); };
  const hide = () => { setOpen(false); if (!v.free) v.type(false); setTimeout(() => icon.current?.focus(), 60); };
  const send = (e?: React.FormEvent) => { e?.preventDefault(); const q = text.trim(); if (!q || busy) return; setText(""); v.write(q); };
  // « Un imprévu ? » et les autres boutons de la page parlent à Veanio.
  const ask = useRef(v.write); ask.current = v.write;
  useEffect(() => { const on = (e: Event) => { setOpen(true); ask.current((e as CustomEvent<string>).detail); }; window.addEventListener("veanio:dire", on); return () => window.removeEventListener("veanio:dire", on); }, [setOpen]);
  // Sur téléphone, la page demandée ne reste pas cachée sous le panneau.
  const go = turns[turns.length - 1]?.go;
  useEffect(() => { if (go && !wide()) setOpen(false); }, [go, setOpen]);
  // Une réponse se lit depuis son début : la question remonte en haut du panneau.
  useEffect(() => {
    const b = body.current, lines = b?.querySelectorAll<HTMLElement>("ol > li"), asked = lines?.[lines.length - 2];
    if (b) b.scrollTo({ top: busy || v.heard || !asked ? b.scrollHeight : asked.offsetTop - b.offsetTop - 12, behavior: "smooth" });
  }, [turns.length, busy, v.heard, open]);

  const orb = <span aria-hidden className="absolute inset-0"><Orb mood={v.mood} signal={v.signal} turns={13} threads={false} slow /></span>;
  if (!open) return (
    <button ref={icon} type="button" onClick={show} data-companion data-docked data-mood={v.mood} aria-label={`Parler à Veanio${ideas ? `, ${ideas} proposition${ideas > 1 ? "s" : ""}` : ""}${v.free ? ", mains libres" : ""}`} title="Parler à Veanio" className="companion night press">
      {orb}{ideas > 0 && <span className="companion-count pop absolute -right-0.5 -top-0.5 grid h-[22px] min-w-[22px] place-items-center rounded-full bg-signal px-1 text-xs font-bold text-ink ring-2 ring-paper">{ideas > 9 ? "9+" : ideas}</span>}
    </button>);

  const round = "press grid h-10 w-10 shrink-0 place-items-center rounded-full", quiet = `${round} text-white/80 hover:bg-white/10 hover:text-white`;
  const list = quickFor(path, null, !!status?.numbers).slice(0, 3), hint = v.free && listening ? "Dites « Veanio », puis votre demande" : SAY[v.mood];
  return (<>
    <button type="button" onClick={hide} data-companion data-docked aria-label="Réduire Veanio" className="companion press grid place-items-center bg-ink text-white md:!hidden"><ChevronDown aria-hidden className="h-6 w-6" /></button>
    <section aria-label="Veanio" data-companion className="companion-panel" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); hide(); } }}>
      <header className="night flex items-center gap-1 rounded-t-frame py-2 pl-2 pr-2 text-white">
        <button type="button" onClick={v.touch} disabled={!v.can || v.mood === "think" || v.mood === "act"} aria-label={listening ? "J'ai fini de parler" : "Parler"} className="relative h-12 w-12 shrink-0 rounded-full">{orb}</button>
        <div className="min-w-0 flex-1 pl-1"><h2 className="font-semibold leading-tight">Veanio</h2><p role="status" className="truncate text-[13px] text-white/75">{hint}</p></div>
        {v.can && !v.app && <button type="button" role="switch" aria-checked={v.free} aria-label="Mains libres" title="Mains libres : appelez-moi par mon nom en travaillant" onClick={v.toggleHands} className={v.free ? `${round} bg-signal text-ink` : quiet}><Ear aria-hidden className="h-5 w-5" /></button>}
        {v.speaks && <button type="button" onClick={v.sound} aria-pressed={v.mute} aria-label={v.mute ? "Remettre la voix" : "Couper la voix"} className={cx(quiet, "max-[359px]:hidden")}>{v.mute ? <VolumeX aria-hidden className="h-5 w-5" /> : <Volume2 aria-hidden className="h-5 w-5" />}</button>}
        <button type="button" onClick={() => { v.next(); onFull(); }} aria-label="Plein écran" className={quiet}><Maximize2 aria-hidden className="h-[18px] w-[18px]" /></button>
        <button type="button" onClick={hide} aria-label="Réduire Veanio" className={quiet}><ChevronDown aria-hidden className="h-6 w-6" /></button>
      </header>
      <div ref={body} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        {talk.error ? <p className="text-sm text-danger">{talk.error}</p> : turns.length ? <Turns talk={talk} still onNavigate={() => { if (!wide()) setOpen(false); }} onDecide={(a, ok) => v.settle(a, ok, false)} onAsk={v.write} /> : <>
          {ideas > 0 && <button type="button" onClick={() => v.write("As-tu des idées ?")} className="press-soft mb-2.5 flex w-full items-center gap-3 rounded-card bg-signal-soft px-4 py-3 text-left font-medium"><Lightbulb aria-hidden className="h-5 w-5 shrink-0 text-signal-strong" />{ideas > 1 ? `J'ai ${ideas} choses à vous proposer` : "J'ai une chose à vous proposer"}</button>}
          <QuickList list={list} onPick={(k, l) => v.pick(k, l, false)} /></>}
        {v.heard && <p className="mt-4 text-balance text-lg font-medium leading-snug">«&nbsp;{v.heard}&nbsp;»</p>}
      </div>
      <form onSubmit={send} className="border-t border-line px-3 pb-3 pt-2.5">
        {v.note && <p role="alert" className="mb-2 px-1 text-sm text-danger">{v.note}</p>}
        <div className="flex items-end gap-2">
          <textarea ref={field} rows={1} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} aria-label="Votre demande" placeholder={DESK.find(([at]) => path.startsWith(at))?.[1] ?? "Ferme vendredi après-midi"}
            className="max-h-28 min-h-11 flex-1 resize-none rounded-[22px] border border-line-strong bg-surface px-4 py-2.5 [field-sizing:content] placeholder:whitespace-nowrap placeholder:text-ink-subtle" />
          {text.trim() || !v.can ? <button type="submit" disabled={!text.trim() || busy} aria-label="Envoyer" className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-white disabled:opacity-40"><ArrowUp aria-hidden className="h-5 w-5" /></button>
            : <button type="button" onClick={v.touch} disabled={v.mood === "think" || v.mood === "act"} aria-label={listening ? "J'ai fini de parler" : "Dicter"} className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-signal text-ink disabled:opacity-60">{listening ? <Square aria-hidden className="h-4 w-4" fill="currentColor" /> : <Mic aria-hidden className="h-5 w-5" />}</button>}
        </div>
        {v.first && v.can && turns.length === 0 && <p className="mt-2 px-1 text-xs leading-snug text-ink-muted">Au premier essai, {v.app ? "l'application demande l'accès au micro. Votre voix devient du texte dans le service vocal de votre téléphone, le plus souvent Google" : "votre navigateur demande l'accès au micro. Votre voix devient du texte chez Google (Chrome) ou Apple (Safari)"} ; Veanio ne garde aucun enregistrement.</p>}
      </form>
    </section>
  </>);
}
