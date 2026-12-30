// Application Veanio : introduction animée, connexion, puis 5 onglets (Accueil, Agenda, Demandes ou Fidélité,
// Clients, Menu). Les onglets visités restent en mémoire : on retrouve sa place. Les écrans moins utilisés
// ouvrent la version complète par-dessus, connectée, et se referment en glissant depuis le bord gauche.
import { useFonts } from "expo-font";
import * as Notifications from "expo-notifications";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { Bell, CalendarDays, ChevronLeft, Gift, House, Inbox, LayoutGrid, Users, type LucideIcon } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BackHandler, Linking, Pressable, Text, useWindowDimensions, View } from "react-native";
import { GestureDetector, GestureHandlerRootView, usePanGesture } from "react-native-gesture-handler";
import Animated, { Easing, FadeIn, interpolate, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming, ZoomIn } from "react-native-reanimated";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { api, ApiError, SITE, type Me } from "./src/api";
import { stopReply, wakeReply } from "./src/calls";
import { ActivitySheet, useActivity } from "./src/components/Activity";
import { VeanioButton } from "./src/components/Orb";
import { Splash } from "./src/components/Splash";
import { Button, Loading, LogoMark, ToastProvider, Touch, s } from "./src/components/ui";
import { useStretch } from "./src/motion";
import { registerDevice, unregisterDevice } from "./src/notifications";
import { Agenda } from "./src/screens/Agenda";
import { AutoReply } from "./src/screens/AutoReply";
import { Cases } from "./src/screens/Cases";
import { Clients } from "./src/screens/Clients";
import { Home } from "./src/screens/Home";
import { Login } from "./src/screens/Login";
import { Menu } from "./src/screens/Menu";
import { Scanner } from "./src/screens/Scanner";
import { Web } from "./src/screens/Web";
import { buzz, C, SETTLE, setZone, SNAP, TITLE } from "./src/theme";
import { choisirLangue, page, t, useLangue } from "./src/langue";

type Tab = "accueil" | "agenda" | "demandes" | "fidelite" | "clients" | "menu";
type Over = { kind: "scan" } | { kind: "reply" } | { kind: "web"; path: string; title: string } | null;

// L'écran de lancement reste jusqu'à la première image de l'introduction.
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 120, fade: true });

