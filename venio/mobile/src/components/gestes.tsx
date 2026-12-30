// Gestes des boutons, les mêmes que sur le site : maintenir pour confirmer, interrupteur qui s'étire, chargement qui passe
// le relais, panneau qui sort de son bouton, plaque en relief, cœur liquide. Tous ont un équivalent simple quand le
// téléphone réduit les animations ou lit l'écran.
import { LinearGradient } from "expo-linear-gradient";
import { X, type LucideIcon } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { cancelAnimation, Easing, interpolate, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import { buzz, C, SNAP } from "../theme";
import { s, Touch } from "./ui";
import { t } from "../langue";

const HOLD = 900;

/** Vrai si le geste doit rester un simple appui : animations réduites ou lecteur d'écran. */
function usePlain() {
  const reduced = useReducedMotion(), [reader, setReader] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled().then(setReader).catch(() => {});
    const sub = AccessibilityInfo.addEventListener("screenReaderChanged", setReader);
    return () => sub.remove();
  }, []);
  return reduced || reader;
}

/** Maintenir pour confirmer. `ask` : question classique, posée à la place quand le geste n'est pas possible. */
export function HoldButton({ title, onConfirm, ask, Icon, busy, tone = "danger", big }: { title: string; onConfirm: () => void; ask: () => void; Icon?: LucideIcon; busy?: boolean; tone?: "danger" | "ink"; big?: boolean }) {
  const plain = usePlain(), [W, setW] = useState(0), [state, setState] = useState<"rest" | "hold" | "hint">("rest");
  const p = useSharedValue(0), timer = useRef<ReturnType<typeof setTimeout>>(undefined), full = tone === "danger" ? C.danger : C.ink;
  useEffect(() => () => clearTimeout(timer.current), []);
  const start = () => {
    if (plain) return;
    clearTimeout(timer.current); buzz.press(); setState("hold");
    p.value = withTiming(1, { duration: HOLD, easing: Easing.linear });
    timer.current = setTimeout(() => { timer.current = undefined; setState("rest"); p.value = withTiming(0, { duration: 260 }); buzz.done(); onConfirm(); }, HOLD);
  };
  const stop = () => {
    if (state !== "hold") return;
    clearTimeout(timer.current); cancelAnimation(p); p.value = withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) }); setState("hint");
    timer.current = setTimeout(() => setState("rest"), 1700);
  };
  const fill = useAnimatedStyle(() => ({ width: p.value * W }));
  const text = busy ? t("Un instant…") : state === "rest" ? title : state === "hold" ? t("Maintenez…") : t("Restez appuyé");
  const line = (color: string) => <View style={{ width: W || "100%", height: "100%", flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 13 }}>{Icon && <Icon size={18} color={color} strokeWidth={2} />}<Text numberOfLines={2} style={{ color, fontWeight: "700", fontSize: big ? 17 : 15, flexShrink: 1, textAlign: "center" }}>{text}</Text></View>;
  return (
    <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel={title} onPressIn={start} onPressOut={stop} onPress={() => { if (plain) ask(); }} onLayout={(e) => setW(e.nativeEvent.layout.width - 2)}
      style={{ height: big ? 58 : 52, borderRadius: 14, borderWidth: 1, borderColor: tone === "danger" ? "#5b2b27" : C.lineStrong, backgroundColor: C.surface, overflow: "hidden", opacity: busy ? 0.55 : 1 }}>
      <View pointerEvents="none" style={{ flex: 1 }}>{line(full)}<Animated.View importantForAccessibility="no-hide-descendants" style={[{ position: "absolute", left: 0, top: 0, bottom: 0, overflow: "hidden", backgroundColor: full }, fill]}>{line(C.onInk)}</Animated.View></View>
    </Pressable>
  );
}

