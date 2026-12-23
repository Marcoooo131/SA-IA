import { FileText, MessageSquare, Phone, Search, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Linking, ScrollView, Text, TextInput, View } from "react-native";
import { api, errorMessage, type Client } from "../api";
import { Button, Card, Divider, Empty, ErrorText, Loading, Rise, Sheet, Touch, s } from "../components/ui";
import { C } from "../theme";

const full = (c: Client) => [c.first_name, c.last_name].filter(Boolean).join(" ") || "Client";
const initials = (c: Client) => `${(c.first_name || "?").charAt(0)}${(c.last_name || "").charAt(0)}`.toUpperCase();

export function Clients({ focus, open }: { focus: number; open: (path: string, title?: string) => void }) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Client[] | null>(null);
  const [error, setError] = useState("");
  const [pick, setPick] = useState<Client | null>(null);
  useEffect(() => {
    const t = setTimeout(() => { api<{ clients: Client[] }>(`/clients${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`).then((r) => { setRows(r.clients); setError(""); }).catch((e) => setError(errorMessage(e))); }, q ? 220 : 0);
    return () => clearTimeout(t);
  }, [q, focus]);
  const tel = pick?.phone?.replace(/\s/g, "");
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 16 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <View style={{ justifyContent: "center" }}>
        <TextInput style={[s.input, { paddingLeft: 44, paddingRight: 48 }]} value={q} onChangeText={setQ} placeholder="Nom, téléphone ou email" placeholderTextColor={C.subtle} returnKeyType="search" />
        <View style={{ position: "absolute", left: 15 }} pointerEvents="none"><Search size={19} color={C.subtle} /></View>
        {!!q && <View style={{ position: "absolute", right: 4 }}><Touch accessibilityLabel="Effacer" onPress={() => setQ("")} style={s.round}><X size={18} color={C.muted} /></Touch></View>}
      </View>
      {!!error && <ErrorText>{error}</ErrorText>}
      {!rows ? !error && <Loading rows={6} /> : rows.length === 0 ? <Empty>{q ? "Aucun client trouvé." : "Vos clients apparaîtront ici après leur premier rendez-vous."}</Empty> : (
        <Rise><Card>{rows.slice(0, 100).map((c, i) => (
          <View key={c.key}>{i > 0 && <Divider />}<Touch haptic="tap" depth={0.98} onPress={() => setPick(c)} style={[s.row, { minHeight: 68 }]}>
            <View style={[s.round, { backgroundColor: C.sunken }]}><Text style={{ fontWeight: "700", color: C.ink }}>{initials(c)}</Text></View>
            <View style={{ flex: 1 }}><Text style={s.title} numberOfLines={1}>{full(c)}</Text><Text style={s.sub} numberOfLines={1}>{c.visits} visite{c.visits > 1 ? "s" : ""}{c.phone ? `, ${c.phone}` : c.email ? `, ${c.email}` : ""}</Text></View></Touch></View>))}</Card></Rise>)}
      {pick && <Sheet title={full(pick)} subtitle={`${pick.visits} visite${pick.visits > 1 ? "s" : ""}`} onClose={() => setPick(null)}>
        <View style={{ gap: 4 }}>{[pick.phone, pick.email].filter(Boolean).map((t) => <Text key={t} selectable style={{ fontSize: 16, color: C.ink }}>{t}</Text>)}</View>
        <View style={{ gap: 10 }}>{tel && <><Button title="Appeler" Icon={Phone} onPress={() => Linking.openURL(`tel:${tel}`)} /><Button title="Envoyer un message" variant="secondary" Icon={MessageSquare} onPress={() => Linking.openURL(`sms:${tel}`)} /></>}
          <Button title="Historique et notes" variant="secondary" Icon={FileText} onPress={() => { const c = pick; setPick(null); open(`/app/clients?q=${encodeURIComponent(c.email ?? c.phone ?? c.first_name)}`, full(c)); }} /></View>
      </Sheet>}
    </ScrollView>
  );
}