export default function App() {
  const [fonts, failed] = useFonts({ Fraunces: require("./assets/Fraunces-SemiBold.ttf"), Inter: require("./assets/Inter-SemiBold.ttf") });
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: C.paper }}>
      <SafeAreaProvider>{(fonts || failed) && <ToastProvider><Root /></ToastProvider>}</SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Root() {
  const insets = useSafeAreaInsets(), langue = useLangue();
  const [intro, setIntro] = useState(true), enter = useSharedValue(1);   // enter : l'application arrive derrière l'anneau de l'introduction
  const arrive = useAnimatedStyle(() => ({ flex: 1, transform: [{ scale: 0.9 + enter.value * 0.1 }] }));
  const done = useCallback(() => setIntro(false), []);
  const [me, setMe] = useState<Me | null | false>(null);
  const [offline, setOffline] = useState("");
  const [tab, setTabState] = useState<Tab>("accueil");
  const [visits, setVisits] = useState<Partial<Record<Tab, number>>>({ accueil: 1 });   // onglets déjà ouverts ; le nombre augmente à chaque retour
  const [over, setOver] = useState<Over>(null);
  const [news, setNews] = useState(false);
  const webBack = useRef<{ can: boolean; go: () => void }>({ can: false, go: () => {} });
  const close = useRef<() => void>(() => {});   // referme la page du dessus avec son animation

  const setTab = useCallback((t: Tab) => { setTabState(t); setVisits((v) => ({ ...v, [t]: (v[t] ?? 0) + 1 })); }, []);
  const loadMe = useCallback(() => {
    setOffline("");
    api<Me>("/auth/me").then((x) => { choisirLangue(x.language); setZone(x.tenant.timezone); setMe(x); }).catch((e) => {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) setMe(false);
      else setOffline(e instanceof Error ? e.message : t("Connexion impossible."));
    });
  }, []);
  useEffect(() => { loadMe(); }, [loadMe]);
  // Une fois connecté : autoriser les notifications et enregistrer ce téléphone.
  const connected = !!me;
  useEffect(() => { if (connected) { registerDevice(); wakeReply(); } }, [connected]);
  // Toucher une notification ouvre la page dont elle parle : le stock, sinon l'agenda (« Nouveau rendez-vous »).
  useEffect(() => {
    const openIt = (r: Notifications.NotificationResponse) => {
      if (String(r.notification.request.content.data?.url ?? "").startsWith("stock")) setOver({ kind: "web", path: "/app/stock", title: t("Stock") });
      else { setOver(null); setTab("agenda"); }
    };
    Notifications.getLastNotificationResponseAsync().then((r) => { if (r) openIt(r); }).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(openIt);
    return () => sub.remove();
  }, [setTab]);
  const feed = useActivity(connected && !(me && me.access?.public_blocked));

  // Bouton retour Android : page précédente de la version complète, puis fermeture, puis onglet Accueil.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (over?.kind === "web" && webBack.current.can) { webBack.current.go(); return true; }
      if (over) { close.current(); return true; }
      if (tab !== "accueil" && connected) { setTab("accueil"); return true; }
      return false;
    });
    return () => sub.remove();
  }, [over, tab, connected, setTab]);

  const open = useCallback((path: string, title = "Veanio") => {
    if (path.startsWith("/r/") || path === "/guide") { Linking.openURL(`${SITE}${page(path)}`); return; }
    webBack.current = { can: false, go: () => {} };
    setOver(path === "#reponse" ? { kind: "reply" } : { kind: "web", path: page(path), title });
  }, []);
  const go = useCallback((t: string) => (t === "scan" ? setOver({ kind: "scan" }) : setTab(t as Tab)), [setTab]);
  const openNews = useCallback(() => setNews(true), []);
  // Au retour d'une page du site, l'onglet se relit : ce qui a changé là-bas apparaît ici.
  const closed = useCallback(() => {
    if (over?.kind === "web" && over.path.startsWith("/app/profil")) loadMe();   // la langue a pu être changée dans le profil
    setOver(null); setTab(tab);
  }, [over, loadMe, setTab, tab]);
  const logout = async () => {
    await unregisterDevice(); await stopReply();
    try { await api("/auth/logout", { method: "POST" }); } catch { /* déconnexion locale quand même */ }
    setMe(false); setTabState("accueil"); setVisits({ accueil: 1 }); setOver(null);
  };

  const complement = !!(me && me.tenant.complement?.enabled), employee = !!(me && me.role === "employee");
  const tabs = ([["accueil", t("Accueil"), House], ["agenda", t("Agenda"), CalendarDays], complement ? ["fidelite", t("Fidélité"), Gift] : ["demandes", t("Demandes"), Inbox], ["clients", t("Clients"), Users], ["menu", t("Menu"), LayoutGrid]] as [Tab, string, LucideIcon][])
    .filter(([k]) => !employee || ["accueil", "agenda", "menu"].includes(k));

  const screen = (t: Tab, user: Me): ReactNode => {
    const focus = visits[t] ?? 0;
    if (t === "accueil") return <Home me={user} go={go} open={open} focus={focus} activity={feed.items} seen={feed.seen} onActivity={openNews} />;
    if (t === "agenda") return <Agenda me={user} open={open} focus={focus} />;
    if (t === "demandes") return <Cases me={user} open={open} focus={focus} />;
    if (t === "fidelite") return tab === "fidelite" ? <Scanner onClose={() => setTab("accueil")} /> : null;   // la caméra s'arrête en quittant l'onglet
    if (t === "clients") return <Clients open={open} focus={focus} />;
    return <Menu me={user} open={open} logout={logout} />;
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}><StatusBar style="light" />
      <Animated.View key={langue} style={[{ paddingTop: insets.top }, arrive]}>
      {me === null ? (offline ? (
        <Animated.View entering={FadeIn} style={{ flex: 1, justifyContent: "center", padding: 21, gap: 13 }}><View style={{ alignItems: "center" }}><LogoMark size={56} /></View><Text style={{ fontSize: 17, color: C.ink, textAlign: "center" }}>{offline}</Text><Button title={t("Réessayer")} onPress={loadMe} /></Animated.View>
      ) : <View style={{ padding: 21, paddingTop: 70 }}><Loading rows={6} /></View>)
        : me === false ? <Login onLogged={loadMe} onCards={() => open("/cartes", t("Mes cartes"))} />
        : <>
          <View style={{ height: 60, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 21, paddingRight: 13 }}>
            {tab === "accueil" ? <><LogoMark size={30} /><Text numberOfLines={1} style={{ flex: 1, fontSize: 17, fontWeight: "700", color: C.ink }}>{me.tenant.name}</Text></>
              : <Animated.Text key={tab} entering={FadeIn.duration(220)} accessibilityRole="header" style={{ flex: 1, fontFamily: TITLE, fontSize: 27, letterSpacing: -1, color: C.ink }}>{tabs.find((t) => t[0] === tab)?.[1]}</Animated.Text>}
            <Touch accessibilityLabel={feed.unseen ? t("Activité, {0} nouveauté(s)", feed.unseen) : t("Activité")} haptic="tap" depth={0.88} onPress={openNews} style={s.round}><Bell size={22} color={C.ink} strokeWidth={1.9} />
              {feed.unseen > 0 && <Animated.View key={feed.unseen} entering={ZoomIn.springify().stiffness(320).damping(15)} style={{ position: "absolute", top: 3, right: 1, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: C.signal, alignItems: "center", justifyContent: "center" }}><Text style={{ fontSize: 11, fontWeight: "800", color: C.onInk }}>{feed.unseen > 9 ? "9+" : feed.unseen}</Text></Animated.View>}</Touch>
          </View>
          <View style={{ flex: 1 }}>{tabs.map(([k], i) => visits[k] ? <Pane key={k} on={tab === k} side={Math.sign(i - tabs.findIndex((t) => t[0] === tab))}>{screen(k, me)}</Pane> : null)}
            {!employee && !me.access?.public_blocked && tab !== "fidelite" && langue !== "pt" && <VeanioButton onPress={() => open("/app/assistant?parler=1", "Veanio")} />}</View>
          <TabBar tabs={tabs} tab={tab} onTab={setTab} bottom={insets.bottom} dot={!!me.support_unread} />
        </>}
      {over && <Overlay key={over.kind === "web" ? over.path : over.kind} top={insets.top} bottom={insets.bottom} title={over.kind === "scan" ? t("Scanner une carte") : over.kind === "reply" ? t("Réponse aux appels manqués") : over.title} onClosed={closed} closer={close} back={() => { if (over.kind === "web" && webBack.current.can) { webBack.current.go(); return true; } return false; }}>
        {over.kind === "scan" ? <Scanner onClose={() => close.current()} /> : over.kind === "reply" ? (me ? <AutoReply me={me} open={open} /> : null) : <Web path={over.path} onNavigate={(can, goBack) => { webBack.current = { can, go: goBack }; }} />}</Overlay>}
      {news && <ActivitySheet items={feed.items} seen={feed.seen} open={open} onClose={() => { setNews(false); feed.markSeen(); }} />}
      </Animated.View>
      {intro && <Splash enter={enter} onDone={done} />}
    </View>
  );
}

