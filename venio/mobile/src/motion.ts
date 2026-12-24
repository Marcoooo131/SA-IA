// Repère qui glisse d'un choix à l'autre : le bord qui avance part vite, l'autre le rattrape. Il s'étire, puis se resserre.
import { useEffect, useRef } from "react";
import { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";

export function useStretch(x: number | undefined, w: number | undefined) {
  const left = useSharedValue(0), right = useSharedValue(0), was = useRef<number | null>(null);
  useEffect(() => {
    if (x === undefined || !w) return;
    const from = was.current;
    was.current = x;
    if (from === null) { left.value = x; right.value = x + w; return; }
    const ease = Easing.out(Easing.cubic), lead = (v: number) => withTiming(v, { duration: 190, easing: ease }), trail = (v: number) => withDelay(70, withTiming(v, { duration: 330, easing: ease }));
    left.value = x > from ? trail(x) : lead(x);
    right.value = x > from ? lead(x + w) : trail(x + w);
  }, [x, w, left, right]);
  return useAnimatedStyle(() => ({ transform: [{ translateX: left.value }], width: Math.max(0, right.value - left.value) }));
}
