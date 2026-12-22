import { PhoneMissed, ScanLine, Share2 } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Share, Text, View } from "react-native";
import { api, errorMessage, type Booking, type Me } from "../api";
import { BookingItem } from "../components/BookingItem";
import { Card, Divider, Empty, ErrorText, LinkText, Loading, Section, s } from "../components/ui";
import { C, fmtDate } from "../theme";

type Dashboard = { today: Booking[]; upcoming: Booking[]; new_cases: { id: string; created_at: string; first_name: string; last_name: string | null; service_name: string }[]; counts: Record<string, number> };

export function Home({ me, go, open }: { me: Me; go: (tab: string) => void; open: (path: string) => void }) {
  const [d, setD] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(() => api<Dashboard>("/dashboard").then((x) => { setD(x); setError(""); }).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);
  const tz = me.tenant.timezone;
  const first = me.user.full_name.split(" ")[0] || me.tenant.name;
  const complement = !!me.tenant.complement?.enabled;

  const actions = [
    { label: "Partager ma page", Icon: Share2, onPress: () => Share.share({ message: `Réservez votre rendez-vous en ligne : ${me.public_url}` }) },
    { label: "Scanner une carte", Icon: ScanLine, onPress: () => go("scan") },
    { label: "Appels manqués", Icon: PhoneMissed, onPress: () => open("/app/appels") },
  ];

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 22 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <View>
        <Text style={{ fontSize: 26, fontWeight: "700", color: C.ink }}>Bonjour {first} 👋</Text>
        <Text style={{ color: C.muted }}>{me.tenant.name}</Text>
      </View>
      {me.role !== "employee" && <View style={{ flexDirection: "row", gap: 8 }}>
        {actions.map((a) => (
          <Pressable key={a.label} onPress={a.onPress} style={({ pressed }) => [{ flex: 1, alignItems: "center", gap: 6, paddingVertical: 14, paddingHorizontal: 4,
            borderRadius: 14, borderWidth: 1, borderColor: C.line, backgroundColor: pressed ? C.sunken : C.surface }]}>
            <a.Icon size={22} color={C.ink} strokeWidth={1.75} />
            <Text style={{ fontSize: 12, fontWeight: "600", color: C.ink, textAlign: "center" }}>{a.label}</Text>
          </Pressable>
        ))}
      </View>}
      {!!error && <ErrorText>{error}</ErrorText>}
      {!d ? <Loading /> : (
        <>
          <Section title={`Aujourd'hui · ${d.today.length} rendez-vous`} action={<LinkText title="Agenda" onPress={() => go("agenda")} />}>
            {d.today.length === 0 ? <Empty>Aucun rendez-vous aujourd&apos;hui.</Empty> : (
              <Card>{d.today.map((b, i) => <View key={b.id}>{i > 0 && <Divider />}<BookingItem b={b} tz={tz} onPress={b.case_file_id ? () => open(`/app/agenda?rdv=${b.id}`) : undefined} /></View>)}</Card>
            )}
          </Section>
          {!complement && me.role !== "employee" && (
            <Section title={`Nouvelles demandes${d.counts.new_requests ? ` · ${d.counts.new_requests}` : ""}`} action={<LinkText title="Tout voir" onPress={() => go("demandes")} />}>
              {d.new_cases.length === 0 ? <Empty>Pas de nouvelle demande.</Empty> : (
                <Card>{d.new_cases.slice(0, 4).map((c, i) => (
                  <View key={c.id}>{i > 0 && <Divider />}
                    <Pressable onPress={() => open(`/app/dossiers/${c.id}`)} style={s.row}>
                      <View style={{ flex: 1 }}>
                        <Text style={s.title} numberOfLines={1}>{c.first_name} {c.last_name}</Text>
                        <Text style={s.sub} numberOfLines={1}>{c.service_name}</Text>
                      </View>
                      <Text style={s.sub}>{fmtDate(c.created_at, tz)}</Text>
                    </Pressable>
                  </View>
                ))}</Card>
              )}
            </Section>
          )}
          {d.upcoming.length > 0 && (
            <Section title="Prochains jours">
              <Card>{d.upcoming.slice(0, 5).map((b, i) => <View key={b.id}>{i > 0 && <Divider />}<BookingItem b={b} tz={tz} withDate onPress={b.case_file_id ? () => open(`/app/agenda?rdv=${b.id}`) : undefined} /></View>)}</Card>
            </Section>
          )}
        </>
      )}
    </ScrollView>
  );
}
