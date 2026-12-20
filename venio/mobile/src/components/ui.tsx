import { type ReactNode } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { MessageSquare, Phone } from "lucide-react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { C } from "../theme";

export function LogoMark({ size = 28, ink = C.ink }: { size?: number; ink?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <Path d="M6.5 23.5C13.5 23.5 12 10 19.6 10" stroke={ink} strokeWidth={2.4} strokeLinecap="round" />
      <Circle cx={24.1} cy={10} r={4.5} stroke={ink} strokeWidth={2.4} />
      <Circle cx={6.5} cy={23.5} r={3} fill={C.signal} />
    </Svg>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <View style={s.rowBetween}>
        <Text style={s.sectionTitle}>{title}</Text>
        {action}
      </View>
      {children}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: C.line }} />;
}

export function Empty({ children }: { children: ReactNode }) {
  return <View style={s.empty}><Text style={{ color: C.muted, textAlign: "center" }}>{children}</Text></View>;
}

export function Loading() {
  return <View style={{ padding: 32 }}><ActivityIndicator color={C.ink} /></View>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  return <Text style={s.error}>{children}</Text>;
}

export function Button({ title, onPress, variant = "primary", disabled }:
  { title: string; onPress: () => void; variant?: "primary" | "secondary" | "danger"; disabled?: boolean }) {
  const bg = variant === "primary" ? C.ink : C.surface;
  const fg = variant === "primary" ? "#fff" : variant === "danger" ? C.danger : C.ink;
  return (
    <Pressable onPress={onPress} disabled={disabled}
      style={({ pressed }) => [s.button, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        variant !== "primary" && { borderWidth: 1, borderColor: C.line }]}>
      <Text style={{ color: fg, fontWeight: "600", fontSize: 15 }}>{title}</Text>
    </Pressable>
  );
}

export function LinkText({ title, onPress }: { title: string; onPress: () => void }) {
  return <Pressable onPress={onPress} hitSlop={8}><Text style={{ color: C.muted, fontSize: 12, fontWeight: "600", textDecorationLine: "underline" }}>{title}</Text></Pressable>;
}

/** Appeler ou écrire au client, en un geste. */
export function ContactButtons({ phone }: { phone: string | null }) {
  if (!phone) return null;
  const tel = phone.replace(/\s/g, "");
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      <Pressable accessibilityLabel={`SMS au ${phone}`} onPress={() => Linking.openURL(`sms:${tel}`)} style={[s.round, { backgroundColor: C.sunken }]}>
        <MessageSquare size={18} color={C.ink} strokeWidth={1.9} />
      </Pressable>
      <Pressable accessibilityLabel={`Appeler le ${phone}`} onPress={() => Linking.openURL(`tel:${tel}`)} style={[s.round, { backgroundColor: C.ink }]}>
        <Phone size={18} color="#fff" strokeWidth={1.9} />
      </Pressable>
    </View>
  );
}

export const s = StyleSheet.create({
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  sectionTitle: { fontSize: 14, fontWeight: "700", color: C.ink },
  card: { backgroundColor: C.surface, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line, overflow: "hidden" },
  empty: { borderRadius: 14, borderWidth: 1, borderStyle: "dashed", borderColor: C.line, padding: 20 },
  error: { color: C.danger, backgroundColor: "#fdecea", padding: 12, borderRadius: 10, overflow: "hidden" },
  button: { height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 15, fontWeight: "600", color: C.ink },
  sub: { fontSize: 12, color: C.muted, marginTop: 2 },
  input: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface, paddingHorizontal: 14, fontSize: 16, color: C.ink },
});
