import { Text, View } from "react-native";
import { type Booking } from "../api";
import { C, fmtDate, fmtTime } from "../theme";
import { ContactButtons, Touch, s } from "./ui";
import { t } from "../langue";

export const STATUS: Record<string, string> = { cancelled: "Annulé", completed: "Terminé", no_show: "Absent", pending: "En attente" };
export const nameOf = (b: Booking) => [b.first_name, b.last_name].filter(Boolean).join(" ") || t("Client");

/** Un rendez-vous ; toucher la ligne ouvre sa fiche rapide. */
export function BookingItem({ b, tz, withDate, onPress }: { b: Booking; tz: string; withDate?: boolean; onPress?: () => void }) {
  return (
    <View style={[s.row, { minHeight: 68 }]}>
      <View style={{ flex: 1 }}><Touch onPress={onPress} disabled={!onPress} haptic="tap" depth={0.98} style={{ flexDirection: "row", alignItems: "center", gap: 13 }}>
        <View style={{ width: 60 }}>
          {withDate && <Text style={{ fontSize: 12, color: C.muted, fontWeight: "600" }}>{fmtDate(b.starts_at, tz)}</Text>}
          <Text style={{ fontSize: 17, fontWeight: "700", color: C.ink, fontVariant: ["tabular-nums"] }}>{fmtTime(b.starts_at, tz)}</Text>
        </View>
        <View style={{ width: 3, height: 34, borderRadius: 2, backgroundColor: b.status === "confirmed" ? b.resource_color ?? C.signal : C.line }} />
        <View style={{ flex: 1 }}>
          <Text style={[s.title, b.status === "cancelled" && { textDecorationLine: "line-through", color: C.subtle }]} numberOfLines={1}>{nameOf(b)}</Text>
          <Text style={s.sub} numberOfLines={1}>{b.service_name}{b.resource_name ? `, ${b.resource_name}` : ""}{STATUS[b.status] ? `, ${t(STATUS[b.status]).toLowerCase()}` : ""}</Text>
        </View>
      </Touch></View>
      <ContactButtons phone={b.phone} />
    </View>
  );
}
