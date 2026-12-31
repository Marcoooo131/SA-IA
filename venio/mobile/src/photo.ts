// Pont entre les pages de Veanio et l'appareil photo du téléphone. Une vue web d'Android ne propose l'appareil photo que s'il est déjà autorisé :
// la page le demande ici, juste avant d'ouvrir le choix d'une photo. Refusé, il reste la galerie. Côté site : web/src/lib/photo.ts.
import { useCallback, type RefObject } from "react";
import { PermissionsAndroid, Platform } from "react-native";
import type { WebView, WebViewMessageEvent } from "react-native-webview";
import { SITE } from "./api";

export const PHOTO_AGENT = "VeanioPhoto/1";

/** Rend vrai si le message était pour l'appareil photo. Seules les pages de Veanio sont écoutées. */
export function usePhotoBridge(view: RefObject<WebView | null>) {
  return useCallback((e: WebViewMessageEvent) => {
    let order: { photo?: string };
    try { order = JSON.parse(e.nativeEvent.data); } catch { return false; }
    if (order?.photo !== "autorise") return false;
    const from = e.nativeEvent.url;
    if (!(from === SITE || from.startsWith(`${SITE}/`))) return true;
    const done = () => view.current?.injectJavaScript(`window.dispatchEvent(new Event("veanio-photo"));true;`);
    if (Platform.OS !== "android") { done(); return true; }
    PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA).catch(() => null).then(done);
    return true;
  }, [view]);
}
