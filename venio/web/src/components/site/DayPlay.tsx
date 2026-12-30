"use client";
// La journée à jouer : neuf moments, un geste à chaque fois, dans des écrans simplifiés de l'espace pro.
// Tout se passe dans la page : aucun compte, aucun envoi, noms et chiffres fictifs.
import { Cta } from "@/components/site/Cta";
import { ArrowLeft, ArrowRight, Check, Gift, PhoneMissed, Phone, RotateCcw, Sparkles, UserRound } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Task } from "@/components/ai/Pilot";
import { DayThread, type Stop } from "@/components/dashboard/DayThread";
import { DemoContact } from "@/components/site/DemoContact";
import { Guide } from "@/components/site/demo/Guide";
import { client, guide, idees, type Did, type Monde } from "@/components/site/demo/moteur";
import { useConversationDemo } from "@/components/site/demo/useConversationDemo";
import { Button, SmsBubble, buttonClass, cx } from "@/components/ui";
import { PLAYS, DAYS, type Play } from "@/content/journees";
import { SECTORS } from "@/content/secteurs";
import { demoFinished } from "@/lib/demoContact";
import { passage, type Passage } from "@/lib/passage";

const iso = (min: number) => new Date(Date.UTC(2027, 0, 12, 0, min)).toISOString();
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const STEPS: [number, string][] = [[510, "Vous ouvrez votre espace"], [540, "Le téléphone sonne"], [545, "Un appel à rattraper"], [600, "Le client réserve"], [605, "Sa fiche se remplit"], [660, "Une place se libère"], [840, "Ceux qu'on ne voit plus"], [960, "La fidélité"], [1080, "Votre journée"]];
const EcranAssistant = dynamic(() => import("@/components/site/demo/EcranAssistant").then((m) => m.EcranAssistant), { ssr: false });
const TACHES: Task[] = [{ id: "t1", title: "Commander ce qui manque", due_on: null, due_at: null, urgent: false, done: false }, { id: "t2", title: "Rappeler le comptable", due_on: null, due_at: null, urgent: false, done: false }];
const isDone = (i: number, d: Did) => [d.open, d.rang, d.recall, d.slot, d.note, d.fill !== undefined, d.wrote, d.gift, true][i];

const box = "rounded-card border border-line bg-surface";
function Row({ time, name, what, fresh }: { time: string; name: string; what: string; fresh?: boolean }) {
  return <li className={cx("flex items-center gap-4 px-4 py-3", fresh && "slab-in bg-success-soft/50")}><span className="tabular w-12 shrink-0 font-semibold">{time}</span><span className="min-w-0"><span className="block font-medium">{name}</span><span className="block text-sm text-ink-muted">{what}</span></span>{fresh && <span className="ml-auto shrink-0 text-sm font-medium text-success">Nouveau</span>}</li>;
}