/** Interrupteur écrasé : la bille s'étire en partant, s'aplatit, puis se redresse à l'arrivée. `rest` : couleur éteinte. */
export function Toggle({ on, onChange, label, Icon, rest = "rgba(255,255,255,0.22)" }: { on: boolean; onChange: (v: boolean) => void; label: string; Icon?: LucideIcon; rest?: string }) {
  const A = 4, B = 34, K = 30, l = useSharedValue(on ? B : A), r = useSharedValue((on ? B : A) + K), flat = useSharedValue(1), first = useRef(true), v = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const to = on ? B : A, ease = Easing.out(Easing.cubic), lead = { duration: 180, easing: ease }, trail = { duration: 300, easing: ease };
    l.value = on ? withDelay(80, withTiming(to, trail)) : withTiming(to, lead); r.value = on ? withTiming(to + K, lead) : withDelay(80, withTiming(to + K, trail));
    v.value = withTiming(on ? 1 : 0, { duration: 240 }); flat.value = withSequence(withTiming(0.68, { duration: 130 }), withSpring(1, SNAP));
  }, [on, l, r, v, flat]);
  const ball = useAnimatedStyle(() => ({ left: l.value, width: r.value - l.value, transform: [{ scaleY: flat.value }] })), track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(v.value, [0, 1], [rest, C.signal]) }));
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={label} hitSlop={8} onPress={() => { buzz.tap(); onChange(!on); }}>
      <Animated.View style={[{ width: 68, height: 38, borderRadius: 19 }, track]}><Animated.View style={[{ position: "absolute", top: 4, height: K, borderRadius: 15, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" }, ball]}>{Icon && <Icon size={17} color={C.onInk} strokeWidth={2.2} />}</Animated.View></Animated.View>
    </Pressable>
  );
}

/** Chargement qui passe le relais : l'aperçu gris s'efface de gauche à droite et découvre le vrai contenu, déjà en place. */
export function Relay({ ready, skeleton, children }: { ready: boolean; skeleton: ReactNode; children: ReactNode }) {
  const reduced = useReducedMotion(), [gone, setGone] = useState(ready), [W, setW] = useState(0), p = useSharedValue(0);
  useEffect(() => {
    if (!ready || gone) return;
    if (reduced) { setGone(true); return; }
    p.value = withTiming(1, { duration: 520, easing: Easing.inOut(Easing.quad) }, () => scheduleOnRN(setGone, true));
  }, [ready, gone, reduced, p]);
  const cut = useAnimatedStyle(() => ({ left: p.value * W })), back = useAnimatedStyle(() => ({ transform: [{ translateX: -p.value * W }] }));
  if (!ready) return <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>{skeleton}</View>;
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>{children}
      {!gone && W > 0 && <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[{ position: "absolute", top: 0, bottom: 0, right: 0, overflow: "hidden", backgroundColor: C.paper }, cut]}><Animated.View style={[{ width: W }, back]}>{skeleton}</Animated.View></Animated.View>}
    </View>
  );
}

/** Panneau qui sort du bouton touché, en haut à droite, et y retourne en se fermant. */
export function Drop({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: (leave: (then?: () => void) => void) => ReactNode }) {
  const { height } = useWindowDimensions(), insets = useSafeAreaInsets(), v = useSharedValue(0), next = useRef<(() => void) | undefined>(undefined);
  useEffect(() => { v.value = withSpring(1, { stiffness: 330, damping: 25, mass: 0.8 }); }, [v]);
  const end = useCallback(() => { onClose(); next.current?.(); }, [onClose]);
  const leave = useCallback((then?: () => void) => { next.current = then; v.value = withTiming(0, { duration: 170, easing: Easing.in(Easing.quad) }, () => scheduleOnRN(end)); }, [v, end]);
  const box = useAnimatedStyle(() => ({ opacity: interpolate(v.value, [0, 0.25], [0, 1], "clamp"), transform: [{ scaleX: interpolate(v.value, [0, 1], [0.16, 1]) }, { scaleY: interpolate(v.value, [0, 1], [0.1, 1]) }] })), veil = useAnimatedStyle(() => ({ opacity: interpolate(v.value, [0, 1], [0, 1], "clamp") }));
  return (
    <Modal transparent visible statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={() => leave()}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(7,13,30,0.5)" }, veil]}><Pressable accessibilityLabel={t("Fermer")} style={{ flex: 1 }} onPress={() => leave()} /></Animated.View>
        <Animated.View accessibilityViewIsModal style={[{ position: "absolute", top: insets.top + 56, left: 10, right: 10, maxHeight: height - insets.top - insets.bottom - 96, borderRadius: 26, backgroundColor: C.surface, overflow: "hidden", transformOrigin: "94% 0%" }, box]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 13, paddingHorizontal: 21, paddingTop: 13, paddingBottom: 8 }}><View style={{ flex: 1 }}><Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: "700", color: C.ink }}>{title}</Text>{!!subtitle && <Text style={s.sub}>{subtitle}</Text>}</View>
            <Touch accessibilityLabel={t("Fermer")} onPress={() => leave()} hitSlop={10} style={[s.round, { backgroundColor: C.sunken, width: 38, height: 38 }]}><X size={18} color={C.ink} /></Touch></View>
          <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 21, paddingBottom: 21, gap: 13 }}>{children(leave)}</ScrollView>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** Plaque en relief, comme les outils de l'accueil du site : elle s'enfonce de toute son épaisseur. */
