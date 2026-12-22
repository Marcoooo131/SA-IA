// Application Veanio : introduction animée, connexion, puis 5 onglets (Accueil, Agenda, Demandes ou Fidélité,
// Clients, Menu). Les écrans moins utilisés ouvrent la version complète dans l'application, connectée.
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
import { CalendarDays, Gift, House, Inbox, Menu as MenuIcon, Users, X, type LucideIcon } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Linking, Pressable, Text, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { api, ApiError, SITE, type Me } from "./src/api";
import { Splash } from "./src/components/Splash";
import { Button, Loading, LogoMark } from "./src/components/ui";
import { Agenda } from "./src/screens/Agenda";
import { Cases } from "./src/screens/Cases";
import { Clients } from "./src/screens/Clients";
import { Home } from "./src/screens/Home";
import { Login } from "./src/screens/Login";
import { Menu } from "./src/screens/Menu";
import { Scanner } from "./src/screens/Scanner";
import { Web } from "./src/screens/Web";
import { registerDevice, unregisterDevice } from "./src/notifications";
import { C } from "./src/theme";

type Tab = "accueil" | "agenda" | "demandes" | "fidelite" | "clients" | "menu";
type Overlay = { kind: "scan" } | { kind: "web"; path: string } | null;

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Root />
    </SafeAreaProvider>
  );
}

function Root() {
  const insets = useSafeAreaInsets();
  const [intro, setIntro] = useState(true);
  const [me, setMe] = useState<Me | null | false>(null);
  const [offline, setOffline] = useState("");
  const [tab, setTab] = useState<Tab>("accueil");
  const [overlay, setOverlay] = useState<Overlay>(null);
  const webBack = useRef<{ can: boolean; go: () => void }>({ can: false, go: () => {} });

  const loadMe = useCallback(() => {
    setOffline("");
    api<Me>("/auth/me").then(setMe).catch((e) => {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) setMe(false);
      else setOffline(e instanceof Error ? e.message : "Connexion impossible.");
    });
  }, []);
  useEffect(() => { loadMe(); }, [loadMe]);
  // Une fois connecté : autoriser les notifications et enregistrer ce téléphone.
  const connected = !!me;
  useEffect(() => { if (connected) registerDevice(); }, [connected]);
  // Toucher une notification « Nouveau rendez-vous » ouvre l'agenda.
  useEffect(() => {
    const openAgenda = () => { setOverlay(null); setTab("agenda"); };
    Notifications.getLastNotificationResponseAsync().then((r) => { if (r) openAgenda(); }).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(openAgenda);
    return () => sub.remove();
  }, []);

  // Bouton retour Android : page précédente de la version complète, puis fermeture, puis onglet Accueil.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (overlay?.kind === "web" && webBack.current.can) { webBack.current.go(); return true; }
      if (overlay) { setOverlay(null); return true; }
      if (tab !== "accueil") { setTab("accueil"); return true; }
      return false;
    });
    return () => sub.remove();
  }, [overlay, tab]);

  const open = (path: string) => {
    if (path.startsWith("/r/") || path === "/guide") { Linking.openURL(`${SITE}${path}`); return; }
    webBack.current = { can: false, go: () => {} };
    setOverlay({ kind: "web", path });
  };
  const go = (t: string) => (t === "scan" ? setOverlay({ kind: "scan" }) : setTab(t as Tab));
  const logout = async () => {
    await unregisterDevice();
    try { await api("/auth/logout", { method: "POST" }); } catch { /* déconnexion locale quand même */ }
    setMe(false); setTab("accueil"); setOverlay(null);
  };

  const complement = !!(me && me.tenant.complement?.enabled);
  const employee = !!(me && me.role === "employee");
  const tabs: [Tab, string, LucideIcon][] = [
    ["accueil", "Accueil", House], ["agenda", "Agenda", CalendarDays],
    complement ? ["fidelite", "Fidélité", Gift] : ["demandes", "Demandes", Inbox],
    ["clients", "Clients", Users], ["menu", "Menu", MenuIcon],
  ].filter(([k]) => !employee || ["accueil", "agenda", "menu"].includes(k as string)) as [Tab, string, LucideIcon][];
  const title = overlay?.kind === "scan" ? "Scanner une carte" : overlay ? (overlay.path === "/cartes" ? "Mes cartes" : "Veanio") : tabs.find((t) => t[0] === tab)?.[1] ?? "Veanio";

  let body: React.ReactNode;
  if (me === null && offline) body = (
    <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 14 }}>
      <Text style={{ fontSize: 16, color: C.ink, textAlign: "center" }}>{offline}</Text>
      <Button title="Réessayer" onPress={loadMe} />
    </View>
  );
  else if (me === null) body = <Loading />;
  else if (me === false && overlay?.kind !== "web") body = <Login onLogged={loadMe} onCards={() => open("/cartes")} />;
  else if (overlay?.kind === "scan") body = <Scanner onClose={() => setOverlay(null)} />;
  else if (overlay?.kind === "web") body = <Web path={overlay.path} onNavigate={(can, goBack) => { webBack.current = { can, go: goBack }; }} />;
  else if (!me) body = <Loading />;
  else if (tab === "accueil") body = <Home me={me} go={go} open={open} />;
  else if (tab === "agenda") body = <Agenda me={me} open={open} />;
  else if (tab === "demandes") body = <Cases me={me} open={open} />;
  else if (tab === "fidelite") body = <Scanner onClose={() => setTab("accueil")} />;
  else if (tab === "clients") body = <Clients />;
  else body = <Menu me={me} open={open} logout={logout} />;

  return (
    <View style={{ flex: 1, backgroundColor: C.paper, paddingTop: insets.top }}>
      {(me || overlay) && (
        <View style={{ height: 54, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: C.line }}>
          {overlay ? (
            <Pressable onPress={() => setOverlay(null)} hitSlop={12}><X size={24} color={C.ink} strokeWidth={2} /></Pressable>
          ) : <LogoMark size={24} />}
          <Text style={{ fontSize: 17, fontWeight: "700", color: C.ink }}>{title}</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>{body}</View>
      {me && !overlay && (
        <View style={{ flexDirection: "row", borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.surface, paddingBottom: insets.bottom }}>
          {tabs.map(([key, label, Icon]) => {
            const active = tab === key;
            return (
              <Pressable key={key} onPress={() => setTab(key)} style={{ flex: 1, alignItems: "center", paddingTop: 6, paddingBottom: 8 }}>
                <View style={{ height: 3, width: 28, borderRadius: 2, backgroundColor: active ? C.ink : "transparent", marginBottom: 4 }} />
                <Icon size={22} color={active ? C.ink : C.subtle} strokeWidth={active ? 2.2 : 1.75} />
                <Text style={{ fontSize: 11, fontWeight: active ? "700" : "500", color: active ? C.ink : C.subtle }}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {intro && <Splash onDone={() => setIntro(false)} />}
    </View>
  );
}
