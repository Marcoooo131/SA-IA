"use client";
// Téléphone 3D à manipuler, dans l'univers de la vidéo : le visiteur appelle un salon fictif, reçoit le SMS,
// choisit sa prestation et son heure. Rien n'est envoyé ni enregistré, tout se passe dans la page.
import { LANGUE } from "@/langues/langue";
import { CalendarCheck, Check, ChevronRight, MessageSquare, Phone, PhoneMissed, RotateCcw, User } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { buttonClass, cx } from "@/components/ui";
import { Phone3D, Shards, Slab } from "./Stage";

type Step = "home" | "ring" | "missed" | "sms" | "service" | "slot" | "done";
const SERVICES = [["Coupe femme", "45 min", "42 €"], ["Coupe et brushing", "1 h", "55 €"], ["Couleur", "1 h 30", "dès 55 €"], ["Soin profond", "30 min", "25 €"]] as const;
const SLOTS = ["11:00", "11:30", "14:00", "14:30", "15:30", "17:00"];
const STEPS = ["Un client appelle", "Le salon ne peut pas répondre", "Le SMS part tout seul", "Le client dit ce qu'il lui faut", "Il choisit son créneau"];
const INDEX: Record<Step, number> = { home: 0, ring: 0, missed: 1, sms: 2, service: 3, slot: 4, done: 5 };
const HELP: Record<Step, string> = {
  home: "À vous : appelez le salon", ring: "Ça sonne…", missed: "Personne ne répond", sms: "Ouvrez le lien reçu",
  service: "Choisissez une prestation", slot: "Choisissez votre heure", done: "Rendez-vous réservé",
};

