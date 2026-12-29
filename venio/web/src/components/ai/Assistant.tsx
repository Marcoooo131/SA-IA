"use client";
// L'espace de Veanio : le cerveau et ses modules, ce qu'il a remarqué, la conversation ; puis ses missions, ses automatisations et ses connexions.
import { History, RotateCcw, SlidersHorizontal, Trash2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Sheet } from "@/components/agenda/Sheet";
import { PageSkeleton } from "@/components/motion";
import { ago } from "@/components/shell/ActivityList";
import { Alert, Button, Skeleton, Tabs, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { Composer, QuickChips, Turns, quickFor, useTalk, type Past } from "./conversation";
import { Noticed, PilotSheet, Tasks, usePilot } from "./Pilot";
import { Automations } from "./Automations";
import { Connect } from "./Connect";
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
  const { load: look } = pilot;
  const [past, setPast] = useState<Past[] | "wait" | null>(null);
  const openPast = () => { setPast("wait"); api<Past[]>("/assistant/history").then(setPast).catch((e) => { setPast(null); toast(errorMessage(e), "error"); }); };
  const forget = async () => { try { await api("/assistant/history", { method: "DELETE" }); setPast([]); toast("Historique effacé"); } catch (e) { toast(errorMessage(e), "error"); } };

  if (talk.error) return <Alert>{talk.error}</Alert>;
  if (!s) return <PageSkeleton rows={4} />;
  const ai = s.available && s.enabled, list = quickFor("", null, s.numbers), p = pilot.state;
  const mood = !p?.ready ? "que voulez-vous savoir ?" : p.pause ? "je suis en pause." : p.initiatives.length ? "voici ce que je vous propose." : "tout est à jour.";
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-12rem)] max-w-3xl flex-col gap-5">
      <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h1 className="text-xl font-semibold tracking-tight md:text-2xl">Veanio, votre assistant</h1><p className={cx("mt-1 text-ink-muted", turns.length > 0 && "hidden md:block")}>{turns.length ? "Rien ne part sans votre accord, sauf ce que vous avez autorisé." : `Bonjour ${me.user.full_name.split(" ")[0]}, ${mood}`}</p></div>
        <div className="flex shrink-0 gap-1.5">{turns.length > 0 && <Tool label="Recommencer" Icon={RotateCcw} onClick={talk.clear} />}<Tool label="Historique" Icon={History} onClick={openPast} />{p?.ready && <Tool label="Autonomie et mémoire" Icon={SlidersHorizontal} onClick={() => setRules("autonomie")} />}</div></div>
      <Tabs label="Espace de Veanio" value={view} onChange={show} items={[{ value: "veanio", label: "Veanio" }, { value: "missions", label: "Missions", count: modules?.find((m) => m.key === "missions")?.count || undefined }, { value: "automatisations", label: "Automatisations" }, { value: "connexions", label: "Connexions" }]} />
      {view === "veanio" && <Core talk={talk} modules={modules} ideas={p?.ready && !p.pause ? p.initiatives.length : 0} onTalk={() => setVoice(true)} />}
      {view === "missions" && <Missions talk={talk} wanted={params.get("mission")} />}
      {view === "automatisations" && <Automations talk={talk} />}
      {view === "connexions" && <Connect />}
      {view === "veanio" && turns.length === 0 && <><Noticed pilot={pilot} /><Tasks pilot={pilot} /><section aria-labelledby="demander"><h2 id="demander" className="mb-3 text-lg font-semibold">Demandez-moi</h2><ul className="flex flex-wrap gap-2">{list.map(([k, l, Icon]) => <li key={k}><button type="button" onClick={() => talk.quick(k, l)} className="press inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-sm font-medium"><Icon aria-hidden className="h-4 w-4 text-signal-strong" />{l}</button></li>)}</ul></section></>}
      <Turns talk={talk} from={view === "veanio" ? 0 : since.current.at} className="flex-1" />
      {view === "veanio" && turns.length > 0 && <QuickChips list={list} busy={talk.busy} onPick={talk.quick} />}
      <Composer talk={talk} onVoice={() => setVoice(true)} className="sticky bottom-[calc(var(--tabbar,0px)+0.75rem)] shadow-float" />
      <p className="text-center text-xs text-ink-muted">{ai ? <>{s.used} question{s.used > 1 && "s"} sur {s.limit} ce mois-ci. Les réponses peuvent contenir des erreurs, vérifiez avant de confirmer. <Link href="/app/assistant?vue=connexions#ia" className="underline">Choisir les modèles</Link></>
        : "Réponses immédiates et comprises dans votre abonnement. Il reconnaît les demandes courantes, écrites simplement."}{!ai && s.available && s.can_enable && <> <Link href="/app/assistant?vue=connexions#ia" className="underline">Aller plus loin avec l&apos;IA</Link></>}</p>
      {voice && <Voice talk={talk} name={me.user.full_name.split(" ")[0]} onClose={() => { setVoice(false); look(); }} />}
      {rules && <PilotSheet pilot={pilot} first={rules} onClose={() => setRules(null)} />}
      {past && <Sheet title="Historique" subtitle="Vos demandes des 30 derniers jours, visibles par vous seul" onClose={() => setPast(null)} footer={past !== "wait" && past.length > 0 && <Button variant="ghost" size="sm" icon={<Trash2 className="h-4 w-4" />} onClick={forget}>Tout effacer</Button>}>
        {past === "wait" ? <Skeleton className="h-48" /> : past.length === 0 ? <p className="text-ink-muted">Aucune demande pour l&apos;instant.</p> : (
          <ul className="-my-2 divide-y divide-line">{past.map((p) => <li key={p.id}><button type="button" onClick={() => { talk.reopen(p); setPast(null); }} className="press-soft w-full py-3 text-left"><span className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate font-medium">{p.question}</span><span className="shrink-0 text-xs text-ink-muted">{ago(p.at)}</span></span><span className="line-clamp-2 text-sm text-ink-muted">{p.text}</span></button></li>)}</ul>)}
      </Sheet>}
    </div>
  );
}

/** Une icône sur téléphone, avec son nom sur grand écran. */
const Tool = ({ label, Icon, onClick }: { label: string; Icon: LucideIcon; onClick: () => void }) => <button type="button" onClick={onClick} aria-label={label} title={label} className="press inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-control border border-line-strong bg-surface text-sm font-medium md:h-9 md:px-3"><Icon aria-hidden className="h-4 w-4" /><span className="hidden md:inline">{label}</span></button>;
