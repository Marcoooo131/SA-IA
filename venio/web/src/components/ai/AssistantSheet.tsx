"use client";
// L'assistant ouvert par-dessus l'écran en cours : il sait quelle page ou quelle fiche est ouverte.
import { Sheet } from "@/components/agenda/Sheet";
import { Alert, Button, Skeleton } from "@/components/ui";
import { Composer, QuickChips, QuickList, Turns, quickFor, useConversation, type AssistantClient } from "./conversation";

export function AssistantSheet({ path, client, onClose }: { path: string; client: AssistantClient | null; onClose: () => void }) {
  const talk = useConversation(client), { status, turns } = talk;
  const list = quickFor(path, client, !!status?.numbers);
  return (
    <Sheet title="Assistant" subtitle={client ? `Vous parlez de ${client.name}` : "Il ne fait rien sans votre accord"} onClose={onClose}
      footer={status && <div className="space-y-2.5">{turns.length > 0 && <QuickChips list={list} busy={talk.busy} onPick={talk.quick} />}<Composer talk={talk} client={client} /></div>}>
      {talk.error ? <Alert>{talk.error}</Alert> : !status ? <Skeleton className="h-48" /> : turns.length === 0 ? <QuickList list={list} onPick={talk.quick} /> : (
        <><div className="-mt-2 mb-3 flex justify-end"><Button size="sm" variant="ghost" onClick={talk.clear}>Recommencer</Button></div><Turns talk={talk} onNavigate={onClose} /></>)}
    </Sheet>
  );
}
