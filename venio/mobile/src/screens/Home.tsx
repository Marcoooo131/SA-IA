import { LinearGradient } from "expo-linear-gradient";
import { CalendarPlus, Phone, PhoneMissed, ScanLine, Share2, Tag } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { Image, Linking, RefreshControl, ScrollView, Share, Text, View } from "react-native";
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { api, errorMessage, type Activity, type Booking, type Me, type Services } from "../api";
import { ActivityRow } from "../components/Activity";
import { BookingItem, nameOf } from "../components/BookingItem";
import { BookingSheet } from "../components/BookingSheet";
import { DayThread } from "../components/DayThread";
import { Plate, Relay } from "../components/gestes";
import { Button, Card, Divider, ErrorText, LinkText, Loading, Rise, Section, Touch, s } from "../components/ui";
import { C, fmtDate, fmtTime, minutesOf, SHADOW, span, TITLE } from "../theme";

type Dashboard = { today: Booking[]; upcoming: Booking[]; new_cases: { id: string; created_at: string; first_name: string; last_name: string | null; service_name: string }[]; counts: Record<string, number> };

export function Home({ me, go, open, focus, activity, seen, onActivity }: { me: Me; go: (tab: string) => void; open: (path: string, title?: string) => void; focus: number; activity: Activity[] | null; seen: number; onActivity: () => void }) {
  const [d, setD] = useState<Dashboard | null>(null);
  const [st, setSt] = useState<Services | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [pick, setPick] = useState<Booking | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const pro = me.role !== "employee", complement = !!me.tenant.complement?.enabled, tz = me.tenant.timezone;
  const load = useCallback(async () => {
    await Promise.all([api<Dashboard>("/dashboard").then((x) => { setD(x); setError(""); }).catch((e) => setError(errorMessage(e))), pro ? api<Services>("/activity/status").then(setSt).catch(() => {}) : null]);
  }, [pro]);
  const latest = activity?.[0]?.id;
  useEffect(() => { load(); setNow(Date.now()); }, [load, focus, latest]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20_000); return () => clearInterval(t); }, []);

  const live = (d?.today ?? []).filter((b) => b.status !== "cancelled"), next = live.find((b) => b.status === "confirmed" && Date.parse(b.starts_at) > now);
  const left = live.filter((b) => Date.parse(b.starts_at) > now).length, hour = Math.floor(minutesOf(now, tz) / 60);
  const line = !d ? " " : live.length === 0 ? "Rien de prévu aujourd'hui." : next ? `${left === live.length ? `${live.length} rendez-vous aujourd'hui` : `Encore ${left} rendez-vous`}, le prochain dans ${span(Math.max(1, Math.round((Date.parse(next.starts_at) - now) / 60000)))}.` : `Journée terminée : ${live.length} rendez-vous.`;
  // Le doigt sur le fil : la phrase dit ce qui se passe à cette heure-là, et le ciel passe à la nuit le soir.
  const [scrub, setScrub] = useState<number | null>(null);
  const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const during = scrub === null ? undefined : live.find((b) => { const a = minutesOf(b.starts_at, tz), z = b.ends_at ? minutesOf(b.ends_at, tz) : a + 45; return scrub >= a && scrub < z; });
  const after = scrub === null ? undefined : live.find((b) => minutesOf(b.starts_at, tz) > scrub);
  const said = scrub === null ? line : during ? `${hm(scrub)}, ${nameOf(during)}, ${during.service_name}.` : after ? `${hm(scrub)}, libre jusqu'à ${fmtTime(after.starts_at, tz)}.` : `${hm(scrub)}, plus rien de prévu.`;
  const evening = scrub === null ? hour >= 18 || hour < 6 : scrub >= 1080, dusk = useSharedValue(0), sky = useAnimatedStyle(() => ({ opacity: dusk.value }));
  useEffect(() => { dusk.value = withTiming(evening ? 0.82 : 0, { duration: 600 }); }, [evening, dusk]);
  const share = () => Share.share({ message: `Réservez votre rendez-vous en ligne : ${me.public_url}` });
  const quick = [
    { label: "Scanner une carte", Icon: ScanLine, look: [C.signal, "#a6560d", C.ink], onPress: () => go("scan") }, { label: "Appels manqués", Icon: PhoneMissed, look: ["#24509a", "#12305f", "#fff"], onPress: () => open("/app/appels", "Appels manqués") }, { label: "Promotions", Icon: Tag, look: ["#efe6d8", "#b9a88d", C.ink], onPress: () => open("/app/promotions", "Promotions") }];

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 28, gap: 24 }} showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} colors={[C.signal]} tintColor={C.signal} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <Rise><View style={{ borderRadius: 26, overflow: "hidden", backgroundColor: C.night, boxShadow: SHADOW }}>
        <LinearGradient colors={[C.blueLight, C.blue, "#14213d"]} locations={[0, 0.55, 1]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
        <Animated.View style={[{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "#040814" }, sky]} />
        <Image source={require("../../assets/glow-orange.png")} style={{ position: "absolute", left: -170, bottom: -190, width: 420, height: 420, opacity: 0.8 }} />
        <View style={{ paddingHorizontal: 20, paddingTop: 22, paddingBottom: 12 }}>
          <Text style={{ fontFamily: TITLE, fontSize: 32, lineHeight: 40, color: "#fff" }} accessibilityRole="header">{hour < 5 || hour >= 18 ? "Bonsoir" : "Bonjour"} {me.user.full_name.split(" ")[0] || me.tenant.name}</Text>
          <Text style={{ marginTop: 6, fontSize: 16, lineHeight: 23, minHeight: 46, color: "rgba(255,255,255,0.82)", fontVariant: ["tabular-nums"] }}>{said}</Text>
        </View>
        {d ? <DayThread bookings={live} tz={tz} now={now} scrub={scrub} onScrub={setScrub} onOpen={setPick} /> : <View style={{ height: 128 }} />}
        <View style={{ marginTop: 14, gap: 14, padding: 16, backgroundColor: "rgba(255,255,255,0.05)", borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.1)" }}>
          {next && <Animated.View key={next.id} entering={FadeIn.duration(300)} style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <View style={{ flex: 1 }}><Touch onPress={() => setPick(next)} haptic="tap" depth={0.98} style={{ flexDirection: "row", alignItems: "center", gap: 14 }}><Text style={{ fontSize: 24, fontWeight: "700", color: "#fff", fontVariant: ["tabular-nums"] }}>{fmtTime(next.starts_at, tz)}</Text>
              <View style={{ flex: 1 }}><Text numberOfLines={1} style={{ color: "#fff", fontSize: 16, fontWeight: "600" }}>{nameOf(next)}</Text><Text numberOfLines={1} style={{ color: "rgba(255,255,255,0.66)", fontSize: 13 }}>{next.service_name}</Text></View></Touch></View>
            {next.phone && <Touch accessibilityLabel={`Appeler ${nameOf(next)}`} haptic="press" depth={0.88} onPress={() => Linking.openURL(`tel:${next.phone!.replace(/\s/g, "")}`)} style={[s.round, { backgroundColor: "rgba(255,255,255,0.14)" }]}><Phone size={19} color="#fff" /></Touch>}
          </Animated.View>}
          {pro && <View style={{ flexDirection: "row", gap: 10 }}><View style={{ flex: 1 }}><Button title="Rendez-vous" Icon={CalendarPlus} variant="signal" onPress={() => open("/app/agenda?nouveau=1", "Nouveau rendez-vous")} /></View><View style={{ flex: 1 }}><Button title="Mon lien" Icon={Share2} variant="night" onPress={share} /></View></View>}
        </View>
      </View></Rise>

      {!!error && <ErrorText>{error}</ErrorText>}
      {pro && <View style={{ flexDirection: "row", gap: 10 }}>{quick.map((a, i) => (
        <Rise key={a.label} i={i + 1} style={{ flex: 1 }}><Plate label={a.label} color={a.look[0]} edge={a.look[1]} onPress={a.onPress} style={{ justifyContent: "space-between", height: 92, padding: 13 }}><a.Icon size={23} color={a.look[2]} strokeWidth={2} /><Text numberOfLines={2} style={{ fontSize: 14, lineHeight: 17, fontWeight: "700", color: a.look[2] }}>{a.label}</Text></Plate></Rise>))}</View>}

      {st && <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, marginVertical: -6 }} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 6, gap: 8 }}>{st.services.map((x) => (
        <Touch key={x.key} haptic="tap" onPress={() => open(x.href, x.label)} style={{ flexDirection: "row", alignItems: "center", gap: 9, minHeight: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: C.surface, boxShadow: SHADOW }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: x.state === "on" ? C.good : x.state === "warn" ? C.danger : "#cfcbc1" }} /><Text style={{ fontWeight: "600", color: C.ink }}>{x.label}</Text><Text style={{ color: x.state === "warn" ? C.danger : C.muted }}>{x.text}</Text></Touch>))}</ScrollView>}

      {(!!d || !error) && <Relay ready={!!d} skeleton={<Loading />}>{d && <View style={{ gap: 24 }}>
        {!!activity?.length && <Rise i={3}><Section title="Activité" action={<LinkText title="Tout voir" onPress={onActivity} />}><Card style={{ paddingHorizontal: 16, paddingVertical: 5 }}>{activity.slice(0, 4).map((a) => <ActivityRow key={a.id} a={a} fresh={Date.parse(a.at) > seen} onPress={() => open(a.href, a.title)} />)}</Card></Section></Rise>}
        {!complement && pro && d.new_cases.length > 0 && (
          <Rise i={4}><Section title="Nouvelles demandes" action={<LinkText title="Toutes" onPress={() => go("demandes")} />}>
            <Card>{d.new_cases.slice(0, 4).map((c, i) => (
              <View key={c.id}>{i > 0 && <Divider />}<Touch haptic="tap" depth={0.98} onPress={() => open(`/app/dossiers/${c.id}`, `${c.first_name} ${c.last_name ?? ""}`.trim())} style={s.row}>
                <View style={{ flex: 1 }}><Text style={s.title} numberOfLines={1}>{c.first_name} {c.last_name}</Text><Text style={s.sub} numberOfLines={1}>{c.service_name}</Text></View><Text style={s.sub}>{fmtDate(c.created_at, tz)}</Text></Touch></View>))}</Card></Section></Rise>)}
        {d.upcoming.length > 0 && <Rise i={5}><Section title="Prochains jours"><Card>{d.upcoming.slice(0, 5).map((b, i) => <View key={b.id}>{i > 0 && <Divider />}<BookingItem b={b} tz={tz} withDate onPress={() => setPick(b)} /></View>)}</Card></Section></Rise>}
      </View>}</Relay>}
      {pick && <BookingSheet b={pick} me={me} open={open} onClose={() => setPick(null)} onChanged={load} />}
    </ScrollView>
  );
}
