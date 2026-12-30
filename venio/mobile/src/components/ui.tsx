// Composants communs. Tout ce qui bouge passe par Reanimated (fil d'affichage natif, 60 à 120 images par seconde selon
// l'écran) et respecte le réglage « Supprimer les animations » du téléphone.
import { Check, CircleAlert, MessageSquare, Phone, X, type LucideIcon } from "lucide-react-native";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type GestureResponderEvent, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { GestureDetector, GestureHandlerRootView, usePanGesture } from "react-native-gesture-handler";
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, interpolate, LinearTransition, SlideInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import { useStretch } from "../motion";
import { buzz, C, SETTLE, SHADOW, SNAP } from "../theme";
import { t } from "../langue";

export function LogoMark({ size = 28, ink = C.ink }: { size?: number; ink?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <Path d="M6.5 23.5C13.5 23.5 12 10 19.6 10" stroke={ink} strokeWidth={2.4} strokeLinecap="round" />
      <Circle cx={24.1} cy={10} r={4.5} stroke={ink} strokeWidth={2.4} />
      <Circle cx={6.5} cy={23.5} r={3} fill={C.signal} />
    </Svg>
  );
}

/** Zone tactile : s'enfonce sous le doigt et revient avec un ressort. `haptic` : petite vibration au toucher. */
export function Touch({ children, style, depth = 0.96, haptic, onPress, ...p }: Omit<PressableProps, "style" | "children"> & { children: ReactNode; style?: StyleProp<ViewStyle>; depth?: number; haptic?: "tap" | "press" }) {
  const v = useSharedValue(1);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: v.value }] }));
  return (
    <Pressable {...p} accessibilityRole={p.accessibilityRole ?? "button"} onPressIn={() => { v.value = withTiming(depth, { duration: 90 }); }} onPressOut={() => { v.value = withSpring(1, SNAP); }}
      onPress={(e) => { if (haptic) buzz[haptic](); onPress?.(e); }}>
      <Animated.View style={[style, a]}>{children}</Animated.View>
    </Pressable>
  );
}

/** Arrivée décalée des éléments d'une liste (huit au plus, ensuite tous ensemble). Animations coupées sur le téléphone (accessibilité,
 *  économie d'énergie) : tout s'affiche d'un coup. Une arrivée retardée y restait parfois invisible, formulaire de connexion compris. */
export const Rise = ({ i = 0, children, style }: { i?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) => (
  <Animated.View entering={useReducedMotion() ? undefined : FadeInDown.delay(Math.min(i, 7) * 45).springify().stiffness(SETTLE.stiffness).damping(SETTLE.damping).mass(SETTLE.mass)} style={style}>{children}</Animated.View>
);

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <View style={s.rowBetween}><Text style={s.sectionTitle} accessibilityRole="header">{title}</Text>{action}</View>
      {children}
    </View>
  );
}
export const Card = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[s.card, style]}>{children}</View>;
export const Divider = () => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: C.line, marginLeft: 13 }} />;
export const Empty = ({ children }: { children: ReactNode }) => <Animated.View entering={FadeIn.duration(260)} style={s.empty}><Text style={{ color: C.muted, textAlign: "center", lineHeight: 20 }}>{children}</Text></Animated.View>;
export const ErrorText = ({ children }: { children: ReactNode }) => <Animated.Text entering={FadeInDown.duration(220)} accessibilityRole="alert" style={s.error}>{children}</Animated.Text>;

/** Forme grise de ce qui arrive : évite le vide et les sauts. */
export function Loading({ rows = 4 }: { rows?: number }) {
  const v = useSharedValue(0.45);
  useEffect(() => { v.value = withRepeat(withTiming(1, { duration: 760, easing: Easing.inOut(Easing.quad) }), -1, true); }, [v]);
  const a = useAnimatedStyle(() => ({ opacity: v.value }));
  return (
    <Card style={{ overflow: "hidden" }}><Animated.View style={a} accessibilityLabel={t("Chargement")}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={[s.row, { minHeight: 68 }]}><View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.sunken }} />
          <View style={{ flex: 1, gap: 8 }}><View style={{ height: 12, borderRadius: 6, backgroundColor: C.sunken, width: `${66 - (i % 3) * 12}%` }} /><View style={{ height: 10, borderRadius: 5, backgroundColor: C.sunken, width: `${42 + (i % 2) * 10}%` }} /></View></View>))}
    </Animated.View></Card>
  );
}

