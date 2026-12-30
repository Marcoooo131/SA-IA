// Agenda du téléphone : la semaine en haut, la journée dessous. On glisse la journée du doigt pour changer de jour.
import { LayoutGrid, Plus } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { FadeInLeft, FadeInRight, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { api, errorMessage, type Booking, type Me } from "../api";
import { BookingItem } from "../components/BookingItem";
import { BookingSheet } from "../components/BookingSheet";
import { Button, Card, Divider, Empty, ErrorText, LinkText, Loading } from "../components/ui";
import { Relay } from "../components/gestes";
import { useStretch } from "../motion";
import { abrege, addDays, buzz, C, isoDay, SETTLE } from "../theme";
import { region, t } from "../langue";

const monday = (iso: string) => addDays(iso, -((new Date(`${iso}T12:00:00`).getDay() + 6) % 7));

export function Agenda({ me, open, focus }: { me: Me; open: (path: string, title?: string) => void; focus: number }) {
  const today = isoDay(new Date());
  const [day, setDay] = useState(today);
  const [way, setWay] = useState(1);
  const [cache, setCache] = useState<Record<string, Booking[]>>({});
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [pick, setPick] = useState<Booking | null>(null);
  const current = useRef(day); current.current = day;
  const start = monday(day), days = Array.from({ length: 7 }, (_, i) => addDays(start, i));

  // Toute la semaine d'un coup : changer de jour est immédiat.
  const load = useCallback(async (from: string) => {
    try {
      const rows = await api<Booking[]>(`/bookings?from=${from}&to=${addDays(from, 6)}`), by: Record<string, Booking[]> = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [addDays(from, i), [] as Booking[]]));
      for (const b of rows) { const d = new Date(b.starts_at).toLocaleDateString("en-CA", { timeZone: me.tenant.timezone }); (by[d] ??= []).push(b); }
      setCache((c) => ({ ...c, ...by })); setError("");
    } catch (e) { setError(errorMessage(e)); }
  }, [me.tenant.timezone]);
  useEffect(() => { load(start); }, [load, start, focus]);

  const go = useCallback((iso: string) => { if (iso === current.current) return; buzz.tap(); setWay(iso > current.current ? 1 : -1); setDay(iso); }, []);
  const step = useCallback((n: number) => go(addDays(current.current, n)), [go]);
  const x = useSharedValue(0), lean = useSharedValue(0);   // la journée penche selon la vitesse du doigt
  const pan = usePanGesture({
    activeOffsetX: [-18, 18], failOffsetY: [-14, 14],
    onUpdate: (e) => { x.value = e.translationX * 0.45; lean.value += (Math.max(-3, Math.min(3, e.velocityX / 420)) - lean.value) * 0.25; },
    onDeactivate: (e) => { const n = Math.abs(e.translationX) > 70 || Math.abs(e.velocityX) > 600 ? (e.translationX < 0 ? 1 : -1) : 0; x.value = withSpring(0, SETTLE); lean.value = withSpring(0, SETTLE); if (n) scheduleOnRN(step, n); },
  });
  const drag = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { rotateZ: `${lean.value}deg` }] }));
  // Pastille du jour choisi.
  const [W, setW] = useState(0), i = days.indexOf(day), pill = useStretch(W ? (i * W) / 7 + 3 : undefined, W / 7 - 6);

  const rows = cache[day], employee = me.role === "employee";
  const long = new Date(`${day}T12:00:00`).toLocaleDateString(region(), { weekday: "long", day: "numeric", month: "long" });
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 13, paddingBottom: 8 }}><View style={{ flexDirection: "row" }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {W > 0 && <Animated.View style={[{ position: "absolute", top: 0, bottom: 0, left: 0, borderRadius: 16, backgroundColor: C.ink }, pill]} />}
        {days.map((iso) => { const on = iso === day, d = new Date(`${iso}T12:00:00`), n = (cache[iso] ?? []).filter((b) => b.status !== "cancelled").length; return (
          <Pressable key={iso} onPress={() => go(iso)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={t("{0}, {1} rendez-vous", d.toLocaleDateString(region(), { weekday: "long", day: "numeric" }), n)} style={{ flex: 1, alignItems: "center", paddingTop: 8, paddingBottom: 8 }}>
            <Text style={{ fontSize: 12, color: on ? "rgba(255,255,255,0.8)" : C.muted }}>{abrege(d.toLocaleDateString(region(), { weekday: "short" })).replace(".", "")}</Text>
            <Text style={{ fontSize: 19, fontWeight: "700", color: on ? "#fff" : iso === today ? C.signalStrong : C.ink }}>{d.getDate()}</Text>
            <View style={{ flexDirection: "row", gap: 2, height: 5, marginTop: 3 }}>{Array.from({ length: Math.min(4, n) }, (_, k) => <View key={k} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: C.signal }} />)}</View></Pressable>); })}
      </View></View>
      <GestureDetector gesture={pan}><Animated.View style={[{ flex: 1 }, drag]}>
        <ScrollView contentContainerStyle={{ padding: 21, gap: 13, paddingBottom: 89, flexGrow: 1 }} refreshControl={<RefreshControl refreshing={refreshing} colors={[C.signal]} tintColor={C.signal} onRefresh={async () => { setRefreshing(true); await load(start); setRefreshing(false); }} />}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 28 }}><Text style={{ fontSize: 20, fontWeight: "700", color: C.ink }}>{long.charAt(0).toUpperCase() + long.slice(1)}</Text>{day !== today && <LinkText title={t("Aujourd'hui")} onPress={() => go(today)} />}</View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {!employee && <View style={{ flex: 1 }}><Button title={t("Rendez-vous")} Icon={Plus} onPress={() => open(`/app/agenda?nouveau=1&jour=${day}`, t("Nouveau rendez-vous"))} /></View>}
            <View style={{ flex: 1 }}><Button title={t("Vue agenda")} Icon={LayoutGrid} variant="secondary" onPress={() => open(`/app/agenda?jour=${day}`, t("Agenda"))} /></View></View>
          {!!error && <ErrorText>{error}</ErrorText>}
          <Animated.View key={day} entering={(way > 0 ? FadeInRight : FadeInLeft).springify().stiffness(SETTLE.stiffness).damping(SETTLE.damping)}>
            {(!!rows || !error) && <Relay ready={!!rows} skeleton={<Loading rows={3} />}>{!rows?.length ? <Empty>{t("Aucun rendez-vous ce jour-là.")}</Empty> : <Card>{rows.map((b, k) => <View key={b.id}>{k > 0 && <Divider />}<BookingItem b={b} tz={me.tenant.timezone} onPress={() => setPick(b)} /></View>)}</Card>}</Relay>}
          </Animated.View>
        </ScrollView>
      </Animated.View></GestureDetector>
      {pick && <BookingSheet b={pick} me={me} open={open} onClose={() => setPick(null)} onChanged={() => load(start)} />}
    </View>
  );
}
