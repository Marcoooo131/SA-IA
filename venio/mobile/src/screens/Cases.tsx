import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { api, errorMessage, type CaseRow, type Me } from "../api";
import { Card, ContactButtons, Divider, Empty, ErrorText, Loading, s } from "../components/ui";
import { C, fmtDate } from "../theme";

const FILTERS: [string, string][] = [["new", "Nouvelles"], ["to_process", "À traiter"], ["", "Toutes"]];

export function Cases({ me, open }: { me: Me; open: (path: string) => void }) {
  const [status, setStatus] = useState("new");
  const [rows, setRows] = useState<CaseRow[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setRows(null); setError("");
    api<CaseRow[]>(`/case-files${status ? `?status=${status}` : ""}`).then(setRows).catch((e) => setError(errorMessage(e)));
  }, [status]);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {FILTERS.map(([v, l]) => (
          <Pressable key={v} onPress={() => setStatus(v)} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1,
            borderColor: status === v ? C.ink : C.line, backgroundColor: status === v ? C.ink : C.surface }}>
            <Text style={{ fontWeight: "600", color: status === v ? "#fff" : C.muted }}>{l}</Text>
          </Pressable>
        ))}
      </View>
      {!!error && <ErrorText>{error}</ErrorText>}
      {!rows ? <Loading /> : rows.length === 0 ? <Empty>Aucune demande ici.</Empty> : (
        <Card>{rows.map((c, i) => (
          <View key={c.id}>{i > 0 && <Divider />}
            <View style={s.row}>
              <Pressable style={{ flex: 1 }} onPress={() => open(`/app/dossiers/${c.id}`)}>
                <Text style={s.title} numberOfLines={1}>{c.first_name} {c.last_name}</Text>
                <Text style={s.sub} numberOfLines={1}>{c.service_name} · {fmtDate(c.created_at, me.tenant.timezone)}</Text>
              </Pressable>
              <ContactButtons phone={c.phone} />
            </View>
          </View>
        ))}</Card>
      )}
    </ScrollView>
  );
}