const LOOKS = {   // fond, texte, contour, tranche
  primary: [C.ink, "#fff", C.ink, "#050b1c"], secondary: [C.surface, C.ink, "#d9d4ca", "#cfc9bc"], danger: [C.surface, C.danger, "#eabdb7", "#e3aaa3"], signal: [C.signal, C.ink, C.signal, "#a6560d"], night: ["rgba(255,255,255,0.06)", "#fff", "rgba(255,255,255,0.3)", "transparent"],
} as const;
const EDGE = 3;

/** Bouton en relief. Il s'enfonce, et son texte va vers le doigt. `busy` : il s'aplatit en barre de progression.
 *  `done` : la barre se rouvre en vert avec ce texte. */
export function Button({ title, onPress, variant = "primary", disabled, busy, done, big, Icon }:
  { title: string; onPress: () => void; variant?: keyof typeof LOOKS; disabled?: boolean; busy?: boolean; done?: string | false; big?: boolean; Icon?: LucideIcon }) {
  const [bg, fg, border, edge] = LOOKS[variant], H = big ? 56 : 50, reduced = useReducedMotion(), bar = !!busy && !done && !reduced, W = useRef(1);
  const down = useSharedValue(0), px = useSharedValue(0), py = useSharedValue(0), open = useSharedValue(1), p = useSharedValue(0);
  useEffect(() => {
    if (bar) { open.value = withTiming(0, { duration: 230, easing: Easing.out(Easing.cubic) }); p.value = 0; p.value = withDelay(120, withTiming(0.93, { duration: 6000, easing: Easing.out(Easing.poly(5)) })); }
    else { open.value = withSpring(1, { stiffness: 300, damping: 24, mass: 0.7 }); p.value = 0; }
  }, [bar, open, p]);
  const lean = (e: GestureResponderEvent) => { const { locationX: x, locationY: y } = e.nativeEvent; px.value = withTiming(Math.max(-1, Math.min(1, (x / W.current) * 2 - 1)) * 7, { duration: 110 }); py.value = withTiming(Math.max(-1, Math.min(1, (y / H) * 2 - 1)) * 2, { duration: 110 }); };
  const face = useAnimatedStyle(() => { const o = Math.min(1, open.value); return { top: down.value * EDGE + (1 - o) * (H / 2 - 4), height: 8 + (H - 8) * o, borderRadius: 4 + 10 * o, transform: [{ translateX: px.value * 0.3 }] }; });
  const side = useAnimatedStyle(() => ({ opacity: interpolate(open.value, [0.7, 1], [0, 1], "clamp") })), text = useAnimatedStyle(() => ({ opacity: interpolate(open.value, [0.6, 1], [0, 1], "clamp"), transform: [{ translateX: px.value }, { translateY: py.value }] })), fill = useAnimatedStyle(() => ({ width: `${p.value * 100}%` }));
  const label = done || title, color = done ? "#fff" : fg;
  return (
    <Pressable disabled={disabled || busy || !!done} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, busy }} onLayout={(e) => { W.current = e.nativeEvent.layout.width || 1; }}
      onPressIn={(e) => { down.value = withTiming(1, { duration: 70 }); lean(e); }} onPressMove={lean} onPressOut={() => { down.value = withSpring(0, SNAP); px.value = withSpring(0, SNAP); py.value = withSpring(0, SNAP); }} onPress={() => { buzz.press(); onPress(); }} style={{ height: H + EDGE, opacity: disabled && !busy && !done ? 0.45 : 1 }}>
      <View pointerEvents="none" style={{ flex: 1 }}>
        <Animated.View style={[{ position: "absolute", left: 0, right: 0, top: EDGE, height: H, borderRadius: 14, backgroundColor: done ? "#135233" : edge }, side]} />
        <Animated.View style={[{ position: "absolute", left: 0, right: 0, overflow: "hidden", borderWidth: bar ? 0 : 1, borderColor: done ? C.good : border, backgroundColor: bar ? (variant === "night" || variant === "signal" ? "rgba(255,255,255,0.28)" : "#d4d7de") : done ? C.good : bg }, face]}>{bar && <Animated.View style={[{ height: "100%", borderRadius: 4, backgroundColor: C.signal }, fill]} />}</Animated.View>
        <Animated.View style={[{ height: H, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 13, top: 0 }, text]}>
          {busy && reduced ? <ActivityIndicator color={color} /> : <>{Icon && !done && <Icon size={big ? 21 : 18} color={color} strokeWidth={2} />}{!!done && <Check size={19} color="#fff" strokeWidth={3} />}<Text numberOfLines={big ? 2 : 1} style={{ color, fontWeight: "700", fontSize: big ? 17 : 15, flexShrink: 1, textAlign: "center" }}>{label}</Text></>}</Animated.View>
      </View>
    </Pressable>
  );
}

