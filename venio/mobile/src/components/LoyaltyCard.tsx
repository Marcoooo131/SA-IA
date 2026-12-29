// Carte de fidélité native : même recto que chez le client, avec apparition en rotation et tampon qui vient se poser.
// Animations sur le fil natif (transform et opacité seulement) ; aucune si le téléphone demande de les réduire.
import { Check, Gift } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { SITE } from "../api";
import { euros } from "../theme";
import { t } from "../langue";

export type Program = {
  enabled: boolean; mode: "cagnotte" | "tampons"; percent: number; stamps_goal: number; reward_label: string;
  card_title?: string | null; card_finish?: "mat" | "verre" | "metal"; card_color?: string | null; card_pattern?: "fil" | "lignes" | "aucun";
  business?: { name: string; logo_url: string | null; color: string | null };
};
export type CardInfo = { id: string; number?: string; first_name: string; last_name: string | null; balance_cents: number; stamps: number; visits: number };

const INK = "#14213d", WHITE = "#ffffff";
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (h: string) => { const [r, g, b] = rgb(h).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mix = (h: string, to: string, t: number) => { const a = rgb(h), b = rgb(to); return "#" + a.map((v, i) => Math.round(v * (1 - t) + b[i] * t).toString(16).padStart(2, "0")).join(""); };

/** Mêmes règles de lisibilité que sur le site (web/src/components/loyalty/model.ts). */
export function palette(color?: string | null) {
  let bg = color && /^#[0-9a-f]{6}$/i.test(color) ? color : INK;
  const fg = contrast(bg, WHITE) >= 4.5 ? WHITE : contrast(bg, INK) >= 4.5 ? INK : WHITE;
  for (let i = 0; fg === WHITE && i < 40 && contrast(bg, fg) < 7; i++) bg = mix(bg, "#000000", 0.05);
  return { bg, fg, deep: mix(bg, fg === WHITE ? "#000000" : WHITE, 0.36) };
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced).catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => sub.remove();
  }, []);
  return reduced;
}

function StampSlot({ size, on, index, last, fg, bg, land }: { size: number; on: boolean; index: number; last: boolean; fg: string; bg: string; land: boolean }) {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!land) { v.setValue(1); return; }
    v.setValue(0);
    Animated.sequence([Animated.delay(120), Animated.spring(v, { toValue: 1, useNativeDriver: true, friction: 6, tension: 60 })]).start();
  }, [land, v]);
  const Icon = last ? Gift : Check;
  return (
    <View style={{ width: size, height: size, zIndex: land ? 3 : 0 }}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: size, borderWidth: 1.3, borderColor: fg, opacity: 0.62 }]} />
      <View style={[StyleSheet.absoluteFill, st.center]}>{last ? <Gift size={size * 0.5} color={fg} strokeWidth={2} /> : <Text style={{ color: fg, fontSize: size * 0.36, fontWeight: "600" }}>{index + 1}</Text>}</View>
      {on && <Animated.View style={[StyleSheet.absoluteFill, st.center, { borderRadius: size, backgroundColor: fg, opacity: v.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 1, 1], extrapolate: "clamp" }),
        transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [150, 0] }) }, { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-170, 0] }) },
          { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["-80deg", "0deg"] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [2.5, 1] }) }] }]}>
        <Icon size={size * 0.55} color={bg} strokeWidth={3} /></Animated.View>}
    </View>
  );
}

