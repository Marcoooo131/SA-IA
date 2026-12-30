import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { api, errorMessage, type CaseRow, type Me } from "../api";
import { Card, ContactButtons, Divider, Empty, ErrorText, Loading, Pills, Touch, s } from "../components/ui";
import { Relay } from "../components/gestes";
import { C, fmtDate } from "../theme";
import { t } from "../langue";

type Filter = "new" | "to_process" | "all";
const FILTERS: [Filter, string][] = [["new", "Nouvelles"], ["to_process", "À traiter"], ["all", "Toutes"]];

export function Cases({ me, open, focus }: { me: Me; open: (path: string, title?: string) => void; focus: number }) {
  const [status, setStatus] = useState<Filter>("new");
  const [rows, setRows] = useState<Partial<Record<Filter, CaseRow[]>>>({});
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback((f: Filter) => api<CaseRow[]>(`/case-files${f === "all" ? "" : `?status=${f}`}`).then((r) => { setRows((x) => ({ ...x, [f]: r })); setError(""); }).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(status); }, [load, status, focus]);
  const list = rows[status];
  return (
    <ScrollView contentContainerStyle={{ padding: 21, paddingTop: 5, paddingBottom: 89, gap: 13 }} refreshControl={<RefreshControl refreshing={refreshing} colors={[C.signal]} tintColor={C.signal} onRefresh={async () => { setRefreshing(true); await load(status); setRefreshing(false); }} />}>
      <Pills items={FILTERS.map(([k, l]) => [k, t(l)] as [Filter, string])} value={status} onChange={setStatus} />
      {!!error && <ErrorText>{error}</ErrorText>}
      {(!!list || !error) && <Relay key={status} ready={!!list} skeleton={<Loading />}>{!list?.length ? <Empty>{status === "new" ? t("Aucune nouvelle demande. Partagez votre lien pour en recevoir.") : t("Aucune demande ici.")}</Empty> : (
        <Card>{list.map((c, i) => (
          <View key={c.id}>{i > 0 && <Divider />}<View style={s.row}>
            <View style={{ flex: 1 }}><Touch haptic="tap" depth={0.98} onPress={() => open(`/app/dossiers/${c.id}`, `${c.first_name} ${c.last_name ?? ""}`.trim())} style={{ minHeight: 44, justifyContent: "center" }}><Text style={s.title} numberOfLines={1}>{c.first_name} {c.last_name}</Text><Text style={s.sub} numberOfLines={1}>{c.service_name}, {fmtDate(c.created_at, me.tenant.timezone)}</Text></Touch></View>
            <ContactButtons phone={c.phone} /></View></View>))}</Card>)}</Relay>}
    </ScrollView>
  );
}
