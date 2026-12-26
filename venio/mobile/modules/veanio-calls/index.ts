// Module Android « appels manqués » : le travail se fait dans android/, même application fermée. Ici, seulement ce que l'écran affiche et règle.
import { requireOptionalNativeModule } from "expo";

export type PhoneEvent = { at: number; number?: string; outcome?: string; rejected?: boolean; call?: number; status?: string; error?: string | null; text?: string };
export type PhoneState = {
  installId: string; label: string; sdk: number;
  supported: boolean;                    // faux : version Play Store sans les autorisations, tablette sans carte SIM, iPhone
  connected: boolean; enabled: boolean;
  mode: "auto" | "manual" | "off";       // envoi automatique, message préparé, ou appels non détectés
  permissions: { callLog: boolean; phoneState: boolean; sms: boolean; contacts: boolean; notifications: boolean };
  smsRestricted: boolean;                // Android 15 et plus, application installée hors magasin : une étape de plus pour les SMS
  batteryFree: boolean; backgroundRestricted: boolean; keepsPermissions: boolean; simReady: boolean;
  sims: { id: number; slot: number; label: string }[]; sim: number | null;
  waiting: number; checkedAt: number | null; serverAt: number | null;
  lastCall: PhoneEvent | null; lastSms: PhoneEvent | null; lastError: PhoneEvent | null;
};

type Native = {
  getState(): Promise<PhoneState>;
  connect(site: string, token: string, rejectedCalls: boolean): Promise<PhoneState>;
  configure(enabled: boolean, rejectedCalls: boolean): Promise<PhoneState>;
  setSim(sim: number | null): Promise<PhoneState>;
  disconnect(): Promise<PhoneState>;
  checkNow(): Promise<PhoneState>;
  sendTest(number: string, text: string): Promise<{ status: "sent" | "failed" | "unknown"; error: string | null }>;
  compose(number: string, text: string): Promise<boolean>;
  openSettings(screen: "app" | "battery" | "notifications"): Promise<boolean>;
  addListener(event: "onChange", fn: () => void): { remove(): void };
};

/** Null hors d'Android ou dans une version de l'application construite sans ce module. */
export const VeanioCalls = requireOptionalNativeModule<Native>("VeanioCalls");
