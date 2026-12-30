"use client";
// L'espace de Veanio, en plein écran. Au centre le cerveau et ses modules ; à gauche l'heure et la journée ; à droite ce qu'il a remarqué, puis la conversation.
// Les missions, les automatisations et les connexions s'ouvrent au même endroit.
import { ArrowLeft, History, Maximize2, Minimize2, RotateCcw, SlidersHorizontal, Trash2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Sheet } from "@/components/agenda/Sheet";
import { ThreadLoader } from "@/components/motion";
import { ago } from "@/components/shell/ActivityList";
import { Alert, Button, Skeleton, Tabs, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { Composer, QuickChips, Turns, quickFor, useTalk, type Past } from "./conversation";
import { FreeTalk, WorkChips } from "./FreeTalk";
import { Noticed, PilotSheet, Tasks, usePilot } from "./Pilot";
import { Automations } from "./Automations";
import { Connect } from "./Connect";
import { Clock, DayPanel, useNow, useToday, useWide } from "./Day";
import { Core, useModules } from "./core/Core";
import { Missions } from "./Missions";
import { Voice } from "./Voice";

const VIEWS = ["veanio", "missions", "automatisations", "connexions"] as const;
type View = (typeof VIEWS)[number];

export function Assistant({ talking = false }: { talking?: boolean }) {
  const me = useMe(), toast = useToast(), talk = useTalk(), { status: s, turns } = talk;
  const [voice, setVoice] = useState(talking), [rules, setRules] = useState<string | null>(null), { list: modules } = useModules();
  const pilot = usePilot(), router = useRouter(), params = useSearchParams(), wanted = params.get("reglages"), view = VIEWS.find((v) => v === params.get("vue")) ?? "veanio";
  // Un onglet s'ouvre propre : seules les réponses données depuis qu'on y est s'affichent ; toute la conversation reste dans « Veanio ».
  const since = useRef({ view, at: 0 });
  if (since.current.view !== view) since.current = { view, at: talk.turns.length };
  const show = (v: View) => router.replace(v === "veanio" ? "/app/assistant" : `/app/assistant?vue=${v}`, { scroll: false });
  useEffect(() => { if (wanted) { setVoice(false); setRules(["memoire", "journal"].includes(wanted) ? wanted : "autonomie"); router.replace("/app/assistant"); } }, [wanted, router]);
  // L'icône de l'application ouvre directement l'écran vocal.
  const speak = params.get("parler") !== null;
  useEffect(() => { if (speak) { setVoice(true); router.replace("/app/assistant"); } }, [speak, router]);
  const { load: look } = pilot, wide = useWide();
  const tabs = () => <Tabs label="Espace de Veanio" value={view} onChange={show} items={[{ value: "veanio", label: "Veanio" }, { value: "missions", label: "Missions", count: modules?.find((m) => m.key === "missions")?.count || undefined }, { value: "automatisations", label: "Automatisations" }, { value: "connexions", label: "Connexions" }]} />;
  const [past, setPast] = useState<Past[] | "wait" | null>(null);
  const openPast = () => { setPast("wait"); api<Past[]>("/assistant/history").then(setPast).catch((e) => { setPast(null); toast(errorMessage(e), "error"); }); };
  const forget = async () => { try { await api("/assistant/history", { method: "DELETE" }); setPast([]); toast("Historique effacé"); } catch (e) { toast(errorMessage(e), "error"); } };

  // Le clavier du téléphone réduit la hauteur visible : la zone d'écriture reste au-dessus.
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const fit = () => page.current?.style.setProperty("--seen", `${Math.round(v.height)}px`);
    fit(); v.addEventListener("resize", fit);
    return () => v.removeEventListener("resize", fit);
  }, [s]);
  const now = useNow(), day = useToday(), zone = me.tenant.timezone, [big, setBig] = useState(false);
  useEffect(() => { const on = () => setBig(!!document.fullscreenElement); document.addEventListener("fullscreenchange", on); return () => document.removeEventListener("fullscreenchange", on); }, []);
  const whole = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => toast("Votre navigateur ne permet pas le plein écran", "error")); };

  if (talk.error) return <div className="mx-auto max-w-xl space-y-4 p-6"><Alert>{talk.error}</Alert><Link href="/app" className="font-medium underline underline-offset-2">Revenir à l&apos;accueil</Link></div>;
  if (!s) return <div className="cockpit cockpit-page night"><ThreadLoader className="h-full" label="Veanio arrive…" /></div>;
  const ai = s.available && s.enabled, list = quickFor("", null, s.numbers), p = pilot.state, home = view === "veanio", chat = turns.length > 0, first = me.user.full_name.split(" ")[0];
  const mood = !p?.ready ? "que voulez-vous savoir ?" : p.pause ? "je suis en pause." : p.initiatives.length ? "voici ce que je vous propose." : "tout est à jour.";
  const quiet = p?.ready && (p.pause || !p.initiatives.length);
  const write = (
    <div className="mx-auto w-full max-w-2xl px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-2">
      {home && !chat && <QuickChips list={list} busy={talk.busy} onPick={talk.quick} lead={<WorkChips vertical={me.tenant.vertical} busy={talk.busy} onAsk={(q) => talk.ask(q)} />} />}
      <Composer talk={talk} photo onVoice={() => setVoice(true)} className="mt-2 !border-line-strong" />
      <p className="mt-2 text-center text-xs leading-snug text-ink-muted">{ai ? <>{s.used} question{s.used > 1 && "s"} sur {s.limit} ce mois-ci, vérifiez les réponses. <Link href="/app/assistant?vue=connexions#ia" className="underline">Modèles</Link></>
        : "Compris dans votre abonnement."}</p>
    </div>
  );
  const free = !ai && s.available && s.can_enable && <FreeTalk limit={s.limit} onDone={talk.load} />;
  const ideas = <><Noticed pilot={pilot} />{quiet && <p className="rounded-card bg-surface p-4 text-ink-muted shadow-card">{p.pause ? "Je suis en pause : je ne remarque rien et je n'agis pas seul." : "Rien à signaler pour l'instant. Je vous préviens si un créneau se libère ou si quelqu'un attend une réponse."}</p>}<Tasks pilot={pilot} /></>;
  return (
    <div ref={page} className="cockpit cockpit-page night">
      <header className="relative z-10 flex shrink-0 items-center gap-2 px-2 pt-[calc(env(safe-area-inset-top)+0.35rem)] lg:px-5">
        <Link href="/app" data-chrome aria-label="Revenir à l'accueil" title="Revenir à l'accueil" className="press grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-sunken hover:text-ink"><ArrowLeft aria-hidden className="h-5 w-5" /></Link>
        <h1 className="min-w-0 flex-1 truncate px-1 font-semibold tracking-tight">Veanio<span className="max-sm:hidden">, votre assistant</span></h1>
        <div className="hidden lg:block">{tabs()}</div>
        <div className="flex shrink-0 justify-end gap-1 lg:flex-1">{chat && <Tool label="Recommencer" Icon={RotateCcw} onClick={talk.clear} />}<Tool label="Historique" Icon={History} onClick={openPast} />{p?.ready && <Tool label="Autonomie et mémoire" Icon={SlidersHorizontal} onClick={() => setRules("autonomie")} />}<span className="hidden lg:block"><Tool label={big ? "Quitter le plein écran" : "Plein écran"} Icon={big ? Minimize2 : Maximize2} onClick={whole} /></span></div>
      </header>
      <div className="relative z-10 shrink-0 px-3 lg:hidden">{tabs()}</div>

      {home ? (
        <div className="cockpit-side relative min-h-0 flex-1 lg:grid lg:grid-cols-[300px_minmax(0,1fr)_360px] lg:!overflow-hidden xl:grid-cols-[330px_minmax(0,1fr)_400px]">
          {wide && <aside aria-label="Votre journée" className="cockpit-side space-y-6 px-6 pb-6 pt-4"><Clock now={now} zone={zone} /><DayPanel d={day.d} off={day.off} now={now} zone={zone} /></aside>}
          <div className="flex min-h-0 flex-col lg:h-full">
            {!wide && !chat && <div className="flex items-end justify-between gap-4 px-4 pt-3"><Clock now={now} zone={zone} /><p className="max-w-[46%] pb-0.5 text-right text-sm leading-snug text-ink-muted">Bonjour {first}, {mood}</p></div>}
            {/* Dès qu'on parle, la conversation prend la place du cerveau : un devis ou un plan se lit en grand, au milieu. */}
            {chat ? <section aria-label="Conversation" className={cx(wide && "cockpit-side min-h-0 flex-1")}><div className="mx-auto w-full max-w-2xl space-y-5 px-4 pb-6 pt-5"><Turns talk={talk} />{free}</div></section> : <>
              {wide && <p className="px-6 pt-5 text-center text-xl font-semibold tracking-[-0.02em] xl:text-2xl">{`Bonjour ${first}, ${mood}`}</p>}
              <Core talk={talk} modules={modules} ideas={p?.ready && !p.pause ? p.initiatives.length : 0} onTalk={() => setVoice(true)} className={cx("px-3", wide ? "min-h-0 flex-1" : "h-[min(56dvh,500px)] min-h-[410px]")} /></>}
            {wide && write}
          </div>
          {wide ? <aside aria-label="Ce que Veanio propose" className="cockpit-side space-y-6 px-6 pb-6 pt-4">{!chat && free}{ideas}</aside>
            : !chat && <div className="space-y-6 px-4 pb-6 pt-5">{free}{ideas}<DayPanel d={day.d} off={day.off} now={now} zone={zone} /></div>}
        </div>
      ) : (
        <div className="cockpit-side relative min-h-0 flex-1"><div className="mx-auto max-w-3xl space-y-6 px-4 pb-6 pt-5">
          {view === "missions" && <Missions talk={talk} wanted={params.get("mission")} />}
          {view === "automatisations" && <Automations talk={talk} />}
          {view === "connexions" && <Connect />}
          <Turns talk={talk} from={since.current.at} />
        </div></div>
      )}
      {(!home || !wide) && <div className="relative z-10 shrink-0 border-t border-line bg-paper/90">{write}</div>}

      {voice && <Voice talk={talk} name={first} onClose={() => { setVoice(false); look(); }} />}
      {rules && <PilotSheet pilot={pilot} first={rules} onClose={() => setRules(null)} />}
      {past && <Sheet title="Historique" subtitle="Vos demandes des 30 derniers jours, visibles par vous seul" onClose={() => setPast(null)} footer={past !== "wait" && past.length > 0 && <Button variant="ghost" size="sm" icon={<Trash2 className="h-4 w-4" />} onClick={forget}>Tout effacer</Button>}>
        {past === "wait" ? <Skeleton className="h-48" /> : past.length === 0 ? <p className="text-ink-muted">Aucune demande pour l&apos;instant.</p> : (
          <ul className="-my-2 divide-y divide-line">{past.map((p) => <li key={p.id}><button type="button" onClick={() => { talk.reopen(p); setPast(null); }} className="press-soft w-full py-3 text-left"><span className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate font-medium">{p.question}</span><span className="shrink-0 text-xs text-ink-muted">{ago(p.at)}</span></span><span className="line-clamp-2 text-sm text-ink-muted">{p.text}</span></button></li>)}</ul>)}
      </Sheet>}
    </div>
  );
}

/** Une icône ; son nom s'affiche au survol et se lit à voix haute. */
const Tool = ({ label, Icon, onClick }: { label: string; Icon: LucideIcon; onClick: () => void }) => <button type="button" onClick={onClick} aria-label={label} title={label} className="press grid h-11 w-11 place-items-center rounded-full text-ink-muted hover:bg-sunken hover:text-ink"><Icon aria-hidden className="h-[18px] w-[18px]" /></button>;