export const LinkText = ({ title, onPress }: { title: string; onPress: () => void }) => <Touch onPress={onPress} hitSlop={14} haptic="tap"><Text style={{ color: C.muted, fontSize: 14, fontWeight: "600", textDecorationLine: "underline" }}>{title}</Text></Touch>;

/** Appeler ou écrire au client, en un geste. */
export function ContactButtons({ phone }: { phone: string | null }) {
  if (!phone) return null;
  const tel = phone.replace(/\s/g, "");
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      <Touch accessibilityLabel={t("SMS au {0}", phone)} haptic="press" depth={0.88} onPress={() => Linking.openURL(`sms:${tel}`)} style={[s.round, { backgroundColor: C.sunken }]}><MessageSquare size={18} color={C.ink} strokeWidth={1.9} /></Touch>
      <Touch accessibilityLabel={t("Appeler le {0}", phone)} haptic="press" depth={0.88} onPress={() => Linking.openURL(`tel:${tel}`)} style={[s.round, { backgroundColor: C.ink }]}><Phone size={18} color="#fff" strokeWidth={1.9} /></Touch>
    </View>
  );
}

/** Choix en pastilles : le fond sombre s'étire vers le choix, puis se resserre. */
export function Pills<T extends string>({ items, value, onChange }: { items: [T, string][]; value: T; onChange: (v: T) => void }) {
  const [box, setBox] = useState<Record<string, { x: number; w: number }>>({});
  const on = box[value], a = useStretch(on?.x, on?.w);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -21 }} contentContainerStyle={{ paddingHorizontal: 21 }}>
      <View style={{ flexDirection: "row", backgroundColor: C.sunken, borderRadius: 24, padding: 5 }}>
        <Animated.View style={[{ position: "absolute", top: 4, bottom: 4, left: 0, borderRadius: 20, backgroundColor: C.ink }, a]} />
        {items.map(([v, l]) => (
          <Pressable key={v} accessibilityRole="tab" accessibilityState={{ selected: v === value }} onLayout={(e) => { const { x: X, width } = e.nativeEvent.layout; setBox((b) => ({ ...b, [v]: { x: X, w: width } })); }} onPress={() => { if (v !== value) { buzz.tap(); onChange(v); } }} style={{ minHeight: 40, paddingHorizontal: 21, justifyContent: "center" }}>
            <Text style={{ fontWeight: "600", fontSize: 14, color: v === value ? "#fff" : C.muted }}>{l}</Text></Pressable>))}
      </View>
    </ScrollView>
  );
}

/** Panneau qui monte du bas : se tire vers le bas pour fermer, comme les panneaux du téléphone. */
export function Sheet({ title, subtitle, onClose, children, footer }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const { height } = useWindowDimensions(), insets = useSafeAreaInsets();
  const y = useSharedValue(height), ended = useRef(false);
  const end = useCallback(() => { if (!ended.current) { ended.current = true; onClose(); } }, [onClose]);
  useEffect(() => { y.value = withSpring(0, SETTLE); }, [y]);
  const leave = useCallback(() => { y.value = withTiming(height, { duration: 210, easing: Easing.in(Easing.quad) }, () => scheduleOnRN(end)); }, [y, height, end]);
  const pan = usePanGesture({
    activeOffsetY: 8,
    onUpdate: (e) => { y.value = Math.max(0, e.translationY); },
    onDeactivate: (e) => { if (e.translationY > 120 || e.velocityY > 900) y.value = withTiming(height, { duration: 190 }, () => scheduleOnRN(end)); else y.value = withSpring(0, SETTLE); },
  });
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] })), veil = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, height * 0.7], [1, 0], "clamp") }));
  return (
    <Modal transparent visible statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={leave}>
      <GestureHandlerRootView style={{ flex: 1, justifyContent: "flex-end" }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(7,13,30,0.5)" }, veil]}><Pressable accessibilityLabel={t("Fermer")} style={{ flex: 1 }} onPress={leave} /></Animated.View>
        <Animated.View accessibilityViewIsModal style={[{ backgroundColor: C.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: height - insets.top - 24 }, sheet]}>
          <GestureDetector gesture={pan}><View style={{ paddingTop: 8, paddingBottom: 13, paddingHorizontal: 21 }}>
            <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#cfcbc1", marginBottom: 13 }} />
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 13 }}><View style={{ flex: 1 }}><Text style={{ fontSize: 20, fontWeight: "700", color: C.ink }} numberOfLines={1}>{title}</Text>{!!subtitle && <Text style={{ color: C.muted, marginTop: 2, fontSize: 14 }}>{subtitle}</Text>}</View>
              <Touch accessibilityLabel={t("Fermer")} onPress={leave} hitSlop={10} style={[s.round, { backgroundColor: C.sunken, width: 36, height: 36 }]}><X size={18} color={C.ink} /></Touch></View>
          </View></GestureDetector>
          <ScrollView bounces={false} style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 21, paddingBottom: footer ? 13 : insets.bottom + 21, gap: 13 }}>{children}</ScrollView>
          {footer && <View style={{ paddingHorizontal: 21, paddingTop: 13, paddingBottom: insets.bottom + 13, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line }}>{footer}</View>}
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

