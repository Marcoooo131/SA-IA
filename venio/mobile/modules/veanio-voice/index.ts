// Module Android « voix » : la reconnaissance vocale et la voix du téléphone, pour les pages de Veanio ouvertes dans l'application.
import { requireOptionalNativeModule } from "expo";

/** `demande` bien reçue, `ecoute` commencée, `son` (niveau de 0 à 1), `texte` compris jusqu'ici, `fin` de l'écoute, `erreur`, `parle`, `dit`. */
export type VoiceEvent = { id: number; type: "demande" | "ecoute" | "son" | "texte" | "fin" | "erreur" | "parle" | "dit"; texte?: string; niveau?: number; cause?: string };

type Native = {
  listen(id: number): Promise<void>;
  finish(id: number): Promise<void>;
  drop(): Promise<void>;
  say(id: number, text: string): Promise<void>;
  hush(): Promise<void>;
  addListener(event: "onVoice", fn: (e: VoiceEvent) => void): { remove(): void };
};

/** Null hors d'Android. */
export const VeanioVoice = requireOptionalNativeModule<Native>("VeanioVoice");
