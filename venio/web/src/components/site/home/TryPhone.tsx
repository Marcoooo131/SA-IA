"use client";
// Téléphone à manipuler : le visiteur appelle un salon fictif, reçoit le SMS, choisit sa prestation et son heure.
// Rien n'est envoyé ni enregistré, tout se passe dans la page.
import { CalendarCheck, Check, ChevronRight, Phone, PhoneMissed, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { buttonClass, cx } from "@/components/ui";

type Step = "home" | "ring" | "missed" | "sms" | "service" | "slot" | "done";
const SERVICES = [["Coupe femme", "45 min", "42 €"], ["Coupe et brushing", "1 h", "55 €"], ["Couleur", "1 h 30", "dès 55 €"], ["Soin profond", "30 min", "25 €"]] as const;
const SLOTS = ["11:00", "11:30", "14:00", "14:30", "15:30", "17:00"];
const HELP: Record<Step, string> = {
  home: "À vous : appelez le salon.", ring: "Camille est en pleine coupe…", missed: "Elle n'a pas pu répondre.", sms: "Veanio vous écrit. Ouvrez le lien.",
  service: "Choisissez une prestation.", slot: "Choisissez votre heure.", done: "Camille n'a pas posé ses ciseaux.",
};

export function TryPhone() {
  const [step, setStep] = useState<Step>("home");
  const [service, setService] = useState(1);
  const [slot, setSlot] = useState("14:00");
  const focus = useRef<HTMLButtonElement>(null);
  const touched = useRef(false);

  useEffect(() => {
    const next: Partial<Record<Step, [Step, number]>> = { ring: ["missed", 2600], missed: ["sms", 1700] };
    const n = next[step];
    if (n) { const t = setTimeout(() => setStep(n[0]), n[1]); return () => clearTimeout(t); }
    if (touched.current) focus.current?.focus({ preventScroll: true });
  }, [step]);
  const go = (s: Step) => { touched.current = true; setStep(s); };
  const dark = step === "home" || step === "ring" || step === "missed";

  return (
    <div className="relative mx-auto w-[300px]">
      <p aria-live="polite" key={step} className="chat-pop mx-auto mb-4 w-fit rounded-full border border-line bg-surface px-4 py-2 text-center text-sm font-semibold text-ink shadow-sm">{HELP[step]}</p>
      <div className="rounded-[2.4rem] border border-ink/15 bg-ink p-2.5 shadow-float">
        <div className={cx("relative flex h-[540px] flex-col overflow-hidden rounded-[1.9rem] transition-colors duration-500", dark ? "bg-ink text-white" : "bg-[#f4f2ee] text-ink")}>
          <span aria-hidden className={cx("absolute left-1/2 top-2 z-10 h-5 w-20 -translate-x-1/2 rounded-full", dark ? "bg-black/50" : "bg-ink")} />
          <div aria-hidden className="flex items-center justify-between px-6 pt-2.5 text-[11px] font-semibold"><span>{dark ? "10:42" : "10:43"}</span><span>5G</span></div>

          {dark && (
            <div className="flex flex-1 flex-col items-center px-6 pt-20 text-center">
              <span className={cx("relative grid h-24 w-24 place-items-center rounded-full font-display text-4xl font-semibold transition-colors", step === "missed" ? "bg-white/15 text-white" : "bg-signal text-ink", step === "ring" && "pulse-ring")}>S</span>
              <p className="mt-6 font-display text-2xl font-semibold">Salon Camille</p>
              <p className="mt-1 text-sm text-white/65">{step === "home" ? "02 61 91 42 10" : step === "ring" ? "Appel en cours…" : "Appel sans réponse"}</p>
              <div className="mt-auto pb-12">
                {step === "missed" ? <span className="chat-pop grid h-[72px] w-[72px] place-items-center rounded-full bg-white/10"><PhoneMissed aria-hidden className="h-8 w-8 text-[#ff8f7d]" /></span>
                  : <button type="button" ref={step === "home" ? focus : undefined} disabled={step === "ring"} onClick={() => go("ring")} aria-label="Appeler le Salon Camille (simulation)"
                    className={cx("grid h-[72px] w-[72px] place-items-center rounded-full text-white transition-transform hover:scale-105 active:scale-95", step === "ring" ? "phone-shake bg-[#d64533]" : "call-hint bg-[#2f9e63]")}><Phone aria-hidden className={cx("h-8 w-8", step === "ring" && "rotate-[135deg]")} fill="currentColor" strokeWidth={0} /></button>}
              </div>
            </div>
          )}

          {step === "sms" && (
            <div className="flex flex-1 flex-col px-3">
              <div className="mt-6 flex flex-col items-center border-b border-ink/10 pb-3"><span className="grid h-10 w-10 place-items-center rounded-full bg-ink font-display text-lg font-semibold text-white">S</span><span className="mt-1 text-xs font-medium">Salon Camille</span></div>
              <div className="chat-pop mt-5 max-w-[88%] rounded-2xl rounded-bl-md bg-white p-3.5 text-[14px] leading-snug">
                Bonjour, ici le Salon Camille. Désolée, j&apos;étais avec une cliente&nbsp;! Réservez en une minute&nbsp;:
                <button type="button" ref={focus} onClick={() => go("service")} className="call-hint mt-3 flex min-h-11 w-full items-center justify-between rounded-xl bg-signal px-3.5 text-left text-[13px] font-semibold text-ink">veanio.fr/r/salon-camille<ChevronRight aria-hidden className="h-4 w-4" /></button>
              </div>
            </div>
          )}

          {(step === "service" || step === "slot") && (
            <div className="scene-in flex flex-1 flex-col" key={step}>
              <p className="mt-6 bg-ink px-4 py-3 font-display text-lg font-semibold text-white">Salon Camille</p>
              <p className="px-4 pt-4 font-display text-xl font-semibold">{step === "service" ? "Quelle prestation ?" : "Mardi, à quelle heure ?"}</p>
              {step === "service" ? (
                <div className="mt-3 space-y-2 px-3">
                  {SERVICES.map(([n, d, p], i) => (
                    <button key={n} type="button" ref={i === 0 ? focus : undefined} onClick={() => { setService(i); go("slot"); }}
                      className="flex w-full items-center justify-between rounded-xl border border-line bg-white px-3.5 py-3 text-left transition-colors hover:border-ink active:bg-sunken">
                      <span><span className="block text-[14px] font-semibold">{n}</span><span className="text-xs text-ink-muted">{d}</span></span><span className="tabular text-[14px] font-semibold">{p}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-2 gap-2 px-3">
                  {SLOTS.map((h, i) => <button key={h} type="button" ref={i === 0 ? focus : undefined} onClick={() => { setSlot(h); go("done"); }} className="tabular h-12 rounded-xl border border-line bg-white font-semibold transition-colors hover:border-signal hover:bg-signal active:bg-signal">{h}</button>)}
                  <p className="col-span-2 mt-2 text-center text-xs text-ink-muted">{SERVICES[service][0]}, {SERVICES[service][1]}</p>
                </div>
              )}
            </div>
          )}

          {step === "done" && (
            <div className="flex flex-1 flex-col items-center px-5 pt-14 text-center">
              <span className="chat-pop grid h-20 w-20 place-items-center rounded-full bg-signal"><Check aria-hidden className="h-10 w-10" strokeWidth={3} /></span>
              <p className="mt-5 font-display text-2xl font-semibold">C&apos;est réservé&nbsp;!</p>
              <p className="mt-1 text-sm text-ink-muted">Mardi à {slot}, {SERVICES[service][0].toLowerCase()}</p>
              <div className="chat-pop mt-7 w-full rounded-2xl bg-ink p-3.5 text-left text-white" style={{ animationDelay: "700ms" }}>
                <p className="text-xs text-white/65">Au même moment, chez Camille</p>
                <p className="mt-1.5 flex items-center gap-2 text-sm font-semibold"><CalendarCheck aria-hidden className="h-4 w-4 shrink-0 text-signal" />Nouveau rendez-vous, mardi {slot}</p>
              </div>
              <Link href="/inscription" className={cx(buttonClass("primary"), "mt-auto w-full")}>Je veux la même chose</Link>
              <button type="button" ref={focus} onClick={() => go("home")} className="mb-5 mt-1 inline-flex h-11 items-center gap-1.5 px-3 text-sm font-medium text-ink-muted hover:text-ink"><RotateCcw aria-hidden className="h-4 w-4" />Recommencer</button>
            </div>
          )}
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-ink-subtle">Simulation, salon fictif. Aucun appel ni SMS n&apos;est envoyé.</p>
    </div>
  );
}
