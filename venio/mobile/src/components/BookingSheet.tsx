// Fiche rapide d'un rendez-vous : appeler, écrire, noter terminé ou absent. Le reste s'ouvre dans la fiche complète.
import { Check, FileText, MessageSquare, Phone, RotateCcw, UserX, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { Linking, Text, View } from "react-native";
import { api, errorMessage, type Booking, type Me } from "../api";
import { C, fmtTime } from "../theme";
import { nameOf, STATUS } from "./BookingItem";
import { Button, ErrorText, Sheet, Touch, useToast } from "./ui";
import { region, t } from "../langue";

export function BookingSheet({ b, me, onClose, onChanged, open }: { b: Booking; me: Me; onClose: () => void; onChanged: () => void; open: (path: string, title?: string) => void }) {
  const toast = useToast(), tz = me.tenant.timezone;
  const [busy, setBusy] = useState("");
  const [ok, setOk] = useState("");   // le bouton le dit en vert, puis la fiche se referme
  const [error, setError] = useState("");
  const run = async (key: string, path: string, method: string, body: unknown, done: string) => {
    setBusy(key); setError("");
    try { await api(path, { method, body }); setOk(key); onChanged(); setTimeout(() => { onClose(); toast(done); }, 750); } catch (e) { setError(errorMessage(e)); setBusy(""); }
  };
  const status = (st: string, done: string) => run(st, `/bookings/${b.id}`, "PATCH", { status: st }, done);
  const tel = b.phone?.replace(/\s/g, "");
  const day = new Date(b.starts_at).toLocaleDateString(region(), { weekday: "long", day: "numeric", month: "long", timeZone: tz });
  const tile = (label: string, Icon: LucideIcon, onPress?: () => void) => (
    <View style={{ flex: 1 }}><Touch onPress={onPress} disabled={!onPress} haptic="press" style={{ height: 78, borderRadius: 16, backgroundColor: C.sunken, alignItems: "center", justifyContent: "center", gap: 8, opacity: onPress ? 1 : 0.4 }}><Icon size={22} color={C.ink} strokeWidth={1.9} /><Text style={{ fontSize: 13, fontWeight: "600", color: C.ink }}>{label}</Text></Touch></View>);
  return (
    <Sheet title={nameOf(b)} subtitle={`${day.charAt(0).toUpperCase()}${day.slice(1)}, ${fmtTime(b.starts_at, tz)}${b.ends_at ? (" " + t("à {0}", fmtTime(b.ends_at, tz))) : ""}`} onClose={onClose}
      footer={b.source ? undefined : b.status === "confirmed" ? (
        <View style={{ flexDirection: "row", gap: 8 }}><View style={{ flex: 1 }}><Button title={t("Terminé")} Icon={Check} busy={busy === "completed"} done={ok === "completed" && t("Terminé")} disabled={!!busy} onPress={() => status("completed", t("Rendez-vous terminé"))} /></View><View style={{ flex: 1 }}><Button title={t("Absent")} variant="secondary" Icon={UserX} busy={busy === "no_show"} done={ok === "no_show" && t("Noté")} disabled={!!busy} onPress={() => status("no_show", t("Client noté absent"))} /></View></View>
      ) : ["completed", "no_show"].includes(b.status) && me.role !== "employee" ? <Button title={t("Annuler « {0} »", t(STATUS[b.status]).toLowerCase())} variant="secondary" Icon={RotateCcw} busy={!!busy} done={ok === "reopen" && t("Rouvert")} onPress={() => run("reopen", `/agenda/bookings/${b.id}/reopen`, "POST", undefined, t("Rendez-vous rouvert"))} /> : undefined}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {tile(t("Appeler"), Phone, tel ? () => Linking.openURL(`tel:${tel}`) : undefined)}
        {tile(t("Message"), MessageSquare, tel ? () => Linking.openURL(`sms:${tel}`) : undefined)}
        {tile(t("Fiche"), FileText, b.case_file_id ? () => { onClose(); open(`/app/agenda?rdv=${b.id}`, nameOf(b)); } : undefined)}
      </View>
      <View style={{ gap: 5 }}><Text style={{ fontSize: 16, fontWeight: "600", color: C.ink }}>{b.service_name}</Text>
        <Text style={{ color: C.muted }}>{[b.resource_name && t("Avec {0}", b.resource_name), STATUS[b.status] && t(STATUS[b.status])].filter(Boolean).join(", ") || t("Confirmé")}</Text></View>
      {!!error && <ErrorText>{error}</ErrorText>}
    </Sheet>
  );
}
