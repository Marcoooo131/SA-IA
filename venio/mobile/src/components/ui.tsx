// Composants communs. Tout ce qui bouge passe par Reanimated (fil d'affichage natif, 60 à 120 images par seconde selon
// l'écran) et respecte le réglage « Supprimer les animations » du téléphone.
import { Check, CircleAlert, MessageSquare, Phone, X, type LucideIcon } from "lucide-react-native";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { GestureDetector, GestureHandlerRootView, usePanGesture } from "react-native-gesture-handler";
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, interpolate, LinearTransition, SlideInDown, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import { buzz, C, SETTLE, SHADOW, SNAP } from "../theme";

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

/** Arrivée décalée des éléments d'une liste (huit au plus, ensuite tous ensemble). */
export const Rise = ({ i = 0, children, style }: { i?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) => (
  <Animated.View entering={FadeInDown.delay(Math.min(i, 7) * 45).springify().stiffness(SETTLE.stiffness).damping(SETTLE.damping).mass(SETTLE.mass)} style={style}>{children}</Animated.View>
);

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <View style={s.rowBetween}><Text style={s.sectionTitle} accessibilityRole="header">{title}</Text>{action}</View>
      {children}
    </View>
  );
}
export const Card = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[s.card, style]}>{children}</View>;
export const Divider = () => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: C.line, marginLeft: 16 }} />;
export const Empty = ({ children }: { children: ReactNode }) => <Animated.View entering={FadeIn.duration(260)} style={s.empty}><Text style={{ color: C.muted, textAlign: "center", lineHeight: 20 }}>{children}</Text></Animated.View>;
export const ErrorText = ({ children }: { children: ReactNode }) => <Animated.Text entering={FadeInDown.duration(220)} accessibilityRole="alert" style={s.error}>{children}</Animated.Text>;

/** Forme grise de ce qui arrive : évite le vide et les sauts. */
export function Loading({ rows = 4 }: { rows?: number }) {
  const v = useSharedValue(0.45);
  useEffect(() => { v.value = withRepeat(withTiming(1, { duration: 760, easing: Easing.inOut(Easing.quad) }), -1, true); }, [v]);
  const a = useAnimatedStyle(() => ({ opacity: v.value }));
  return (
    <Card style={{ overflow: "hidden" }}><Animated.View style={a} accessibilityLabel="Chargement">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={[s.row, { minHeight: 68 }]}><View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.sunken }} />
          <View style={{ flex: 1, gap: 8 }}><View style={{ height: 12, borderRadius: 6, backgroundColor: C.sunken, width: `${66 - (i % 3) * 12}%` }} /><View style={{ height: 10, borderRadius: 5, backgroundColor: C.sunken, width: `${42 + (i % 2) * 10}%` }} /></View></View>))}
    </Animated.View></Card>
  );
}

export function Button({ title, onPress, variant = "primary", disabled, busy, Icon, style }:
  { title: string; onPress: () => void; variant?: "primary" | "secondary" | "danger" | "signal" | "night"; disabled?: boolean; busy?: boolean; Icon?: LucideIcon; style?: StyleProp<ViewStyle> }) {
  const [bg, fg, border] = { primary: [C.ink, "#fff", C.ink], secondary: [C.surface, C.ink, C.line], danger: [C.surface, C.danger, C.line], signal: [C.signal, C.ink, C.signal], night: ["transparent", "#fff", "rgba(255,255,255,0.22)"] }[variant];
  return (
    <Touch onPress={onPress} disabled={disabled || busy} haptic="press" accessibilityState={{ disabled, busy }} style={[s.button, { backgroundColor: bg, borderColor: border, opacity: disabled ? 0.45 : 1 }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : <>{Icon && <Icon size={18} color={fg} strokeWidth={2} />}<Text numberOfLines={1} style={{ color: fg, fontWeight: "700", fontSize: 15 }}>{title}</Text></>}
    </Touch>
  );
}

export const LinkText = ({ title, onPress }: { title: string; onPress: () => void }) => <Touch onPress={onPress} hitSlop={14} haptic="tap"><Text style={{ color: C.muted, fontSize: 14, fontWeight: "600", textDecorationLine: "underline" }}>{title}</Text></Touch>;

/** Appeler ou écrire au client, en un geste. */
export function ContactButtons({ phone }: { phone: string | null }) {
  if (!phone) return null;
  const tel = phone.replace(/\s/g, "");
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      <Touch accessibilityLabel={`SMS au ${phone}`} haptic="press" depth={0.88} onPress={() => Linking.openURL(`sms:${tel}`)} style={[s.round, { backgroundColor: C.sunken }]}><MessageSquare size={18} color={C.ink} strokeWidth={1.9} /></Touch>
      <Touch accessibilityLabel={`Appeler le ${phone}`} haptic="press" depth={0.88} onPress={() => Linking.openURL(`tel:${tel}`)} style={[s.round, { backgroundColor: C.ink }]}><Phone size={18} color="#fff" strokeWidth={1.9} /></Touch>
    </View>
  );
}

