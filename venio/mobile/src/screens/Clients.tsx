import { Search } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { api, errorMessage, type Client } from "../api";
import { Card, ContactButtons, Divider, Empty, ErrorText, Loading, s } from "../components/ui";
import { C } from "../theme";

export function Clients() {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Client[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const t = setTimeout(() => {
      api<{ clients: Client[] }>(`/clients${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`)
        .then((r) => { setRows(r.clients); setError(""); }).catch((e) => setError(errorMessage(e)));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
      <View style={{ justifyContent: "center" }}>
        <TextInput style={[s.input, { paddingLeft: 40 }]} value={q} onChangeText={setQ} placeholder="Nom, téléphone ou email" placeholderTextColor={C.subtle} />
        <View style={{ position: "absolute", left: 14 }} pointerEvents="none"><Search size={18} color={C.subtle} /></View>
      </View>
      {!!error && <ErrorText>{error}</ErrorText>}
      {!rows ? <Loading /> : rows.length === 0 ? <Empty>{q ? "Aucun client trouvé." : "Vos clients apparaîtront ici après leur premier rendez-vous."}</Empty> : (
        <Card>{rows.slice(0, 100).map((c, i) => (
          <View key={c.key}>{i > 0 && <Divider />}
            <View style={s.row}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.sunken, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontWeight: "700", color: C.ink }}>{(c.first_name || "?").charAt(0).toUpperCase()}{(c.last_name || "").charAt(0).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.title} numberOfLines={1}>{c.first_name} {c.last_name}</Text>
                <Text style={s.sub} numberOfLines={1}>{c.visits} visite{c.visits > 1 ? "s" : ""}{c.phone ? ` · ${c.phone}` : c.email ? ` · ${c.email}` : ""}</Text>
              </View>
              <ContactButtons phone={c.phone} />
            </View>
          </View>
        ))}</Card>
      )}
    </ScrollView>
  );
}
