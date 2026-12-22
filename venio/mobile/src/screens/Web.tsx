// Pages de la version complète, ouvertes dans l'application (même session que l'application).
import { type ComponentType, type Ref, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { WebView, type WebViewProps } from "react-native-webview";
import type { WebViewNavigation } from "react-native-webview/lib/WebViewTypes";
import { SITE } from "../api";
import { C } from "../theme";

export function Web({ path, onNavigate }: { path: string; onNavigate?: (canGoBack: boolean, go: () => void) => void }) {
  const ref = useRef<WebView>(null);
  // Les types de react-native-webview ne suivent pas encore ceux de React 19 : on précise les propriétés utilisées.
  const WV = WebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebView> }>;
  const [loading, setLoading] = useState(true);
  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <WV ref={ref} source={{ uri: `${SITE}${path}` }} sharedCookiesEnabled mediaPlaybackRequiresUserAction={false} mediaCapturePermissionGrantType="grantIfSameHostElsePrompt" thirdPartyCookiesEnabled
        onLoadEnd={() => setLoading(false)} setSupportMultipleWindows={false}
        onNavigationStateChange={(n: WebViewNavigation) => onNavigate?.(n.canGoBack, () => ref.current?.goBack())} />
      {loading && <View style={{ position: "absolute", top: 40, left: 0, right: 0 }}><ActivityIndicator color={C.ink} /></View>}
    </View>
  );
}