export function DayPlay() {
  const [id, setId] = useState("coiffure");
  const [step, setStep] = useState(0);
  const [did, setDid] = useState<Did>({ picked: [] });
  const [taps, setTaps] = useState(0), [depuis, setDepuis] = useState<{ x: number; y: number } | null>(null), [taches, setTaches] = useState(TACHES);
  const head = useRef<HTMLHeadingElement>(null), chips = useRef<HTMLDivElement>(null), moved = useRef(false);
  const p = PLAYS.find((x) => x.id === id)!, metier = SECTORS.find((s) => s.id === id)!.metier;
  useEffect(() => { const m = new URLSearchParams(window.location.search).get("metier"); if (PLAYS.some((x) => x.id === m)) setId(m!); }, []);
  useEffect(() => { const e = chips.current?.querySelector<HTMLElement>("[aria-pressed=true]"); if (e && chips.current) chips.current.scrollLeft = e.offsetLeft - 20; }, [id]);
  useEffect(() => { if (moved.current) head.current?.focus({ preventScroll: false }); }, [step]);
  const counted = useRef(new Set<Passage>());
  const count = (e: Passage) => { if (!counted.current.has(e)) { counted.current.add(e); passage(e); } };
  const act = (d: Partial<Did>) => { count("jeu"); setDid((x) => ({ ...x, ...d })); setTaps((n) => n + 1); };
  const go = (i: number) => { moved.current = true; setStep(i); if (i === STEPS.length - 1) { count("jeu_fin"); demoFinished(); } };
  const restart = (next = id) => { moved.current = false; setId(next); setStep(0); setDid({ picked: [] }); setTaps(0); setTaches(TACHES); talk.clear(); };

  const [now, title] = STEPS[step], done = !!isDone(step, did), last = step === STEPS.length - 1;
  const reached = STEPS.findIndex((_, i) => !isDone(i, did)), upTo = reached < 0 ? STEPS.length - 1 : reached;
  let day: [number, string, string][] = p.stops.filter(([m]) => m !== p.lost || step < 5);
  if (did.slot !== undefined && step >= 3) day.push([did.slot, p.caller, p.need]);
  if (did.fill && step >= 5) day.push([p.lost, p.fill[0], p.fill[1]]);
  // Ce qui a été demandé à l'assistant change aussi la journée.
  day = [...day, ...(did.plus ?? [])].map(([m, n, w]): [number, string, string] => [did.bouge?.[n] ?? m, n, w]).filter(([, n]) => !did.hors?.includes(n)).sort((a, b) => a[0] - b[0]);
  const stops: Stop[] = day.map(([m, name, what]) => ({ id: `${m}${name}`, at: iso(m), name, what, done: m + 30 < now }));

  const monde: Monde = { p, jour: day, now, step, did }, aide = guide(monde), talk = useConversationDemo(monde, act);

  return (
    <div className="space-y-5">
      <div ref={chips} role="group" aria-label="Choisissez un métier" className="relative -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">{PLAYS.map((x) => (
        <button key={x.id} type="button" aria-pressed={x.id === id} onClick={() => restart(x.id)} className={cx("press min-h-11 shrink-0 rounded-full border px-4 font-medium transition-colors", x.id === id ? "border-ink bg-ink text-white" : "border-line-strong bg-surface text-ink hover:border-ink/40")}>{DAYS.find((d) => d.id === x.id)!.label}</button>))}</div>

      <div className="overflow-hidden rounded-frame border border-line bg-paper shadow-card">
        <div className="night-panel px-1 pb-3 pt-5 md:px-4">
          <div className="flex items-start justify-between gap-3 px-4"><p className="font-display text-2xl font-semibold md:text-3xl"><span className="tabular">{hm(now)}</span></p>
            <button type="button" onClick={() => restart()} className="press inline-flex min-h-11 items-center gap-2 rounded-full border border-white/25 px-4 text-sm font-medium"><RotateCcw aria-hidden className="h-4 w-4" />Recommencer</button></div>
          <div className="mt-3"><DayThread key={id} stops={step === 0 && !did.open ? [] : stops} tz="UTC" now={Date.parse(iso(now))} label="Journée simulée" /></div>
        </div>
        <ol className="flex gap-1 px-4 pt-4 md:px-8" aria-label="Moments de la journée">{STEPS.map(([m, t], i) => (
          <li key={m} className="flex-1"><button type="button" disabled={i > upTo} onClick={() => go(i)} aria-current={i === step ? "step" : undefined} aria-label={`${hm(m)}, ${t}`} className="group flex h-8 w-full items-center disabled:cursor-default"><span className={cx("h-1.5 w-full rounded-full transition-colors", i === step ? "bg-signal" : i < upTo || (i === upTo && isDone(i, did)) ? "bg-ink" : "bg-line-strong/60")} /></button></li>))}</ol>

        <div className="px-4 pb-6 md:px-8 md:pb-8">
          <p className="text-sm text-ink-muted">Moment {step + 1} sur {STEPS.length}</p>
          <h3 ref={head} tabIndex={-1} className="mt-1 font-display text-3xl font-semibold text-ink !outline-none md:text-4xl">{title}</h3>
          <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10">
          <Guide dit={aide.dit} bouton={aide.bouton} idees={idees(monde).length} cache={!!depuis} onFaire={() => { if (aide.faire) act(aide.faire); }} onOuvrir={(d) => { count("jeu"); setDepuis(d); }} />
          <div key={`${id}${step}`} className="fade-in min-h-[300px] space-y-4 lg:order-first" aria-live="polite"><Moment i={step} p={p} did={did} act={act} count={day.length} day={day} taps={taps} metier={metier} trade={DAYS.find((d) => d.id === id)!.label} setPicked={(picked) => setDid((x) => ({ ...x, picked }))} /></div>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            {step > 0 && <Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />} onClick={() => go(step - 1)}>Avant</Button>}
            {!last && done && <Button size="lg" onClick={() => go(step + 1)}>Aller à {hm(STEPS[step + 1][0])}<ArrowRight aria-hidden className="h-4 w-4" /></Button>}
          </div>
        </div>
      </div>
      {depuis && <EcranAssistant monde={monde} act={act} talk={talk} metier={metier} depuis={depuis} taches={[taches, setTaches]} onClose={() => setDepuis(null)} />}
      <p className="text-sm text-ink-muted">Journée simulée : noms et chiffres fictifs, rien n&apos;est envoyé. Nous ne gardons vos coordonnées que si vous les laissez pour être rappelé.</p>
    </div>
  );
}