/** Un onglet : il reste monté, et glisse légèrement depuis le côté où il se trouve dans la barre. */
function Pane({ on, side, children }: { on: boolean; side: number; children: ReactNode }) {
  const v = useSharedValue(on ? 1 : 0), from = useSharedValue(0);
  useEffect(() => { if (on) { v.value = 0; v.value = withSpring(1, SETTLE); } else from.value = side; }, [on, side, v, from]);
  const a = useAnimatedStyle(() => ({ opacity: interpolate(v.value, [0, 0.6], [0, 1], "clamp"), transform: [{ translateX: (1 - v.value) * 30 * (from.value || 1) }] }));
  return <Animated.View style={[{ flex: 1, display: on ? "flex" : "none" }, a]}>{children}</Animated.View>;
}

function TabBar({ tabs, tab, onTab, bottom, dot }: { tabs: [Tab, string, LucideIcon][]; tab: Tab; onTab: (t: Tab) => void; bottom: number; dot: boolean }) {
  const [W, setW] = useState(0), i = Math.max(0, tabs.findIndex((t) => t[0] === tab)), cell = W / tabs.length;
  const mark = useStretch(W ? i * cell + cell / 2 - 13 : undefined, 26);
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flexDirection: "row", backgroundColor: C.surface, paddingBottom: bottom, boxShadow: "0 -1px 0 rgba(255,255,255,0.08), 0 -18px 30px -18px rgba(0,0,0,0.9)" }}>
      {W > 0 && <Animated.View style={[{ position: "absolute", top: 0, left: 0, height: 3, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, backgroundColor: C.signal }, mark]} />}
      {tabs.map(([k, label, Icon]) => <TabItem key={k} label={label} Icon={Icon} on={tab === k} dot={dot && k === "menu"} onPress={() => { buzz.tap(); if (k !== tab) onTab(k); }} />)}
    </View>
  );
}
function TabItem({ label, Icon, on, dot, onPress }: { label: string; Icon: LucideIcon; on: boolean; dot: boolean; onPress: () => void }) {
  const v = useSharedValue(1), a = useAnimatedStyle(() => ({ transform: [{ scale: v.value }] }));
  useEffect(() => { if (on) v.value = withSequence(withTiming(0.82, { duration: 70 }), withSpring(1, SNAP)); }, [on, v]);
  return (
    <Pressable onPress={onPress} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }} style={{ flex: 1, alignItems: "center", paddingTop: 13, paddingBottom: 8, gap: 5 }}>
      <Animated.View style={a}><Icon size={23} color={on ? C.ink : C.subtle} strokeWidth={on ? 2.3 : 1.8} />{dot && <View style={{ position: "absolute", top: -2, right: -5, width: 8, height: 8, borderRadius: 4, backgroundColor: C.danger }} />}</Animated.View>
      <Text style={{ fontSize: 11, fontWeight: on ? "700" : "500", color: on ? C.ink : C.subtle }}>{label}</Text></Pressable>
  );
}