export function LoyaltyCard({ program, card, landing, width }: { program: Program; card: CardInfo; landing: boolean; width: number }) {
  const reduced = useReducedMotion();
  const W = width, H = W / 1.586, u = W / 100;
  const { bg, fg, deep } = palette(program.card_color || program.business?.color);
  const enter = useRef(new Animated.Value(0)).current;
  const [logoOk, setLogoOk] = useState(true);
  useEffect(() => {
    if (reduced) { enter.setValue(1); return; }
    Animated.timing(enter, { toValue: 1, duration: 620, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [enter, reduced]);
  const goal = program.stamps_goal, cols = goal <= 6 ? goal : Math.ceil(goal / 2);
  const size = Math.min(goal <= 4 ? 15.5 : goal <= 6 ? 12.8 : 10.6, (88 - (cols - 1) * 1.9) / cols) * u;
  const logo = program.business?.logo_url, finish = program.card_finish ?? "mat", pattern = program.card_pattern ?? "fil";
  const ready = program.mode === "tampons" && card.stamps >= goal;
  return (
    <Animated.View accessible accessibilityLabel={t("Carte de {0}, {1}", card.first_name, program.mode === "tampons" ? t("{0} tampons sur {1}", card.stamps, goal) : t("cagnotte {0}", euros(card.balance_cents)))}
      style={{ width: W, height: H, borderRadius: 5.4 * u, backgroundColor: bg, elevation: 10, shadowColor: INK, shadowOpacity: 0.3, shadowRadius: 14, shadowOffset: { width: 0, height: 8 },
        opacity: enter.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
        transform: [{ perspective: 1000 }, { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }, { rotateX: enter.interpolate({ inputRange: [0, 1], outputRange: ["28deg", "0deg"] }) }, { rotateY: enter.interpolate({ inputRange: [0, 1], outputRange: ["-48deg", "0deg"] }) }] }}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: 5.4 * u, overflow: "hidden" }]}>
        <Svg width={W} height={H} viewBox="0 0 400 252" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="fond" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={bg} /><Stop offset="1" stopColor={deep} /></LinearGradient>
            <LinearGradient id="reflet" x1="0" y1="0" x2="1" y2={finish === "metal" ? "0.1" : "0.5"}><Stop offset="0" stopColor="#fff" stopOpacity="0" /><Stop offset="0.22" stopColor="#fff" stopOpacity={finish === "mat" ? "0.07" : "0.15"} /><Stop offset={finish === "verre" ? "0.23" : "0.46"} stopColor="#fff" stopOpacity="0" /></LinearGradient>
          </Defs>
          <Rect width="400" height="252" fill="url(#fond)" />
          {finish === "metal" && Array.from({ length: 42 }, (_, i) => <Path key={i} d={`M0 ${i * 6 + 2}H400`} stroke={i % 3 ? "#fff" : "#000"} strokeOpacity={i % 2 ? 0.035 : 0.06} strokeWidth={0.8 + (i % 3) * 0.5} />)}
          {pattern === "fil" && <><Path d="M178 236C262 236 244 78 334 78" stroke={fg} strokeOpacity={0.1} strokeWidth={24} strokeLinecap="round" fill="none" /><Circle cx={388} cy={78} r={54} stroke={fg} strokeOpacity={0.1} strokeWidth={24} fill="none" /></>}
          {pattern === "lignes" && Array.from({ length: 15 }, (_, i) => <Path key={i} d={`M${170 + i * 17} 252C${250 + i * 15} 180 ${230 + i * 19} 90 ${330 + i * 15} 0`} stroke={fg} strokeOpacity={0.12} strokeWidth={1.6} fill="none" />)}
          <Rect width="400" height="252" fill="url(#reflet)" />
        </Svg>
      </View>
      <View style={[StyleSheet.absoluteFill, { borderRadius: 5.4 * u, borderWidth: finish === "mat" ? StyleSheet.hairlineWidth : 1.2, borderColor: finish === "verre" ? "rgba(255,255,255,.55)" : "rgba(255,255,255,.28)" }]} />
      <View style={{ flex: 1, justifyContent: "space-between", paddingHorizontal: 6 * u, paddingVertical: 5.4 * u }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 3 * u }}>
          {!!logo && logoOk && <Image source={{ uri: logo.startsWith("/") ? `${SITE}${logo}` : logo }} onError={() => setLogoOk(false)} style={{ width: 11 * u, height: 11 * u, borderRadius: 6 * u, backgroundColor: "#fff" }} />}
          <View style={{ flex: 1 }}>
            <Text allowFontScaling={false} numberOfLines={2} style={{ color: fg, fontSize: 5.1 * u, lineHeight: 5.9 * u, fontWeight: "700" }}>{program.business?.name ?? t("Votre commerce")}</Text>
            <Text allowFontScaling={false} numberOfLines={1} style={{ color: fg, fontSize: 3.2 * u }}>{program.card_title || t("Carte de fidélité")}</Text>
          </View>
        </View>
        {program.mode === "cagnotte" ? (
          <View><Text allowFontScaling={false} style={{ color: fg, fontSize: 3.2 * u }}>{t("Cagnotte")}</Text><Text allowFontScaling={false} style={{ color: fg, fontSize: 10.5 * u, fontWeight: "700", letterSpacing: -0.5 }}>{euros(card.balance_cents)}</Text></View>
        ) : goal > 20 ? (
          <View style={{ height: 2.6 * u, borderRadius: 9, backgroundColor: fg === WHITE ? "rgba(255,255,255,.24)" : "rgba(20,33,61,.2)" }}><View style={{ height: "100%", borderRadius: 9, width: `${Math.min(card.stamps / goal, 1) * 100}%`, backgroundColor: fg }} /></View>
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 1.9 * u, width: cols * size + (cols - 1) * 1.9 * u + 1 }}>
            {Array.from({ length: goal }, (_, i) => <StampSlot key={i} index={i} last={i === goal - 1} size={size} on={i < card.stamps} fg={fg} bg={bg} land={landing && !reduced && i === Math.min(card.stamps, goal) - 1} />)}
          </View>
        )}
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
          <Text allowFontScaling={false} numberOfLines={1} style={{ flexShrink: 1, color: fg, fontSize: 3.6 * u, fontWeight: "700" }}>{card.first_name} {card.last_name ?? ""}</Text>
          <Text allowFontScaling={false} style={{ color: fg, fontSize: 3.6 * u, fontWeight: "700" }}>{program.mode === "cagnotte" ? t("{0} % crédités", program.percent) : ready ? t("Récompense prête") : `${card.stamps} / ${goal}`}</Text>
        </View>
      </View>
    </Animated.View>
  );
}

const st = StyleSheet.create({ center: { alignItems: "center", justifyContent: "center" } });