// ------------------------------------------------------------------ messages de confirmation
type Note = { id: number; text: string; bad?: boolean };
const ToastContext = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [note, setNote] = useState<Note | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const insets = useSafeAreaInsets();
  const push = useCallback((text: string, bad?: boolean) => { clearTimeout(timer.current); setNote({ id: Date.now(), text, bad }); if (bad) buzz.error(); else buzz.done(); timer.current = setTimeout(() => setNote(null), bad ? 5000 : 3200); }, []);
  return (
    <ToastContext.Provider value={push}>{children}
      {note && <Animated.View key={note.id} pointerEvents="none" accessibilityLiveRegion="polite" entering={SlideInDown.springify().stiffness(260).damping(24)} exiting={FadeOut.duration(180)} style={[s.toast, { bottom: insets.bottom + 86 }]}>
        <Animated.View entering={ZoomIn.delay(140).springify().stiffness(320).damping(16)}>{note.bad ? <CircleAlert size={20} color="#ff9b8f" /> : <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: "#58d69a", alignItems: "center", justifyContent: "center" }}><Check size={14} color={C.ink} strokeWidth={3} /></View>}</Animated.View>
        <Text style={{ color: "#fff", fontWeight: "600", flexShrink: 1 }}>{note.text}</Text></Animated.View>}
    </ToastContext.Provider>
  );
}

/** Secousse brève d'un formulaire refusé. */
export function useShake() {
  const x = useSharedValue(0), style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const shake = useCallback(() => { buzz.error(); x.value = withSequence(withTiming(-8, { duration: 60 }), withTiming(7, { duration: 70 }), withTiming(-4, { duration: 70 }), withDelay(0, withSpring(0, SNAP))); }, [x]);
  return { style, shake };
}
export const reflow = LinearTransition.springify().stiffness(SETTLE.stiffness).damping(SETTLE.damping);

export const s = StyleSheet.create({
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 24 },
  sectionTitle: { fontSize: 17, fontWeight: "700", color: C.ink, letterSpacing: -0.2 },
  card: { backgroundColor: C.surface, borderRadius: 18, boxShadow: SHADOW },
  empty: { borderRadius: 18, backgroundColor: C.sunken, padding: 21 },
  error: { color: C.danger, backgroundColor: C.dangerSoft, padding: 13, borderRadius: 14, overflow: "hidden", lineHeight: 20 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 13, paddingHorizontal: 13, paddingVertical: 13 },
  title: { fontSize: 16, fontWeight: "600", color: C.ink },
  sub: { fontSize: 13, color: C.muted, marginTop: 2 },
  input: { height: 52, borderRadius: 14, borderWidth: 1, borderColor: "#cfcbc1", backgroundColor: C.surface, paddingHorizontal: 13, fontSize: 16, color: C.ink },
  toast: { position: "absolute", alignSelf: "center", maxWidth: "88%", flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.ink, borderRadius: 26, paddingVertical: 13, paddingLeft: 13, paddingRight: 21, boxShadow: "0 18px 36px -12px rgba(20,33,61,0.55)" },
});
