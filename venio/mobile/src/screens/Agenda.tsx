import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { api, errorMessage, type Booking, type Me } from "../api";
import { BookingItem } from "../components/BookingItem";
import { Card, Divider, Empty, ErrorText, LinkText, Loading } from "../components/ui";
import { C, addDays, isoDay } from "../theme";

export function Agenda({ me }: { me: Me }) {
  const today = isoDay(new Date());
  const [day, setDay] = useState(today);
  const [start, setStart] = useState(today);
  const [rows, setRows] = useState<Booking[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setRows(null); setError("");
    api<Booking[]>(`/bookings?from=${day}&to=${day}`).then(setRows).catch((e) => setError(errorMessage(e)));
  }, [day]);

  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const long = new Date(`${day}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Pressable onPress={() => setStart(addDays(start, -7))} hitSlop={10} style={{ padding: 6 }}><ChevronLeft size={22} color={C.muted} /></Pressable>
        <View style={{ flex: 1, flexDirection: "row", gap: 4 }}>
          {days.map((iso) => {
            const d = new Date(`${iso}T12:00:00`);
            const on = iso === day;
            return (
              <Pressable key={iso} onPress={() => setDay(iso)} style={{ flex: 1, alignItems: "center", paddingVertical: 6, borderRadius: 10, backgroundColor: on ? C.ink : "transparent" }}>
                <Text style={{ fontSize: 11, color: on ? "#fff" : C.muted }}>{d.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "")}</Text>
                <Text style={{ fontSize: 17, fontWeight: "700", color: on ? "#fff" : iso === today ? C.signal : C.ink }}>{d.getDate()}</Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable onPress={() => setStart(addDays(start, 7))} hitSlop={10} style={{ padding: 6 }}><ChevronRight size={22} color={C.muted} /></Pressable>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
        <Text style={{ fontSize: 15, fontWeight: "700", color: C.ink }}>{long.charAt(0).toUpperCase() + long.slice(1)}</Text>
        {day !== today && <LinkText title="Aujourd'hui" onPress={() => { setDay(today); setStart(today); }} />}
      </View>
      {!!error && <ErrorText>{error}</ErrorText>}
      {!rows ? <Loading /> : rows.length === 0 ? <Empty>Aucun rendez-vous ce jour-là.</Empty> : (
        <Card>{rows.map((b, i) => <View key={b.id}>{i > 0 && <Divider />}<BookingItem b={b} tz={me.tenant.timezone} /></View>)}</Card>
      )}
    </ScrollView>
  );
}
