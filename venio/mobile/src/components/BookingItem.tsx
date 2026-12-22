import { Pressable, Text, View } from "react-native";
import { type Booking } from "../api";
import { C, fmtDate, fmtTime } from "../theme";
import { ContactButtons, s } from "./ui";

const STATUS: Record<string, string> = { cancelled: "Annulé", completed: "Terminé", no_show: "Absent", pending: "En attente" };

/** Un rendez-vous ; toucher la ligne ouvre sa fiche (client, notes, terminé, déplacer). */
export function BookingItem({ b, tz, withDate, onPress }: { b: Booking; tz: string; withDate?: boolean; onPress?: () => void }) {
  const name = [b.first_name, b.last_name].filter(Boolean).join(" ") || "Client";
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.sunken }]}>
      <View style={{ width: 58 }}>
        {withDate && <Text style={{ fontSize: 11, color: C.muted, fontWeight: "600" }}>{fmtDate(b.starts_at, tz)}</Text>}
        <Text style={{ fontSize: 16, fontWeight: "700", color: C.ink }}>{fmtTime(b.starts_at, tz)}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[s.title, b.status === "cancelled" && { textDecorationLine: "line-through", color: C.subtle }]} numberOfLines={1}>{name}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
          {!!b.resource_color && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: b.resource_color }} />}
          <Text style={[s.sub, { marginTop: 0, flex: 1 }]} numberOfLines={1}>
            {b.service_name}{b.resource_name ? ` · ${b.resource_name}` : ""}{STATUS[b.status] ? ` · ${STATUS[b.status]}` : ""}
          </Text>
        </View>
      </View>
      <ContactButtons phone={b.phone} />
    </Pressable>
  );
}