/** Choix en pastilles : le fond sombre glisse vers le choix. */
export function Pills<T extends string>({ items, value, onChange }: { items: [T, string][]; value: T; onChange: (v: T) => void }) {
  const [box, setBox] = useState<Record<string, { x: number; w: number }>>({});
  const x = useSharedValue(0), w = useSharedValue(0), on = box[value];
  useEffect(() => { if (on) { x.value = w.value ? withSpring(on.x, SNAP) : on.x; w.value = w.value ? withSpring(on.w, SNAP) : on.w; } }, [on, x, w]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }], width: w.value }));
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16 }}>
      <View style={{ flexDirection: "row", backgroundColor: C.sunken, borderRadius: 24, padding: 4 }}>
        <Animated.View style={[{ position: "absolute", top: 4, bottom: 4, left: 0, borderRadius: 20, backgroundColor: C.ink }, a]} />
        {items.map(([v, l]) => (
          <Pressable key={v} accessibilityRole="tab" accessibilityState={{ selected: v === value }} onLayout={(e) => { const { x: X, width } = e.nativeEvent.layout; setBox((b) => ({ ...b, [v]: { x: X, w: width } })); }} onPress={() => { if (v !== value) { buzz.tap(); onChange(v); } }} style={{ minHeight: 40, paddingHorizontal: 18, justifyContent: "center" }}>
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
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(7,13,30,0.5)" }, veil]}><Pressable accessibilityLabel="Fermer" style={{ flex: 1 }} onPress={leave} /></Animated.View>
        <Animated.View accessibilityViewIsModal style={[{ backgroundColor: C.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: height - insets.top - 24 }, sheet]}>
          <GestureDetector gesture={pan}><View style={{ paddingTop: 10, paddingBottom: 12, paddingHorizontal: 20 }}>
            <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#cfcbc1", marginBottom: 14 }} />
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}><View style={{ flex: 1 }}><Text style={{ fontSize: 20, fontWeight: "700", color: C.ink }} numberOfLines={1}>{title}</Text>{!!subtitle && <Text style={{ color: C.muted, marginTop: 2, fontSize: 14 }}>{subtitle}</Text>}</View>
              <Touch accessibilityLabel="Fermer" onPress={leave} hitSlop={10} style={[s.round, { backgroundColor: C.sunken, width: 36, height: 36 }]}><X size={18} color={C.ink} /></Touch></View>
          </View></GestureDetector>
          <ScrollView bounces={false} style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: footer ? 12 : insets.bottom + 24, gap: 16 }}>{children}</ScrollView>
          {footer && <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line }}>{footer}</View>}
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
  empty: { borderRadius: 18, backgroundColor: C.sunken, padding: 22 },
  error: { color: C.danger, backgroundColor: C.dangerSoft, padding: 14, borderRadius: 14, overflow: "hidden", lineHeight: 20 },
  button: { height: 50, borderRadius: 14, borderWidth: 1, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 16, fontWeight: "600", color: C.ink },
  sub: { fontSize: 13, color: C.muted, marginTop: 2 },
  input: { height: 52, borderRadius: 14, borderWidth: 1, borderColor: "#cfcbc1", backgroundColor: C.surface, paddingHorizontal: 14, fontSize: 16, color: C.ink },
  toast: { position: "absolute", alignSelf: "center", maxWidth: "88%", flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.ink, borderRadius: 26, paddingVertical: 13, paddingLeft: 16, paddingRight: 20, boxShadow: "0 18px 36px -12px rgba(20,33,61,0.55)" },
});
