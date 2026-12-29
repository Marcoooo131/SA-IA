// Pont entre les pages de Veanio ouvertes dans l'application et la voix du téléphone (modules/veanio-voice).
// La vue web d'Android ne sait ni écouter ni parler : la page demande ici, et reçoit ce qui a été compris. Côté site : web/src/lib/voice.ts.
import { useCallback, useEffect, useRef, type RefObject } from "react";
import { Alert, Linking, PermissionsAndroid, Platform } from "react-native";
import type { WebView, WebViewMessageEvent } from "react-native-webview";
import { VeanioVoice, type VoiceEvent } from "../modules/veanio-voice";
import { SITE } from "./api";
import { t } from "./langue";

/** Annoncé dans l'identité de la vue web : le site propose alors de parler. */
export const VOICE_AGENT = VeanioVoice ? "VeanioVoix/1" : "";

type Order = { voix: "ecoute" | "conclus" | "abandonne" | "dis" | "tais"; id?: number; texte?: string };

async function allowed(): Promise<"oui" | "app-refus" | "app-micro"> {
  if (Platform.OS !== "android") return "app-micro";
  const micro = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
  if (await PermissionsAndroid.check(micro)) return "oui";
  const answer = await PermissionsAndroid.request(micro);
  return answer === PermissionsAndroid.RESULTS.GRANTED ? "oui" : answer === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ? "app-micro" : "app-refus";
}

/** Branche une vue web sur la voix du téléphone. Renvoie de quoi traiter ses messages ; tout s'arrête quand la page se ferme. */
export function useVoiceBridge(view: RefObject<WebView | null>) {
  const wanted = useRef(0);   // la dernière écoute demandée : une autorisation accordée trop tard n'ouvre pas le micro
  const tell = useCallback((e: Partial<VoiceEvent> & { id: number; type: string }) => {
    view.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent("veanio-voix",{detail:${JSON.stringify(e)}}));true;`);
  }, [view]);

  useEffect(() => {
    if (!VeanioVoice) return;
    const native = VeanioVoice, sub = native.addListener("onVoice", tell);
    return () => { sub.remove(); wanted.current = 0; native.drop().catch(() => {}); native.hush().catch(() => {}); };
  }, [tell]);

  return useCallback(async (e: WebViewMessageEvent) => {
    // Seules les pages de Veanio peuvent ouvrir le micro : pas un site ouvert depuis un lien.
    // Selon la version d'Android, l'adresse reçue est celle de la page ou seulement celle du site, sans barre finale.
    const from = e.nativeEvent.url;
    if (!VeanioVoice || !(from === SITE || from.startsWith(`${SITE}/`))) return;
    let order: Order;
    try { order = JSON.parse(e.nativeEvent.data); } catch { return; }
    const id = Number(order?.id) || 0;
    if (order?.voix === "ecoute") {
      wanted.current = id;
      tell({ id, type: "demande" });   // reçu : la page attend, même si la personne prend son temps devant l'autorisation d'Android
      const answer = await allowed().catch(() => "app-micro" as const);
      if (wanted.current !== id) return;
      if (answer === "oui") { VeanioVoice.listen(id).catch(() => tell({ id, type: "erreur", cause: "app-service" })); return; }
      tell({ id, type: "erreur", cause: answer });
      if (answer === "app-micro") Alert.alert(t("Le micro est coupé"), t("Pour parler à Veanio, autorisez le micro : Autorisations, puis Micro."), [{ text: t("Plus tard"), style: "cancel" }, { text: t("Ouvrir les réglages"), onPress: () => { Linking.openSettings().catch(() => {}); } }]);
    } else if (order?.voix === "conclus") VeanioVoice.finish(id).catch(() => {});
    else if (order?.voix === "abandonne") { wanted.current = 0; VeanioVoice.drop().catch(() => {}); }
    else if (order?.voix === "dis") VeanioVoice.say(id, String(order.texte ?? "")).catch(() => tell({ id, type: "dit" }));
    else if (order?.voix === "tais") VeanioVoice.hush().catch(() => {});
  }, [tell]);
}
