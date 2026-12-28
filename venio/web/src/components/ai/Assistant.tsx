"use client";
// L'espace de Veanio : lui parler, ce qu'il a remarqué, les tâches, puis la conversation. Historique de 30 jours, autonomie et mémoire dans les panneaux.
import { History, SlidersHorizontal, Trash2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Sheet } from "@/components/agenda/Sheet";
import { PageSkeleton } from "@/components/motion";
import { ago } from "@/components/shell/ActivityList";
import { Alert, Button, Card, ConfirmDialog, Skeleton, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { Composer, QuickChips, Turns, quickFor, useConversation, type Past } from "./conversation";
import { Noticed, PilotSheet, Tasks, usePilot } from "./Pilot";
import { Voice, VoiceCard } from "./Voice";

export function Assistant({ talking = false }: { talking?: boolean }) {
  const me = useMe(), toast = useToast(), talk = useConversation(), { status: s, turns } = talk;
  const [asking, setAsking] = useState(false), [voice, setVoice] = useState(talking), [rules, setRules] = useState(false);
  const pilot = usePilot(), router = useRouter(), wanted = useSearchParams().get("reglages");
  useEffect(() => { if (wanted) { setVoice(false); setRules(true); router.replace("/app/assistant"); } }, [wanted, router]);
  const told = talk.turns.length, { load: look } = pilot;
  useEffect(() => { if (told) look(); }, [told, look]);   // une tâche dictée, un message envoyé : l'écran suit
  const [past, setPast] = useState<Past[] | "wait" | null>(null);
  const enable = async (on: boolean) => { setAsking(false); try { await api("/assistant/settings", { method: "PUT", body: { enabled: on } }); await talk.load(); toast(on ? "IA activée" : "IA désactivée"); } catch (e) { toast(errorMessage(e), "error"); } };
  const openPast = () => { setPast("wait"); api<Past[]>("/assistant/history").then(setPast).catch((e) => { setPast(null); toast(errorMessage(e), "error"); }); };
  const forget = async () => { try { await api("/assistant/history", { method: "DELETE" }); setPast([]); toast("Historique effacé"); } catch (e) { toast(errorMessage(e), "error"); } };

  if (talk.error) return <Alert>{talk.error}</Alert>;
  if (!s) return <PageSkeleton rows={4} />;
  const ai = s.available && s.enabled, list = quickFor("", null, s.numbers), p = pilot.state;
  const mood = !p?.ready ? "que voulez-vous savoir ?" : p.pause ? "je suis en pause." : p.initiatives.length ? "voici ce que je vous propose." : "tout est à jour.";
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-12rem)] max-w-3xl flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-semibold tracking-tight">Veanio, votre assistant</h1><p className="mt-1 text-ink-muted">{turns.length ? "Rien ne part sans votre accord, sauf ce que vous avez autorisé." : `Bonjour ${me.user.full_name.split(" ")[0]}, ${mood}`}</p></div>
        <div className="flex shrink-0 flex-wrap gap-1.5">{turns.length > 0 && <Button size="sm" variant="ghost" onClick={talk.clear}>Recommencer</Button>}<Button size="sm" variant="secondary" icon={<History className="h-4 w-4" />} onClick={openPast}>Historique</Button>{p?.ready && <Button size="sm" variant="secondary" icon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => setRules(true)}>Autonomie et mémoire</Button>}</div></div>
      {turns.length === 0 && <VoiceCard onOpen={() => setVoice(true)} />}
      {turns.length === 0 && <><Noticed pilot={pilot} /><Tasks pilot={pilot} /><section aria-labelledby="demander"><h2 id="demander" className="mb-3 text-lg font-semibold">Demandez-moi</h2><ul className="flex flex-wrap gap-2">{list.map(([k, l, Icon]) => <li key={k}><button type="button" onClick={() => talk.quick(k, l)} className="press inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-sm font-medium"><Icon aria-hidden className="h-4 w-4 text-signal-strong" />{l}</button></li>)}</ul></section></>}
      <Turns talk={talk} className="flex-1" />
      {turns.length > 0 && <QuickChips list={list} busy={talk.busy} onPick={talk.quick} />}
      <Composer talk={talk} onVoice={() => setVoice(true)} className="sticky bottom-[calc(var(--tabbar,0px)+0.75rem)] shadow-float" />
      <p className="text-center text-xs text-ink-muted">{ai ? <>{s.used} question{s.used > 1 && "s"} sur {s.limit} ce mois-ci. Les réponses peuvent contenir des erreurs, vérifiez avant de confirmer.{s.can_enable && <> <button type="button" className="underline" onClick={() => enable(false)}>Désactiver l&apos;IA</button></>}</>
        : "Réponses immédiates et comprises dans votre abonnement. Il reconnaît les demandes courantes, écrites simplement."}</p>
      {s.available && !s.enabled && s.can_enable && <Card className="flex flex-wrap items-center gap-3"><p className="min-w-0 flex-1 basis-60 text-sm"><span className="block font-semibold">Aller plus loin avec l&apos;IA</span><span className="text-ink-muted">Pour des questions plus libres. Vos questions sont alors traitées par un prestataire.</span></p><Button size="sm" variant="secondary" onClick={() => setAsking(true)}>Activer l&apos;IA</Button></Card>}
      {voice && <Voice talk={talk} name={me.user.full_name.split(" ")[0]} onClose={() => { setVoice(false); look(); }} />}
      {rules && <PilotSheet pilot={pilot} onClose={() => setRules(false)} />}
      <ConfirmDialog open={asking} safe title="Activer l'IA ?" confirmLabel="Activer" onCancel={() => setAsking(false)} onConfirm={() => enable(true)}>
        Vos questions, les prénoms de vos clients avec l&apos;initiale du nom, et vos horaires sont traités par Anthropic, une société américaine. Les numéros de téléphone, les adresses e-mail et vos notes privées ne lui sont pas transmis, sauf si vous les écrivez vous-même dans une question. Vous pouvez désactiver l&apos;IA à tout moment.
      </ConfirmDialog>
      {past && <Sheet title="Historique" subtitle="Vos demandes des 30 derniers jours, visibles par vous seul" onClose={() => setPast(null)} footer={past !== "wait" && past.length > 0 && <Button variant="ghost" size="sm" icon={<Trash2 className="h-4 w-4" />} onClick={forget}>Tout effacer</Button>}>
        {past === "wait" ? <Skeleton className="h-48" /> : past.length === 0 ? <p className="text-ink-muted">Aucune demande pour l&apos;instant.</p> : (
          <ul className="-my-2 divide-y divide-line">{past.map((p) => <li key={p.id}><button type="button" onClick={() => { talk.reopen(p); setPast(null); }} className="press-soft w-full py-3 text-left"><span className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate font-medium">{p.question}</span><span className="shrink-0 text-xs text-ink-muted">{ago(p.at)}</span></span><span className="line-clamp-2 text-sm text-ink-muted">{p.text}</span></button></li>)}</ul>)}
      </Sheet>}
    </div>
  );
}
