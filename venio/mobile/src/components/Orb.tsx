// La petite icône de Veanio, posée au-dessus de la barre d'onglets : la même sphère de fils que sur le site.
import { useEffect } from "react";
import { View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, ZoomIn } from "react-native-reanimated";
import Svg, { Circle, Defs, Ellipse, G, RadialGradient, Stop } from "react-native-svg";
import { C } from "../theme";
import { Touch } from "./ui";
import { t } from "../langue";

const RINGS = [[20, 0, "#9db8f2"], [20, 32, "#f7c48a"], [15, 68, "#9db8f2"], [9, 104, "#cfdcf8"], [17, 140, "#f7c48a"], [6, 160, "#9db8f2"]] as const;

/** Elle tourne une fois en arrivant et à chaque appui, puis se repose : une animation sans fin userait la batterie. */
export function VeanioButton({ onPress }: { onPress: () => void }) {
  const turn = useSharedValue(0), spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 360}deg` }] }));
  const whirl = () => { turn.value = 0; turn.value = withTiming(1, { duration: 2600, easing: Easing.out(Easing.cubic) }); };
  useEffect(whirl, [turn]);
  return (
    <Animated.View entering={ZoomIn.springify().stiffness(260).damping(18)} style={{ position: "absolute", right: 13, bottom: 13 }}>
      <Touch accessibilityLabel={t("Parler à Veanio")} haptic="press" depth={0.9} onPress={() => { whirl(); onPress(); }} style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: "#0d0d10", borderWidth: 1, borderColor: "rgba(255,255,255,0.28)", alignItems: "center", justifyContent: "center", boxShadow: "0 0 26px -2px rgba(242,140,40,0.55)" }}>
        <Animated.View style={spin}>
          <Svg width={50} height={50} viewBox="-25 -25 50 50">
            <Defs><RadialGradient id="lueur"><Stop offset="0" stopColor={C.signal} stopOpacity="0.9" /><Stop offset="1" stopColor={C.signal} stopOpacity="0" /></RadialGradient></Defs>
            <Circle r={11} fill="url(#lueur)" />
            <G fill="none" strokeWidth={0.9}>{RINGS.map(([ry, a, c]) => <Ellipse key={a} rx={21} ry={ry} stroke={c} strokeOpacity={0.75} transform={`rotate(${a})`} />)}</G>
          </Svg>
        </Animated.View>
        <View style={{ position: "absolute", width: 8, height: 8, borderRadius: 4, backgroundColor: C.signal }} />
      </Touch>
    </Animated.View>
  );
}
