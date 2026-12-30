// Introduction : l'écran de lancement montre le logo, le fil se rembobine dans le point orange, repart en traçant la
// courbe (la caméra le suit), l'anneau s'ouvre, le nom se pose, puis on entre dans l'application par l'anneau.
// Une seule horloge (t, en millisecondes) pilote tout. Rien que des vues et des transformations : la carte graphique
// dessine chaque image, sans passer par une image SVG plein écran.
import { LinearGradient } from "expo-linear-gradient";
import * as SplashScreen from "expo-splash-screen";
import { useCallback, useEffect, useRef } from "react";
import { Image, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { cancelAnimation, Easing, interpolate, interpolateColor, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { reveal } from "../intro";
import { buzz, C, NAME as NAME_FONT } from "../theme";
import { t as dire } from "../langue";

const K = 4.125;                         // points d'écran par unité du logo : 32 unités = 132, comme l'écran de lancement natif
const DOT = [6.5, 23.5], RING = [24.1, 10], THICK = 2.4, RAD = 4.5;
const LOCK = 0.56, WORD = 50;            // logo et nom côte à côte
// Repères de l'horloge
const BACK = 140, GO = 600, HIT = 1560, NAME = 1860, GATE = 2650, END = 3300;

// Courbe du logo découpée en points régulièrement espacés.
const N = 60;
const POINTS = (() => {
  const at = (t: number) => { const u = 1 - t, m = (a: number, b: number, c: number, d: number) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; return [m(6.5, 13.5, 12, 19.6), m(23.5, 23.5, 10, 10)]; };
  const fine = Array.from({ length: 401 }, (_, i) => at(i / 400)), len = [0];
  for (let i = 1; i < fine.length; i++) len.push(len[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  return Array.from({ length: N + 1 }, (_, i) => { const want = (len[400] * i) / N; let k = len.findIndex((l) => l >= want - 1e-9); if (k < 0) k = 400; return fine[k]; });
})();
const XS = POINTS.map((p) => p[0]), YS = POINTS.map((p) => p[1]);
// Lettres du nom, avec le resserrement prévu par la police entre deux lettres.
const LETTERS: [string, number][] = [["V", 0], ["e", -0.0575], ["a", 0], ["n", 0], ["i", 0], ["o", 0]];
const NAME_W = WORD * 3.31;

const clamp = (v: number) => { "worklet"; return Math.min(1, Math.max(0, v)); };
const part = (t: number, a: number, b: number) => { "worklet"; return clamp((t - a) / (b - a)); };
const soft = (x: number) => { "worklet"; return x * x * x * (x * (6 * x - 15) + 10); };
const smooth = (x: number) => { "worklet"; return x * x * (3 - 2 * x); };
const out3 = (x: number) => { "worklet"; return 1 - (1 - x) ** 3; };
const over = (x: number) => { "worklet"; return 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2; };   // dépasse un peu puis se pose
const mix = (a: number, b: number, x: number) => { "worklet"; return a + (b - a) * x; };
/** Longueur de fil visible, en segments : complet, rembobiné, puis tracé. */
const traced = (t: number) => { "worklet"; return t < GO ? N * (1 - soft(part(t, BACK, GO - 60))) : N * smooth(part(t, GO, HIT)); };
const along = (list: number[], n: number) => { "worklet"; const i = Math.min(N - 1, Math.floor(n)); return mix(list[i], list[i + 1], Math.min(1, n - i)); };

// Placés par transformation et non par left/top : la mise en page arrondit au pixel, ce qui se verrait une fois agrandi.
function Segment({ i, t }: { i: number; t: SharedValue<number> }) {
  const [x0, y0] = POINTS[i], [x1, y1] = POINTS[i + 1], w = (Math.hypot(x1 - x0, y1 - y0) + THICK) * K, h = THICK * K;
  const a = useAnimatedStyle(() => {
    const n = traced(t.value), fresh = t.value > GO && t.value < HIT + 500 ? clamp((n - i) / 22 + part(t.value, HIT - 80, HIT + 420)) : 1;   // braise orange derrière le point
    return { opacity: n > i + 0.02 && !(i > N - 5 && t.value > HIT + 240) ? 1 : 0,   // le bout passe sous l'anneau
      backgroundColor: interpolateColor(fresh, [0, 0.35, 1], [C.signal, "#f9b878", "#ffffff"]) };
  });
  return <Animated.View style={[{ position: "absolute", left: 0, top: 0, width: w, height: h, borderRadius: h / 2,
    transform: [{ translateX: ((x0 + x1) / 2) * K - w / 2 }, { translateY: ((y0 + y1) / 2) * K - h / 2 }, { rotate: `${Math.atan2(y1 - y0, x1 - x0)}rad` }] }, a]} />;
}

function Letter({ c, kern, i, t }: { c: string; kern: number; i: number; t: SharedValue<number> }) {
  const a = useAnimatedStyle(() => { const p = part(t.value, NAME + i * 45, NAME + i * 45 + 480); return { opacity: part(p, 0, 0.3), transform: [{ translateY: (1 - over(p)) * WORD * 0.95 }, { rotate: `${(1 - out3(p)) * 9}deg` }] }; });
  return <Animated.Text allowFontScaling={false} style={[{ fontFamily: NAME_FONT, fontSize: WORD, lineHeight: WORD * 1.36, color: "#fff", marginLeft: kern * WORD }, a]}>{c}</Animated.Text>;
}

const disc = (cx: number, cy: number, r: number) => ({ position: "absolute" as const, left: (cx - r) * K, top: (cy - r) * K, width: r * 2 * K, height: r * 2 * K, borderRadius: 9999 });

export function Splash({ enter, onDone }: { enter: SharedValue<number>; onDone: () => void }) {
  const { width: W, height: H } = useWindowDimensions(), still = useReducedMotion();
  const t = useSharedValue(still ? GATE : 0), veil = useSharedValue(1), begun = useRef(false), timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = useCallback((ms: number, f: () => void) => { timers.current.push(setTimeout(f, ms)); }, []);

  const through = useCallback((from: number) => {   // passage par l'anneau
    t.value = from; t.value = withTiming(END, { duration: END - from, easing: Easing.linear });
    enter.value = 0; enter.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) });
    later(260, reveal); later(END - from + 40, onDone);
  }, [enter, later, onDone, t]);

  const begin = useCallback(() => {
    if (begun.current) return;
    begun.current = true;
    SplashScreen.hide();   // même logo, même place, même bleu : le relais ne se voit pas
    if (still) { later(700, () => { reveal(); veil.value = withTiming(0, { duration: 250 }); }); later(980, onDone); return; }
    t.value = withTiming(GATE, { duration: GATE, easing: Easing.linear });
    later(GO, buzz.tap); later(HIT, buzz.press); later(GATE, () => { buzz.press(); through(GATE); });
  }, [later, onDone, still, t, through, veil]);
  useEffect(() => { const list = timers.current; return () => { list.forEach(clearTimeout); cancelAnimation(t); }; }, [t]);
  const skip = () => { if (!begun.current || still || t.value >= GATE) return; timers.current.forEach(clearTimeout); timers.current = []; cancelAnimation(t); through(GATE); };

  const total = 32 * K * LOCK + 4 + NAME_W, lockX = W / 2 - total / 2 + 16 * K * LOCK, far = Math.hypot(W, H) / 2 / ((RAD - THICK / 2) * K) * 1.12;
  // Caméra : quel point du logo se trouve où sur l'écran, et à quelle échelle.
  const cam = useDerivedValue(() => {
    const v = t.value, dive = soft(part(v, BACK, GO)), pull = soft(part(v, HIT - 130, NAME + 180)), gate = part(v, GATE, END), n = v < GO ? 0 : traced(v);
    let s = mix(mix(1, 6.2, dive), LOCK, pull), fx = mix(mix(16, along(XS, n), dive), 16, pull), fy = mix(mix(16, along(YS, n), dive), 16, pull);
    let x = mix(W / 2, lockX, pull), y = H / 2;
    if (v > GATE) {
      const g = smooth(gate);
      s = LOCK * (far / LOCK) ** (gate ** 1.5); fx = RING[0]; fy = RING[1];
      x = mix(lockX + (RING[0] - 16) * K * LOCK, W / 2, g); y = mix(H / 2 + (RING[1] - 16) * K * LOCK, H / 2, g);
    }
    return { s, x: x - s * (fx - 16) * K, y: y - s * (fy - 16) * K };
  });
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: cam.value.x - 16 * K }, { translateY: cam.value.y - 16 * K }, { scale: cam.value.s }] }));
  const back = useAnimatedStyle(() => ({ opacity: 1 - part(t.value, GATE, GATE + 170) }));
  const light = useAnimatedStyle(() => ({ opacity: out3(part(t.value, BACK, GO + 500)) }));
  const warm = useAnimatedStyle(() => ({ opacity: 0.35 + 0.65 * part(t.value, GO, HIT), transform: [{ translateX: mix(-60, 30, part(t.value, 0, GATE)) }, { translateY: mix(60, -20, part(t.value, 0, GATE)) }, { scale: 1 + 0.25 * soft(part(t.value, HIT - 60, HIT + 300)) * (1 - soft(part(t.value, HIT + 300, GATE))) }] }));
  const cold = useAnimatedStyle(() => ({ transform: [{ translateX: mix(50, -30, part(t.value, 0, GATE)) }, { translateY: mix(-40, 20, part(t.value, 0, GATE)) }] }));
  const dot = useAnimatedStyle(() => { const p = part(t.value, GO - 160, GO), q = part(t.value, GO, GO + 420); return { transform: [{ scale: p < 1 ? 1 + 0.35 * Math.sin(p * Math.PI * 0.5) : 1 + 0.35 * (1 - over(q)) }] }; });
  const spark = useAnimatedStyle(() => { const n = traced(t.value); return { opacity: part(t.value, GO, GO + 80) * (1 - part(t.value, HIT - 20, HIT + 120)), transform: [{ translateX: along(XS, n) * K }, { translateY: along(YS, n) * K }] }; });
  // L'anneau s'ouvre depuis le bout du fil, pas depuis son centre.
  const ringAt = (v: number) => { "worklet"; const k = v < GO ? 1 - soft(part(v, BACK - 60, BACK + 190)) : Math.max(0.01, over(part(v, HIT - 60, HIT + 420))); return [{ translateX: (Math.min(1, k) - 1) * RAD * K }, { scale: k }]; };
  const ring = useAnimatedStyle(() => ({
    opacity: t.value > BACK + 190 && t.value < HIT - 60 ? 0 : 1, borderColor: interpolateColor(t.value < HIT + 400 ? 1 - part(t.value, HIT - 60, HIT + 400) * (t.value > HIT - 60 ? 1 : 0) : part(t.value, GATE, GATE + 260), [0, 1], t.value < BACK + 200 ? ["#ffffff", "#ffffff"] : ["#ffffff", C.signal]),
    transform: ringAt(t.value),
  }));
  const wave = (from: number, reach: number) => { "worklet"; const p = part(t.value, from, from + 720); return { opacity: p > 0 && p < 1 ? 0.7 * (1 - p) : 0, transform: [{ scale: 1 + out3(p) * reach }] }; };
  const w0 = useAnimatedStyle(() => wave(GO - 40, 2.6)), w1 = useAnimatedStyle(() => wave(HIT - 20, 3.4)), w2 = useAnimatedStyle(() => wave(HIT + 130, 5.4));
  const word = useAnimatedStyle(() => { const p = part(t.value, GATE, GATE + 240); return { opacity: 1 - p, transform: [{ translateX: p * p * 60 }, { scale: 1 + p * 0.12 }] }; });
  const all = useAnimatedStyle(() => ({ opacity: veil.value }));

  const hole = RAD - THICK * 0.25, B = 1900;   // cache bleu percé au milieu de l'anneau
  return (
    <Animated.View onLayout={begin} style={[StyleSheet.absoluteFill, { zIndex: 10, overflow: "hidden" }, all]}>
      <Animated.View pointerEvents="none" style={[styles.logo, move]}>
        <View style={{ position: "absolute", left: (RING[0] - hole) * K - B, top: (RING[1] - hole) * K - B, width: hole * 2 * K + B * 2, height: hole * 2 * K + B * 2, borderRadius: hole * K + B, borderWidth: B, borderColor: C.paper }} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: C.paper }, back]}>
        <Animated.View style={[StyleSheet.absoluteFill, light]}>
          <LinearGradient colors={["#1b1613", C.night, C.paper]} locations={[0, 0.5, 1]} start={{ x: 1, y: 0 }} end={{ x: 0.1, y: 1 }} style={StyleSheet.absoluteFill} />
          <Animated.View style={[{ position: "absolute", right: -W * 0.55, top: -W * 0.45, width: W * 1.5, height: W * 1.5 }, cold]}><Image source={require("../../assets/glow-blue.png")} style={styles.fill} /></Animated.View>
          <Animated.View style={[{ position: "absolute", left: -W * 0.75, bottom: -W * 0.7, width: W * 1.7, height: W * 1.7 }, warm]}><Image source={require("../../assets/glow-orange.png")} style={styles.fill} /></Animated.View>
        </Animated.View>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.logo, move]}>
        <Animated.View style={[disc(DOT[0], DOT[1], 3), { borderWidth: 0.45 * K, borderColor: C.signal }, w0]} />
        <Animated.View style={[disc(RING[0], RING[1], RAD), { borderWidth: 0.6 * K, borderColor: C.signal }, w1]} />
        <Animated.View style={[disc(RING[0], RING[1], RAD), { borderWidth: 0.35 * K, borderColor: "#fff" }, w2]} />
        {POINTS.slice(1).map((_, i) => <Segment key={i} i={i} t={t} />)}
        <Animated.View style={[disc(DOT[0], DOT[1], 3), { backgroundColor: C.signal }, dot]} />
        <Animated.View style={[disc(RING[0], RING[1], RAD + THICK / 2), { borderWidth: THICK * K }, ring]} />
        <Animated.View style={[{ position: "absolute", left: 0, top: 0 }, spark]}>
          <Image source={require("../../assets/glow-orange.png")} style={{ position: "absolute", left: -9 * K, top: -9 * K, width: 18 * K, height: 18 * K }} /><View style={[disc(0, 0, 1.75), { backgroundColor: "#fff1e0" }]} />
        </Animated.View>
      </Animated.View>
      <Animated.View pointerEvents="none" accessible accessibilityLabel="Veanio" style={[{ position: "absolute", left: lockX + 16 * K * LOCK + 4, top: H / 2 - WORD * 0.72, flexDirection: "row", overflow: "hidden" }, word]}>
        {LETTERS.map(([c, kern], i) => <Letter key={i} c={c} kern={kern} i={i} t={t} />)}
      </Animated.View>
      <Pressable style={StyleSheet.absoluteFill} onPress={skip} accessibilityLabel={dire("Passer l'introduction")} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  logo: { position: "absolute", left: 0, top: 0, width: 32 * K, height: 32 * K },
  fill: { width: "100%", height: "100%" },
});
