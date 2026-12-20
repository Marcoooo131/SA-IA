import { Text, View } from "react-native";
import { type Booking } from "../api";
import { C, fmtDate, fmtTime } from "../theme";
import { ContactButtons, s } from "./ui";

const STATUS: Record<string, string> = { cancelled: "Annulé", completed: "Terminé", no_show: "Absent", pending: "En attente" };

export function BookingItem({ b, tz, withDate }: { b: Booking; tz: string; withDate?: boolean }) {
  const name = [b.first_name, b.last_name].filter(Boolean).join(" ") || "Client";
  return (
    <View style={s.row}>
      <View style={{ width: 58 }}>
        {withDate && <Text style={{ fontSize: 11, color: C.muted, fontWeight: "600" }}>{fmtDate(b.starts_at, tz)}</Text>}
        <Text style={{ fontSize: 16, fontWeight: "700", color: C.ink }}>{fmtTime(b.starts_at, tz)}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[s.title, b.status === "cancelled" && { textDecorationLine: "line-through", color: C.subtle }]} numberOfLines={1}>{name}</Text>
        <Text style={s.sub} numberOfLines={1}>{b.service_name}{STATUS[b.status] ? ` · ${STATUS[b.status]}` : ""}</Text>
      </View>
      <ContactButtons phone={b.phone} />
    </View>
  );
}