type MomentProps = { i: number; p: Play; did: Did; act: (d: Partial<Did>) => void; count: number; day: [number, string, string][]; taps: number; metier: string; trade: string; setPicked: (x: string[]) => void };
function Moment({ i, p, did, act, count, day, taps, metier, trade, setPicked }: MomentProps) {
  const Say = ({ children }: { children: React.ReactNode }) => <p className="text-lg text-ink-muted">{children}</p>;
  const Ok = ({ children }: { children: React.ReactNode }) => <p className="slab-in flex items-start gap-3 rounded-card bg-success-soft p-4 text-ink"><Check aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-success" />{children}</p>;
  if (i === 0) return <><Say>Bonjour {p.pro}. Un coup d&apos;œil avant de commencer.</Say>
    {!did.open ? <Button size="lg" onClick={() => act({ open: true })}>Voir ma journée</Button>
      : <ul className={cx(box, "divide-y divide-line overflow-hidden")}>{day.map(([m, n, w]) => <Row key={m} time={hm(m)} name={n} what={w} />)}</ul>}</>;
  if (i === 1) return <><Say>{p.busy}</Say>
    {!did.rang ? <div className={cx(box, "flex flex-wrap items-center gap-4 p-5")}><span className="pulse-ring grid h-12 w-12 place-items-center rounded-full bg-signal-soft text-signal-strong"><Phone aria-hidden className="h-5 w-5" /></span><p className="min-w-0 flex-1 basis-40"><span className="block font-semibold">Numéro inconnu</span><span className="text-ink-muted">Ça sonne…</span></p><Button size="lg" onClick={() => act({ rang: true })}>Laisser sonner</Button></div>
      : <><SmsBubble sender="Votre nom" time="reçu par l'appelant">Bonjour, nous n&apos;avons pas pu répondre. Dites-nous ce qu&apos;il vous faut et choisissez votre créneau ici : veanio.fr/c/exemple</SmsBubble><Ok>Le SMS est parti tout seul. Vous n&apos;avez rien lâché.</Ok></>}</>;
  if (i === 2) return <><Say>L&apos;appel vous attend dans votre boîte. À vous de choisir.</Say>
    <div className={cx(box, "p-5")}><p className="flex items-center gap-3"><PhoneMissed aria-hidden className="h-5 w-5 text-signal-strong" /><span className="font-semibold">Appel manqué à 09:00</span></p><p className="mt-1 text-ink-muted">SMS reçu, lien pas encore ouvert.</p>
      {!did.recall && <div className="mt-4 flex flex-wrap gap-2"><Button onClick={() => act({ recall: "call" })}>Rappeler</Button><Button variant="secondary" onClick={() => act({ recall: "wait" })}>Laisser le SMS faire</Button></div>}</div>
    {did.recall === "call" && <Ok><span>{p.caller} décroche : {p.says} Vous lui dites d&apos;ouvrir le lien, et l&apos;appel est noté comme rappelé.</span></Ok>}
    {did.recall === "wait" && <Ok><span>Vous continuez votre travail. L&apos;appel reste dans « À traiter » tant que personne n&apos;a réservé.</span></Ok>}</>;
  if (i === 3) return <><Say>{did.slot === undefined ? `Mettez-vous à la place de ${p.caller} : ${p.need}. Quelle heure ?` : "Voici ce que vous voyez, vous."}</Say>
    {did.slot === undefined ? <div className="grid grid-cols-3 gap-2">{p.slots.map((m) => <button key={m} type="button" onClick={() => act({ slot: m })} className="press tabular min-h-14 rounded-control border border-line-strong bg-surface text-lg font-semibold hover:border-ink">{hm(m)}</button>)}</div>
      : <><ul className={cx(box, "divide-y divide-line overflow-hidden")}>{day.map(([m, n, w]) => <Row key={m} time={hm(m)} name={n} what={w} fresh={n === p.caller} />)}</ul><p className="text-ink-muted">Confirmation envoyée, rappel prévu avant le rendez-vous. Ce créneau n&apos;est plus proposé à personne.</p></>}</>;
  if (i === 4) return <><Say>Personne n&apos;a rien tapé : tout vient des réponses de {p.caller}.</Say>
    <div className={cx(box, "p-5")}><div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-full bg-sunken"><UserRound aria-hidden className="h-5 w-5" /></span><p><span className="block font-semibold">{p.caller}</span><span className="text-sm text-ink-muted">{p.need}{did.slot !== undefined && `, aujourd'hui à ${hm(did.slot)}`}</span></p></div>
      <dl className="mt-4 divide-y divide-line border-t border-line">{p.qa.map(([q, a]) => <div key={q} className="flex justify-between gap-4 py-2.5"><dt className="text-ink-muted">{q}</dt><dd className="text-right font-medium">{a}</dd></div>)}{did.note && <div className="slab-in flex justify-between gap-4 py-2.5"><dt className="text-ink-muted">Note privée</dt><dd className="text-right font-medium">{did.note}</dd></div>}</dl></div>
    {!did.note ? <div><p className="mb-2 font-medium">Ajoutez une note pour la prochaine fois</p><div className="flex flex-wrap gap-2">{p.notes.map((n) => <Button key={n} variant="secondary" onClick={() => act({ note: n })}>{n}</Button>)}</div></div> : <Ok>Toute votre équipe la verra, jamais le client.</Ok>}</>;
  if (i === 5) { const lost = p.stops.find(([m]) => m === p.lost)!; return <><Say>{client(p, lost[1])} annule. L&apos;assistant a une idée.</Say>
    <div className={cx(box, "border-signal/50 p-5")}><p className="flex items-center gap-2 font-semibold"><Sparkles aria-hidden className="h-5 w-5 text-signal-strong" />{hm(p.lost)} est libre. Je la propose à {p.fill[0]} ?</p><p className="mt-1.5 text-ink-muted">{p.fill[2]} {p.fill[1]}.</p>
      {did.fill === undefined && <div className="mt-4 flex gap-2"><Button icon={<Check className="h-4 w-4" />} onClick={() => act({ fill: true })}>Confirmer</Button><Button variant="secondary" onClick={() => act({ fill: false })}>Non merci</Button></div>}</div>
    {did.fill === true && <Ok><span>{p.fill[0]} accepte, la place est reprise. L&apos;assistant prépare, vous décidez : rien ne part sans votre accord.</span></Ok>}
    {did.fill === false && <Ok><span>Rien n&apos;est parti. Le créneau reste ouvert à la réservation sur votre page.</span></Ok>}</>; }
  if (i === 6) return <><Say>Trois personnes ne sont pas revenues. À qui écrivez-vous ?</Say>
    <ul className={cx(box, "divide-y divide-line overflow-hidden")}>{p.back.map(([n, s]) => { const on = did.picked.includes(n); return <li key={n}><label className={cx("flex min-h-14 items-center gap-3 px-4 py-2.5", !did.wrote && "cursor-pointer")}><input type="checkbox" checked={on} disabled={did.wrote} onChange={() => setPicked(on ? did.picked.filter((x) => x !== n) : [...did.picked, n])} className="h-5 w-5 accent-[var(--color-ink)]" /><span><span className="block font-medium">{n}</span><span className="text-sm text-ink-muted">{s}</span></span></label></li>; })}</ul>
    {!did.wrote ? <Button size="lg" disabled={did.picked.length === 0} onClick={() => act({ wrote: true })}>{did.picked.length ? `Préparer ${did.picked.length > 1 ? `${did.picked.length} messages` : "le message"}` : "Choisissez au moins une personne"}</Button>
      : <><SmsBubble sender="Votre nom" time="à relire">Bonjour {did.picked[0]}, cela fait un moment ! Si vous voulez revenir, mes créneaux sont ici : veanio.fr/votre-nom</SmsBubble><Ok>Le message est prêt. Vous le relisez, vous le changez si vous voulez, puis vous l&apos;envoyez.</Ok></>}</>;
  if (i === 7) return <><Say>{p.loyal.name} vous montre sa carte sur son téléphone.</Say>
    <div className="overflow-hidden rounded-card bg-ink p-5 text-white"><p className="flex items-center justify-between font-semibold"><span>Carte de {p.loyal.name}</span><Gift aria-hidden className="h-5 w-5 text-signal" /></p>
      <div className="mt-4 grid max-w-xs grid-cols-5 gap-2.5" aria-hidden>{Array.from({ length: 10 }, (_, k) => <span key={k} className={cx("grid aspect-square place-items-center rounded-full border-2", k < 9 || did.gift ? "border-signal bg-signal text-ink" : "border-white/40", k === 9 && did.gift && "pop")}>{(k < 9 || did.gift) && <Check className="h-4 w-4" />}</span>)}</div>
      <p className="mt-4 text-white/80">{did.gift ? `${p.loyal.line} : ${p.loyal.gift.charAt(0).toLowerCase()}${p.loyal.gift.slice(1)}.` : "Il manque un tampon."}</p></div>
    {!did.gift ? <Button size="lg" onClick={() => act({ gift: true })}>Scanner la carte</Button> : <Ok>Carte pleine. La récompense s&apos;affiche chez vous et sur son téléphone, dans Google Wallet.</Ok>}</>;
  const lines: [string, string][] = [[`${count}`, "rendez-vous dans la journée"], ["1", "appel manqué, devenu un rendez-vous"], [did.fill ? "1" : "0", did.fill ? "place libérée, reprise" : "place reprise : vous avez préféré attendre"], [`${did.picked.length}`, did.picked.length > 1 ? "messages prêts pour des clients perdus de vue" : "message prêt pour un client perdu de vue"]];
  return <><Say>Vous avez touché l&apos;écran {taps} fois.</Say>
    <dl className={cx(box, "divide-y divide-line")}>{lines.map(([n, l]) => <div key={l} className="flex items-baseline gap-4 px-5 py-3.5"><dt className="order-2 text-ink-muted">{l}</dt><dd className="tabular order-1 w-8 shrink-0 text-3xl font-semibold text-ink">{n}</dd></div>)}</dl>
    <p className="text-lg font-medium text-ink">À vous de faire la vraie, avec vos prestations et vos horaires.</p>
    <div className="flex flex-wrap gap-3"><Cta href={`/inscription?metier=${metier}`} tone="ink">Essai gratuit</Cta><Link href="/contact?sujet=demo" className={buttonClass("secondary", "lg")}>Prendre rendez-vous avec nous</Link></div>
    <DemoContact trade={trade} /></>;
}
