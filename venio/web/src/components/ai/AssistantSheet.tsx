"use client";
// L'assistant ouvert par-dessus l'écran en cours : il sait quelle page ou quelle fiche est ouverte.
import { useState } from "react";
import { useMe } from "@/components/AppShell";
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Button, Skeleton } from "@/components/ui";
import { Composer, QuickChips, QuickList, Turns, quickFor, useConversation, type AssistantClient } from "./conversation";
import { Voice, VoiceCard } from "./Voice";

export function AssistantSheet({ path, client, onClose }: { path: string; client: AssistantClient | null; onClose: () => void }) {
  const talk = useConversation(client), { status, turns } = talk;
  const list = quickFor(path, client, !!status?.numbers), me = useMe(), [voice, setVoice] = useState(false);
  if (voice) return <Voice talk={talk} client={client} name={me.user.full_name.split(" ")[0]} onClose={onClose} />;
  return (
    <Sheet title="Assistant" subtitle={client ? `Vous parlez de ${client.name}` : "Il ne fait rien sans votre accord"} onClose={onClose}
      footer={status && <div className="space-y-2.5">{turns.length > 0 && <QuickChips list={list} busy={talk.busy} onPick={talk.quick} />}<Composer talk={talk} client={client} onVoice={() => setVoice(true)} /></div>}>
      {talk.error ? <Alert>{talk.error}</Alert> : !status ? <Skeleton className="h-48" /> : turns.length === 0 ? <div className="space-y-3"><VoiceCard onOpen={() => setVoice(true)} /><QuickList list={list} onPick={talk.quick} /></div> : (
        <><div className="-mt-2 mb-3 flex justify-end"><Button size="sm" variant="ghost" onClick={talk.clear}>Recommencer</Button></div><Turns talk={talk} onNavigate={onClose} /></>)}
    </Sheet>
  );
}
