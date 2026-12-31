// Pages de la version complète, ouvertes dans l'application (même session que l'application).
import { type ComponentType, type Ref, useRef, useState } from "react";
import { View } from "react-native";
import Animated, { FadeOut, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { WebView, type WebViewMessageEvent, type WebViewProps } from "react-native-webview";
import type { WebViewNavigation } from "react-native-webview/lib/WebViewTypes";
import { SITE } from "../api";
import { PHOTO_AGENT, usePhotoBridge } from "../photo";
import { useVoiceBridge, VOICE_AGENT } from "../voice";
import { LogoMark } from "../components/ui";
import { C } from "../theme";

export function Web({ path, onNavigate }: { path: string; onNavigate?: (canGoBack: boolean, go: () => void) => void }) {
  const ref = useRef<WebView>(null), voice = useVoiceBridge(ref), photo = usePhotoBridge(ref), onMessage = (e: WebViewMessageEvent) => { if (!photo(e)) voice(e); };
  // Les types de react-native-webview ne suivent pas encore ceux de React 19 : on précise les propriétés utilisées.
  const WV = WebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebView> }>;
  const [loading, setLoading] = useState(true);
  // Le fil orange avance avec le chargement de la page.
  const p = useSharedValue(0.06), bar = useAnimatedStyle(() => ({ width: `${p.value * 100}%` }));
  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <WV ref={ref} source={{ uri: `${SITE}${path}` }} sharedCookiesEnabled mediaPlaybackRequiresUserAction={false} mediaCapturePermissionGrantType="grantIfSameHostElsePrompt" thirdPartyCookiesEnabled
        // Le site masque son menu dans l'application, qui a déjà le sien (sauf « Version complète »).
        {...(path === "/app" ? { applicationNameForUserAgent: `${VOICE_AGENT} ${PHOTO_AGENT}`.trim() } : { applicationNameForUserAgent: `VeanioApp/4 ${VOICE_AGENT} ${PHOTO_AGENT}` })}
        onMessage={onMessage}
        onLoadProgress={(e) => { p.value = withTiming(Math.max(0.06, e.nativeEvent.progress), { duration: 220 }); }}
        onLoadStart={() => { p.value = 0.06; }} onLoadEnd={() => setLoading(false)} setSupportMultipleWindows={false}
        onNavigationStateChange={(n: WebViewNavigation) => onNavigate?.(n.canGoBack, () => ref.current?.goBack())} />
      {loading && <Animated.View pointerEvents="none" exiting={FadeOut.duration(220)} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.paper, alignItems: "center", paddingTop: "42%" }}>
        <Animated.View style={[{ position: "absolute", top: 0, left: 0, height: 3, borderRadius: 2, backgroundColor: C.signal }, bar]} /><View style={{ opacity: 0.25 }}><LogoMark size={56} /></View></Animated.View>}
    </View>
  );
}