export function Plate({ colors, edge, onPress, label, children, style }: { colors: [string, string]; edge: string; onPress: () => void; label: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const D = 5, v = useSharedValue(0), a = useAnimatedStyle(() => ({ transform: [{ translateY: v.value * D }] }));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPressIn={() => { v.value = withTiming(1, { duration: 70 }); }} onPressOut={() => { v.value = withSpring(0, SNAP); }} onPress={() => { buzz.press(); onPress(); }} style={{ paddingBottom: D }}>
      <View style={{ position: "absolute", left: 0, right: 0, top: D, bottom: 0, borderRadius: 18, backgroundColor: edge }} />
      <Animated.View style={[{ borderRadius: 18, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.14)" }, a]}><LinearGradient colors={colors} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={style}>{children}</LinearGradient></Animated.View>
    </Pressable>
  );
}

const HEART = "M24 42C10 31 4 24 4 15.5C4 9.5 8.5 5 14 5C18 5 21.7 7.2 24 11C26.3 7.2 30 5 34 5C39.5 5 44 9.5 44 15.5C44 24 38 31 24 42Z";
const WAVE = "M0 5Q12 -1 24 5T48 5T72 5T96 5T120 5T144 5V60H0Z";

/** Cœur liquide : il se remplit par vagues quand `on` passe à vrai, et se vide sinon. Les vagues ne font que se déplacer ;
 *  un cache de la couleur du fond (`paper`), percé d'un cœur, est posé dessus : la carte graphique fait tout. */
export function LiquidHeart({ on, size = 26, ink = C.ink, paper = C.surface }: { on: boolean; size?: number; ink?: string; paper?: string }) {
  const u = size / 48, level = useSharedValue(on ? 1 : 0), drift = useSharedValue(0), pop = useSharedValue(1), first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    drift.value = 0; drift.value = withTiming(1, { duration: 1200, easing: Easing.linear });
    level.value = withTiming(on ? 1 : 0, { duration: on ? 900 : 420, easing: Easing.inOut(Easing.quad) });
    if (on) pop.value = withDelay(760, withSequence(withTiming(1.16, { duration: 110 }), withSpring(1, SNAP)));
  }, [on, level, drift, pop]);
  const up = (v: number) => { "worklet"; return (48 - v * 55) * u; };
  const front = useAnimatedStyle(() => ({ transform: [{ translateX: -48 * u * drift.value }, { translateY: up(level.value) }] })), back = useAnimatedStyle(() => ({ transform: [{ translateX: -48 * u * (1 - drift.value) - 20 * u }, { translateY: up(level.value) - 3 * u }] }));
  const box = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const wave = (opacity: number) => <Svg width={144 * u} height={60 * u} viewBox="0 0 144 60"><Path d={WAVE} fill={C.signal} fillOpacity={opacity} /></Svg>;
  return (
    <Animated.View style={[{ width: size, height: size }, box]}>
      <View style={{ position: "absolute", left: 1, top: 1, width: size - 2, height: size - 2, overflow: "hidden" }}>
        <Animated.View style={[{ position: "absolute", left: 0, top: 0 }, back]}>{wave(0.45)}</Animated.View><Animated.View style={[{ position: "absolute", left: 0, top: 0 }, front]}>{wave(1)}</Animated.View></View>
      <View style={{ position: "absolute", left: 0, top: 0 }}><Svg width={size} height={size} viewBox="0 0 48 48"><Path d={`M-1 -1H49V49H-1Z${HEART}`} fill={paper} fillRule="evenodd" /><Path d={HEART} fill="none" stroke={ink} strokeWidth={3} strokeLinejoin="round" /></Svg></View>
    </Animated.View>
  );
}
