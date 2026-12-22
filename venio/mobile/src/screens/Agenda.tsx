import { ChevronLeft, ChevronRight, LayoutGrid, Plus } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { api, errorMessage, type Booking, type Me } from "../api";
import { BookingItem } from "../components/BookingItem";
import { Card, Divider, Empty, ErrorText, LinkText, Loading } from "../components/ui";
import { C, addDays, isoDay } from "../theme";

// Jour consulté, retrouvé en revenant de la fiche d'un rendez-vous.
let last: { day: string; start: string; at: number } | null = null;

export function Agenda({ me, open }: { me: Me; open: (path: string) => void }) {
  const today = isoDay(new Date());
  const [day, setDay] = useState(() => (last && Date.now() - last.at < 600000 ? last.day : today));
  const [start, setStart] = useState(() => (last && Date.now() - last.at < 600000 ? last.start : today));
  useEffect(() => { last = { day, start, at: Date.now() }; }, [day, start]);
  const [rows, setRows] = useState<Booking[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setRows(null); setError("");
    api<Booking[]>(`/bookings?from=${day}&to=${day}`).then(setRows).catch((e) => setError(errorMessage(e)));
  }, [day]);

  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const long = new Date(`${day}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

  const employee = me.role === "employee";
  const action = (title: string, Icon: typeof Plus, path: string, main: boolean) => (
    <Pressable onPress={() => open(path)} style={({ pressed }) => ({ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 46, borderRadius: 12,
      borderWidth: 1, borderColor: main ? C.ink : C.line, backgroundColor: main ? C.ink : pressed ? C.sunken : C.surface, opacity: pressed && main ? 0.85 : 1 })}>
      <Icon size={18} color={main ? "#fff" : C.ink} /><Text style={{ fontWeight: "600", color: main ? "#fff" : C.ink }}>{title}</Text>
    </Pressable>
  );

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
      <View style={{ flexDirection: "row", gap: 8 }}>
        {!employee && action("Rendez-vous", Plus, `/app/agenda?nouveau=1&jour=${day}`, true)}
        {action("Vue agenda", LayoutGrid, `/app/agenda?jour=${day}`, false)}
      </View>
      {!!error && <ErrorText>{error}</ErrorText>}
      {!rows ? <Loading /> : rows.length === 0 ? <Empty>Aucun rendez-vous ce jour-là.</Empty> : (
        <Card>{rows.map((b, i) => <View key={b.id}>{i > 0 && <Divider />}<BookingItem b={b} tz={me.tenant.timezone} onPress={b.case_file_id ? () => open(`/app/agenda?rdv=${b.id}`) : undefined} /></View>)}</Card>
      )}
    </ScrollView>
  );
}
