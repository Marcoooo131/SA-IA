// Introduction animée : « Veanio » en petit, le logo qui se dessine, puis le nom à côté du logo.
import { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { C } from "../theme";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const PATH_LENGTH = 22;
const SHIFT = 86; // demi-largeur du nom + écart : le logo part du centre puis glisse à gauche

export function Splash({ onDone }: { onDone: () => void }) {
  const name = useRef(new Animated.Value(0)).current;
  const mark = useRef(new Animated.Value(0)).current;
  const draw = useRef(new Animated.Value(PATH_LENGTH)).current;
  const slide = useRef(new Animated.Value(SHIFT)).current;
  const word = useRef(new Animated.Value(0)).current;
  const out = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const ease = Easing.out(Easing.cubic);
    const anim = Animated.sequence([
      Animated.timing(name, { toValue: 1, duration: 300, useNativeDriver: true }),
      Animated.delay(300),
      Animated.timing(name, { toValue: 0, duration: 250, useNativeDriver: true }),
      Animated.parallel([
        Animated.timing(mark, { toValue: 1, duration: 300, easing: ease, useNativeDriver: true }),
        Animated.timing(draw, { toValue: 0, duration: 800, easing: ease, useNativeDriver: false }),
      ]),
      Animated.parallel([
        Animated.timing(slide, { toValue: 0, duration: 550, easing: ease, useNativeDriver: true }),
        Animated.timing(word, { toValue: 1, duration: 600, easing: ease, useNativeDriver: true }),
      ]),
      Animated.delay(450),
      Animated.timing(out, { toValue: 0, duration: 350, useNativeDriver: true }),
    ]);
    anim.start(({ finished }) => finished && onDone());
    return () => anim.stop();
  }, [draw, mark, name, onDone, out, slide, word]);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.wrap, { opacity: out }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onDone} accessibilityLabel="Passer l'introduction" />
      <Animated.Text style={[styles.small, { opacity: name }]}>Veanio</Animated.Text>
      <View style={styles.lockup} pointerEvents="none">
        <Animated.View style={{ opacity: mark, transform: [{ translateX: slide }] }}>
          <Svg width={64} height={64} viewBox="0 0 32 32" fill="none">
            <AnimatedPath d="M6.5 23.5C13.5 23.5 12 10 19.6 10" stroke={C.ink} strokeWidth={2.4} strokeLinecap="round"
              strokeDasharray={`${PATH_LENGTH} ${PATH_LENGTH}`} strokeDashoffset={draw} />
            <Circle cx={24.1} cy={10} r={4.5} stroke={C.ink} strokeWidth={2.4} />
            <Circle cx={6.5} cy={23.5} r={3} fill={C.signal} />
          </Svg>
        </Animated.View>
        <Animated.Text style={[styles.word, { opacity: word, transform: [{ translateX: word.interpolate({ inputRange: [0, 1], outputRange: [-18, 0] }) }] }]}>
          Veanio
        </Animated.Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center", zIndex: 10 },
  small: { position: "absolute", fontSize: 14, fontWeight: "600", color: C.ink, letterSpacing: 0.5 },
  lockup: { flexDirection: "row", alignItems: "center", gap: 12 },
  word: { fontSize: 46, fontWeight: "700", color: C.ink, letterSpacing: -1 },
});
