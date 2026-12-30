// Assistant : pas proposé dans la version portugaise pour le moment (voir venio/docs/portugais.md).
import { createContext } from "react";

export type AssistantClient = { id: string; name: string };
export const TalkContext = createContext<null>(null);
export function useConversation(_client?: AssistantClient | null, _off = false): null { return null; }