/** Page posée par-dessus : arrive de la droite, repart en glissant depuis le bord gauche (ou avec la flèche). */
function Overlay({ title, top, bottom, children, onClosed, closer, back }: { title: string; top: number; bottom: number; children: ReactNode; onClosed: () => void; closer: { current: () => void }; back: () => boolean }) {
  const { width } = useWindowDimensions(), x = useSharedValue(width), done = useRef(false);
  const end = useCallback(() => { if (!done.current) { done.current = true; onClosed(); } }, [onClosed]);
  const leave = useCallback(() => { x.value = withTiming(width, { duration: 230, easing: Easing.in(Easing.quad) }, () => scheduleOnRN(end)); }, [x, width, end]);
  useEffect(() => { x.value = withSpring(0, SETTLE); }, [x]);
  useEffect(() => { closer.current = leave; }, [closer, leave]);
  const settle = useCallback((far: boolean) => { if (far && !back()) leave(); else x.value = withSpring(0, SETTLE); }, [back, leave, x]);
  const pan = usePanGesture({ activeOffsetX: 10, failOffsetY: [-24, 24], onUpdate: (e) => { x.value = Math.max(0, e.translationX); }, onDeactivate: (e) => { scheduleOnRN(settle, e.translationX > 110 || e.velocityX > 700); } });
  const page = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] })),
    // Page posée : le voile, entièrement couvert, s'éteint. Sur Android 10, il ressortait par-dessus le fond de la page et la grisait.
    veil = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [0, 1, width], [0, 1, 0], "clamp") }));
  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
      <Animated.View style={[{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.6)" }, veil]} />
      <Animated.View accessibilityViewIsModal style={[{ flex: 1, backgroundColor: C.paper, paddingTop: top, paddingBottom: bottom }, page]}>
        <View style={{ height: 56, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 5 }}><Touch accessibilityLabel={t("Retour")} haptic="tap" depth={0.88} onPress={leave} style={s.round}><ChevronLeft size={26} color={C.ink} /></Touch><Text numberOfLines={1} accessibilityRole="header" style={{ flex: 1, fontSize: 18, fontWeight: "700", color: C.ink }}>{title}</Text></View>
        <View style={{ flex: 1 }}>{children}</View>
        <GestureDetector gesture={pan}><View style={{ position: "absolute", left: 0, top: top + 56, bottom: 0, width: 22 }} /></GestureDetector>
      </Animated.View>
    </View>
  );
}
