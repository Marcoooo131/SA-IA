// La journée sur un fil, comme sur le site : chaque anneau est un rendez-vous, le point orange avance avec l'heure.
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { cancelAnimation, Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSpring, withTiming, ZoomIn } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import type { Booking } from "../api";
import { useRevealed } from "../intro";
import { buzz, C, fmtTime, minutesOf, SNAP } from "../theme";
import { Touch } from "./ui";
import { t } from "../langue";

const Trace = Animated.createAnimatedComponent(Path);
const H = 128, TOP = 36, LOW = 90, PAD = 20;
const smooth = (t: number) => t * t * t * (t * (6 * t - 15) + 10);

export function DayThread({ bookings, tz, now, scrub, onScrub, onOpen }: { bookings: Booking[]; tz: string; now: number; scrub: number | null; onScrub: (m: number | null) => void; onOpen: (b: Booking) => void }) {
  const [W, setW] = useState(0);
  const at = bookings.map((b) => minutesOf(b.starts_at, tz)), cur = minutesOf(now, tz);
  const from = Math.floor(Math.min(480, ...at.map((m) => m - 15)) / 60) * 60, to = Math.ceil(Math.max(1140, ...at.map((m) => m + 45)) / 60) * 60;
  const x = (m: number) => PAD + ((m - from) / (to - from)) * (W - PAD * 2), y = (m: number) => LOW - smooth(Math.min(1, Math.max(0, (m - from) / (to - from)))) * (LOW - TOP);
  const curve = (a: number, b: number) => {
    const p = Array.from({ length: 33 }, (_, i) => a + ((b - a) * i) / 32).map((m) => [x(m), y(m)] as const);
    return { d: p.map(([X, Y], i) => `${i ? "L" : "M"}${X.toFixed(1)},${Y.toFixed(1)}`).join(""), len: p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0) };
  };
  const here = Math.min(to, Math.max(from, scrub ?? cur)), all = curve(from, to), done = curve(from, here);
  const draw = useSharedValue(0), pulse = useSharedValue(0), on = useRevealed();
  useEffect(() => {
    if (!on) return;
    draw.value = withDelay(200, withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) }));
    pulse.value = withDelay(1300, withRepeat(withTiming(1, { duration: 2400, easing: Easing.out(Easing.quad) }), -1));
    return () => { cancelAnimation(pulse); };
  }, [draw, pulse, on]);
  const L1 = all.len, L2 = done.len;
  const p1 = useAnimatedProps(() => ({ strokeDashoffset: L1 * (1 - draw.value) })), p2 = useAnimatedProps(() => ({ strokeDashoffset: L2 * (1 - draw.value) }));
  const halo = useAnimatedStyle(() => ({ opacity: 0.5 * (1 - pulse.value), transform: [{ scale: 1 + pulse.value * 2.2 }] }));
  // Le doigt fait avancer la journée, de cinq minutes en cinq minutes ; en le levant, on revient à maintenant.
  const last = useRef(-1);
  const slide = useCallback((X: number) => { if (W <= PAD * 2) return; const m = Math.round((from + ((X - PAD) / (W - PAD * 2)) * (to - from)) / 5) * 5, v = Math.min(to, Math.max(from, m)); if (v !== last.current) { if (Math.floor(v / 60) !== Math.floor(last.current / 60)) buzz.tap(); last.current = v; onScrub(v); } }, [W, from, to, onScrub]);
  const stop = useCallback(() => { last.current = -1; onScrub(null); }, [onScrub]);
  const pan = usePanGesture({ activeOffsetX: [-8, 8], failOffsetY: [-14, 14], onUpdate: (e) => { scheduleOnRN(slide, e.x); }, onFinalize: () => { scheduleOnRN(stop); } });
  const held = scrub !== null, grow = useSharedValue(1), dot = useAnimatedStyle(() => ({ transform: [{ scale: grow.value }] }));
  useEffect(() => { grow.value = withSpring(held ? 1.5 : 1, SNAP); }, [held, grow]);
  const nextI = at.findIndex((m, i) => m >= cur && bookings[i].status === "confirmed");
  const shown = new Set<number>();
  for (const i of [...(nextI >= 0 ? [nextI] : []), ...bookings.map((_, k) => k).filter((k) => k !== nextI)]) if ([...shown].every((k) => Math.abs(x(at[k]) - x(at[i])) > 78)) shown.add(i);
  return (
    <GestureDetector gesture={pan}><View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H }} accessibilityLabel={t("{0} rendez-vous aujourd'hui", bookings.length)}>
      {W > 0 && <>
        <Svg width={W} height={H} style={{ position: "absolute" }}>
          <Trace d={all.d} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth={2} strokeLinecap="round" strokeDasharray={`${L1} ${L1}`} animatedProps={p1} />
          {here > from && <Trace d={done.d} fill="none" stroke={C.signal} strokeWidth={3} strokeLinecap="round" strokeDasharray={`${L2} ${L2}`} animatedProps={p2} />}
        </Svg>
        {[from, Math.round((from + to) / 120) * 60, to].map((m, i) => <Text key={m} style={{ position: "absolute", bottom: 0, fontSize: 12, color: "rgba(255,255,255,0.5)", ...(i === 0 ? { left: PAD - 6 } : i === 2 ? { right: PAD - 6 } : { left: x(m) - 14 }) }}>{m / 60} h</Text>)}
        <View pointerEvents="none" style={{ position: "absolute", left: x(here) - 8, top: y(here) - 8, width: 16, height: 16, alignItems: "center", justifyContent: "center" }}>
          <Animated.View style={[{ position: "absolute", width: 14, height: 14, borderRadius: 7, backgroundColor: C.signal }, halo]} /><Animated.View style={[{ width: 16, height: 16, borderRadius: 8, backgroundColor: C.signal, borderWidth: 3, borderColor: "#141210" }, dot]} /></View>
        {on && bookings.map((b, i) => {
          const next = i === nextI, past = scrub !== null ? at[i] < scrub : b.status === "completed" || at[i] < cur, miss = b.status === "no_show", r = next ? 22 : 16;
          return (
            <Animated.View key={b.id} entering={ZoomIn.delay(420 + i * 70).springify().stiffness(300).damping(17)} style={{ position: "absolute", left: x(at[i]) - 22, top: y(at[i]) - 22 }}>
              <Touch haptic="tap" depth={0.85} accessibilityLabel={`${fmtTime(b.starts_at, tz)}, ${b.first_name ?? t("Client")}, ${b.service_name}`} onPress={() => onOpen(b)} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                <View style={{ width: r, height: r, borderRadius: r / 2, borderWidth: 3, borderColor: miss ? "#ff7a68" : "#fff", backgroundColor: past && !miss ? "#fff" : "#141210", opacity: past ? 0.88 : 1, ...(next ? { boxShadow: "0 0 0 5px rgba(255,255,255,0.14)" } : {}) }} />
              </Touch>
              {shown.has(i) && <View pointerEvents="none" style={{ position: "absolute", top: -12, left: Math.min(Math.max(-33, 6 - (x(at[i]) - 22)), W - 6 - 110 - (x(at[i]) - 22)), width: 110 }}><Text numberOfLines={1} style={{ textAlign: "center", fontSize: 12, fontWeight: next ? "700" : "400", color: next ? "#fff" : "rgba(255,255,255,0.68)" }}>{fmtTime(b.starts_at, tz)} {b.first_name}</Text></View>}
            </Animated.View>);
        })}
      </>}
    </View></GestureDetector>
  );
}
