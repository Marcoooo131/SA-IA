// Cadre de lecture : coins, ligne lumineuse discrète, confirmation. Le reste de l'image est assombri pour guider le geste.
import { CircleCheck } from "lucide-react-native";
import { useEffect, useRef } from "react";
import { ActivityIndicator, Animated, Easing, StyleSheet, View } from "react-native";
import { C } from "../theme";
import { useReducedMotion } from "./LoyaltyCard";

export function ScanFrame({ state, size }: { state: "scan" | "check" | "ok"; size: number }) {
  const reduced = useReducedMotion();
  const y = useRef(new Animated.Value(0)).current, pop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (state !== "scan" || reduced) { y.setValue(0.5); return; }
    y.setValue(0);
    const loop = Animated.loop(Animated.sequence([1, 0].map((toValue) => Animated.timing(y, { toValue, duration: 2000, easing: Easing.inOut(Easing.quad), useNativeDriver: true }))));
    loop.start();
    return () => loop.stop();
  }, [state, reduced, y]);
  useEffect(() => { if (state === "ok") Animated.spring(pop, { toValue: 1, friction: 5, useNativeDriver: true }).start(); else pop.setValue(0); }, [state, pop]);
  const color = state === "ok" ? "#4ade80" : "#fff", b = 4, r = 22;
  const corner = [
    { left: 0, top: 0, borderLeftWidth: b, borderTopWidth: b, borderTopLeftRadius: r }, { right: 0, top: 0, borderRightWidth: b, borderTopWidth: b, borderTopRightRadius: r },
    { left: 0, bottom: 0, borderLeftWidth: b, borderBottomWidth: b, borderBottomLeftRadius: r }, { right: 0, bottom: 0, borderRightWidth: b, borderBottomWidth: b, borderBottomRightRadius: r }];
  const shade = { backgroundColor: "rgba(11,18,32,.55)" };
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[{ flex: 1 }, shade]} />
      <View style={{ flexDirection: "row", height: size }}>
        <View style={[{ flex: 1 }, shade]} />
        <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
          {corner.map((c, i) => <View key={i} style={[{ position: "absolute", width: 38, height: 38, borderColor: color }, c]} />)}
          {state === "scan" && <Animated.View style={{ position: "absolute", top: 8, left: 16, right: 16, height: 2.5, borderRadius: 2, backgroundColor: C.signal, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, size - 18] }) }] }} />}
          {state === "check" && <ActivityIndicator size="large" color="#fff" />}
          {state === "ok" && <Animated.View style={{ transform: [{ scale: pop }] }}><CircleCheck size={72} color="#4ade80" strokeWidth={1.8} /></Animated.View>}
        </View>
        <View style={[{ flex: 1 }, shade]} />
      </View>
      <View style={[{ flex: 1 }, shade]} />
    </View>
  );
}