export function TryPhone() {
  const [step, setStep] = useState<Step>("home");
  const [service, setService] = useState(1);
  const [slot, setSlot] = useState("14:00");
  const focus = useRef<HTMLButtonElement>(null);
  const touched = useRef(false);

  useEffect(() => {
    const next: Partial<Record<Step, [Step, number]>> = { ring: ["missed", 2600], missed: ["sms", 2100] };
    const n = next[step];
    if (n) { const t = setTimeout(() => setStep(n[0]), n[1]); return () => clearTimeout(t); }
    if (touched.current) focus.current?.focus({ preventScroll: true });
  }, [step]);
  const go = (s: Step) => { touched.current = true; setStep(s); };
  const call = step === "home" || step === "ring" || step === "missed";
  const at = INDEX[step];

  return (
    <section data-tilt-zone className="night relative overflow-hidden text-white">
      <span aria-hidden className={cx("absolute inset-0 bg-[radial-gradient(60%_55%_at_70%_55%,#7a3a0c_0%,#2a1204_45%,transparent_75%)] transition-opacity duration-700", step === "missed" ? "opacity-100" : "opacity-0")} />
      <div className="relative mx-auto grid max-w-6xl items-center gap-x-16 gap-y-8 px-5 py-16 md:py-24 lg:grid-cols-[1fr_1.05fr]">
        <div>
          <h2 className="caps text-[2rem] md:text-5xl">Vivez-le côté client. <span className="text-signal">Appelez le salon.</span></h2>
          <p className="mt-4 max-w-md text-lg text-white/75">Touchez le bouton vert et laissez-vous guider. C&apos;est exactement ce que vos clients verront.</p>
          <ol className="mt-8 hidden space-y-2 lg:block">
            {STEPS.map((s, i) => (
              <li key={s} aria-current={i === at ? "step" : undefined} className={cx("flex w-fit items-center gap-3 rounded-full py-1.5 pl-1.5 pr-5 font-semibold transition-all duration-500", i === at ? "translate-x-3 bg-white text-ink" : i < at ? "text-white" : "text-white/50")}>
                <span className={cx("grid h-7 w-7 place-items-center rounded-full text-sm transition-colors duration-500", i <= at ? "bg-signal text-ink" : "bg-white/15 text-white/70")}>{i < at ? <Check aria-hidden className="h-4 w-4" strokeWidth={3} /> : i + 1}</span>{s}
              </li>
            ))}
          </ol>
        </div>

        <div className="relative mx-auto w-full max-w-[440px]">
          <p aria-live="polite" key={step} className="slab-in mx-auto mb-6 flex w-fit items-center gap-2 rounded-full bg-white py-1.5 pl-1.5 pr-4 text-sm font-bold text-ink">
            <span className={cx("grid h-6 w-6 place-items-center rounded-full text-xs", step === "missed" ? "bg-[#b4481d] text-white" : step === "done" ? "bg-[#7ad3a0] text-[#14120f]" : "bg-signal text-ink")}>{step === "done" ? <Check aria-hidden className="h-3.5 w-3.5" strokeWidth={3} /> : at + 1}</span>{HELP[step]}
          </p>
          <div className="relative">
            <Phone3D>
              <div className={cx("absolute inset-0 transition-opacity duration-500", call ? "bg-[linear-gradient(180deg,#0f0f11,#29292d)]" : "bg-[radial-gradient(120%_46%_at_90%_8%,rgb(242_140_40/.2),transparent_70%),#0d0d0f]")} />
              <div className={cx("absolute inset-0 bg-[linear-gradient(180deg,#2a1204,#8a3f10)] transition-opacity duration-500", step === "missed" ? "opacity-100" : "opacity-0")} />
              <div className={cx("absolute inset-0 flex flex-col", call ? "text-white" : "text-ink")}>
                <div aria-hidden className="flex items-center justify-between px-6 pt-2 text-[11px] font-semibold"><span>{call ? "10:42" : "10:43"}</span><span>5G</span></div>
                {call && (
                  <div className="flex flex-1 flex-col items-center px-6 pt-16 text-center">
                    <p className="text-sm text-white/75">{step === "home" ? "Prêt à appeler" : step === "ring" ? "Appel en cours…" : "Appel sans réponse"}</p>
                    <p className="mt-1 text-2xl font-extrabold tracking-tight">Salon Camille</p>
                    <p className="tabular mt-1 text-sm text-white/75">{LANGUE === "fr" ? "02 61 91 42 10" : "220 000 000"}</p>
                    <span className={cx("mt-9 grid h-24 w-24 place-items-center rounded-full bg-white/15", step === "ring" && "ring-pulse")}><User aria-hidden className="h-10 w-10" strokeWidth={1.75} /></span>
                    <div className="mt-auto pb-14">
                      {step === "missed" ? <span className="slab-in grid h-[72px] w-[72px] place-items-center rounded-full bg-white/15"><PhoneMissed aria-hidden className="h-8 w-8" /></span>
                        : <button type="button" ref={step === "home" ? focus : undefined} disabled={step === "ring"} onClick={() => go("ring")} aria-label="Appeler le Salon Camille (simulation)"
                          className={cx("grid h-[72px] w-[72px] place-items-center rounded-full text-white transition-[filter] hover:brightness-110 active:brightness-90", step === "ring" ? "phone-shake bg-[#d8183a]" : "call-hint bg-[#1fae5e]")}><Phone aria-hidden className={cx("h-8 w-8", step === "ring" && "rotate-[135deg]")} fill="currentColor" strokeWidth={0} /></button>}
                    </div>
                  </div>
                )}

                {step === "sms" && (
                  <div className="flex flex-1 flex-col px-3">
                    <div className="mt-6 flex flex-col items-center border-b border-ink/10 pb-3"><span className="grid h-10 w-10 place-items-center rounded-full bg-signal text-lg font-bold">S</span><span className="mt-1 text-xs font-medium">Salon Camille</span></div>
                    <div className="slab-in mt-5 max-w-[92%] rounded-2xl rounded-bl-md bg-[#29292d] p-3.5 text-[14px] leading-snug shadow-[0_10px_24px_-10px_#000]">
                      Bonjour, ici le Salon Camille. Désolée, j&apos;étais avec une cliente&nbsp;! Réservez en une minute&nbsp;:
                      <button type="button" ref={focus} onClick={() => go("service")} className="call-hint mt-3 flex min-h-11 w-full items-center justify-between rounded-xl bg-signal whitespace-nowrap px-3 text-left text-[12.5px] font-bold">veanio.fr/r/salon-camille<ChevronRight aria-hidden className="h-4 w-4" /></button>
                    </div>
                  </div>
                )}

                {(step === "service" || step === "slot") && (
                  <div className="scene-in flex flex-1 flex-col" key={step}>
                    <p className="px-4 pt-9 text-xs font-medium text-ink-muted">Salon Camille</p>
                    <p className="px-4 text-xl font-extrabold tracking-tight">{step === "service" ? "Quelle prestation\u00a0?" : "Mardi, à quelle heure\u00a0?"}</p>
                    {step === "service" ? (
                      <div className="mt-4 space-y-2 px-3">
                        {SERVICES.map(([n, d, p], i) => (
                          <button key={n} type="button" ref={i === 0 ? focus : undefined} onClick={() => { setService(i); go("slot"); }}
                            className="key flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-left">
                            <span><span className="block text-[14px] font-bold">{n}</span><span className="text-xs text-ink-muted">{d}</span></span><span className="tabular text-[14px] font-bold">{p}</span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="mt-5 grid grid-cols-2 gap-2.5 px-3">
                        {SLOTS.map((h, i) => <button key={h} type="button" ref={i === 0 ? focus : undefined} onClick={() => { setSlot(h); go("done"); }} className="key tabular h-14 rounded-xl text-[15px] font-bold hover:!bg-signal active:!bg-signal">{h}</button>)}
                        <p className="col-span-2 mt-2 text-center text-xs text-ink-muted">{SERVICES[service][0]}, {SERVICES[service][1]}</p>
                      </div>
                    )}
                  </div>
                )}

                {step === "done" && (
                  <div className="flex flex-1 flex-col items-center px-5 pt-20 text-center">
                    <span className="slab-in grid h-24 w-24 place-items-center rounded-full bg-[#7ad3a0] text-[#14120f]"><Check aria-hidden className="h-12 w-12" strokeWidth={3} /></span>
                    <p className="mt-6 text-2xl font-extrabold leading-tight tracking-tight">Rendez-vous réservé</p>
                    <p className="mt-2 text-sm text-ink-muted">Mardi, {slot}<br />{SERVICES[service][0]}</p>
                    <Link href="/inscription" className={cx(buttonClass("primary", "lg"), "mt-auto w-full")}>Essai gratuit</Link>
                    <button type="button" ref={focus} onClick={() => go("home")} className="mb-5 mt-1 inline-flex h-11 items-center gap-1.5 px-3 text-sm font-medium text-ink-muted hover:text-ink"><RotateCcw aria-hidden className="h-4 w-4" />Recommencer</button>
                  </div>
                )}
              </div>
            </Phone3D>
            {step === "missed" && <div className="absolute left-0 top-[46%] z-30 sm:-left-2"><Slab tone="missed" icon={<PhoneMissed className="h-5 w-5" />} title="Appel manqué" text="Nouveau client, à l'instant" /></div>}
            {step === "sms" && <><div className="absolute left-[30%] top-[52%]"><Shards /></div><div className="absolute right-0 top-[62%] z-30 sm:-right-2"><Slab icon={<MessageSquare className="h-5 w-5" />} title="SMS automatique" text="Envoyé pour vous" /></div></>}
            {step === "done" && <div className="absolute right-0 top-[7%] z-30 sm:-right-4"><Slab tone="ok" icon={<CalendarCheck className="h-5 w-5" />} title="Nouveau rendez-vous" text={`Dans votre agenda, mardi ${slot}`} /></div>}
          </div>
          <p className="mt-4 text-center text-xs text-white/60">Simulation, salon fictif. Aucun appel ni SMS n&apos;est envoyé.</p>
        </div>
      </div>
    </section>
  );
}
