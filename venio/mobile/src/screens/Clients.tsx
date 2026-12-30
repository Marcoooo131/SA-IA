import { FileText, MessageSquare, Phone, Search, X } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { Linking, ScrollView, Text, TextInput, View } from "react-native";
import { api, errorMessage, type Client } from "../api";
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { LiquidHeart, Relay } from "../components/gestes";
import { Button, Card, Divider, Empty, ErrorText, Loading, Sheet, Touch, s, useToast } from "../components/ui";
import { buzz, C, SNAP } from "../theme";
import { t } from "../langue";

const visits = (n: number) => t(n > 1 ? "{0} visites" : "{0} visite", n);

const full = (c: Client) => [c.first_name, c.last_name].filter(Boolean).join(" ") || t("Client");
const initials = (c: Client) => `${(c.first_name || "?").charAt(0)}${(c.last_name || "").charAt(0)}`.toUpperCase();

export function Clients({ focus, open }: { focus: number; open: (path: string, title?: string) => void }) {
  const [q, setQ] = useState("");
  const [total, setTotal] = useState(0);
  const [rows, setRows] = useState<Client[] | null>(null);
  const [error, setError] = useState("");
  const [pick, setPick] = useState<Client | null>(null);
  useEffect(() => {
    const t = setTimeout(() => { api<{ clients: Client[]; total?: number }>(`/clients${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`).then((r) => { setRows(r.clients); setTotal(r.total ?? r.clients.length); setError(""); }).catch((e) => setError(errorMessage(e))); }, q ? 220 : 0);
    return () => clearTimeout(t);
  }, [q, focus]);
  const toast = useToast();
  // Le cœur répond tout de suite ; si le serveur refuse, il revient en arrière.
  const like = useCallback(async (c: Client) => {
    const set = (on: boolean) => { setPick((p) => (p && p.key === c.key ? { ...p, favorite: on } : p)); setRows((l) => l && l.map((x) => (x.key === c.key ? { ...x, favorite: on } : x))); };
    const on = !c.favorite;
    buzz.press(); set(on);
    try { await api(`/clients/${c.key}`, { method: "PATCH", body: { favorite: on } }); } catch (e) { set(!on); toast(errorMessage(e), true); }
  }, [toast]);
  const tel = pick?.phone?.replace(/\s/g, "");
  return (
    <ScrollView contentContainerStyle={{ padding: 21, paddingTop: 5, paddingBottom: 89, gap: 13 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <SearchBar q={q} setQ={setQ} count={rows ? total : null} />
      {!!error && <ErrorText>{error}</ErrorText>}
      {(!!rows || !error) && <Relay ready={!!rows} skeleton={<Loading rows={6} />}>{!rows?.length ? <Empty>{q ? t("Aucun client trouvé.") : t("Vos clients apparaîtront ici après leur premier rendez-vous.")}</Empty> : (
        <Card>{rows.slice(0, 100).map((c, i) => (
          <View key={c.key}>{i > 0 && <Divider />}<Touch haptic="tap" depth={0.98} onPress={() => setPick(c)} style={[s.row, { minHeight: 68 }]}>
            <View style={[s.round, { backgroundColor: C.sunken }]}><Text style={{ fontWeight: "700", color: C.ink }}>{initials(c)}</Text></View>
            <View style={{ flex: 1 }}><Text style={s.title} numberOfLines={1}>{full(c)}</Text><Text style={s.sub} numberOfLines={1}>{visits(c.visits)}{c.phone ? `, ${c.phone}` : c.email ? `, ${c.email}` : ""}</Text></View>{c.favorite && <LiquidHeart on size={20} />}</Touch></View>))}</Card>)}</Relay>}
      {pick && <Sheet title={full(pick)} subtitle={visits(pick.visits)} onClose={() => setPick(null)}>
        <Touch haptic="tap" depth={0.98} accessibilityState={{ selected: !!pick.favorite }} accessibilityLabel={pick.favorite ? t("Retirer des favoris") : t("Mettre en favori")} onPress={() => like(pick)} style={{ flexDirection: "row", alignItems: "center", gap: 13, borderRadius: 16, backgroundColor: C.sunken, padding: 13 }}><LiquidHeart on={!!pick.favorite} size={34} paper={C.sunken} /><View style={{ flex: 1 }}><Text style={s.title}>{pick.favorite ? t("Client favori") : t("Mettre en favori")}</Text><Text style={s.sub}>{t("En tête de votre liste")}</Text></View></Touch>
        <View style={{ gap: 5 }}>{[pick.phone, pick.email].filter(Boolean).map((t) => <Text key={t} selectable style={{ fontSize: 16, color: C.ink }}>{t}</Text>)}</View>
        <View style={{ gap: 8 }}>{tel && <><Button title={t("Appeler")} Icon={Phone} onPress={() => Linking.openURL(`tel:${tel}`)} /><Button title={t("Envoyer un message")} variant="secondary" Icon={MessageSquare} onPress={() => Linking.openURL(`sms:${tel}`)} /></>}
          <Button title={t("Historique et notes")} variant="secondary" Icon={FileText} onPress={() => { const c = pick; setPick(null); open(`/app/clients?q=${encodeURIComponent(c.email ?? c.phone ?? c.first_name)}`, full(c)); }} /></View>
      </Sheet>}
    </ScrollView>
  );
}

/** Recherche qui s'ouvre : la loupe devient le champ, et le clavier arrive avec. */
function SearchBar({ q, setQ, count }: { q: string; setQ: (v: string) => void; count: number | null }) {
  const [open, setOpen] = useState(false), [W, setW] = useState(0), v = useSharedValue(0), field = useRef<ComponentRef<typeof TextInput>>(null);
  const go = (on: boolean) => { setOpen(on); v.value = withSpring(on ? 1 : 0, SNAP); if (!on) { field.current?.blur(); setQ(""); } };
  const box = useAnimatedStyle(() => ({ width: interpolate(v.value, [0, 1], [52, Math.max(52, W)]) })), typed = useAnimatedStyle(() => ({ opacity: interpolate(v.value, [0.35, 0.9], [0, 1], "clamp") })), text = useAnimatedStyle(() => ({ opacity: interpolate(v.value, [0, 0.4], [1, 0], "clamp") }));
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: 52, justifyContent: "center" }}>
      <Animated.View style={text} importantForAccessibility={open ? "no-hide-descendants" : "auto"}><Text style={{ fontSize: 16, color: C.muted }}>{count === null ? " " : count === 0 ? t("Aucun client") : t(count > 1 ? "{0} clients" : "{0} client", count)}</Text></Animated.View>
      <Animated.View style={[{ position: "absolute", right: 0, height: 52, borderRadius: 26, backgroundColor: C.ink, flexDirection: "row", alignItems: "center", overflow: "hidden" }, box]}>
        <Touch accessibilityLabel={t("Rechercher un client")} haptic="tap" depth={0.9} disabled={open} onPress={() => go(true)} style={{ width: 52, height: 52, alignItems: "center", justifyContent: "center" }}><Search size={21} color={C.onInk} strokeWidth={2.1} /></Touch>
        {open && <><Animated.View style={[{ flex: 1 }, typed]}><TextInput ref={field} autoFocus value={q} onChangeText={setQ} onBlur={() => { if (!q) go(false); }} placeholder={t("Nom, téléphone ou email")} placeholderTextColor="rgba(20,18,15,0.6)" cursorColor={C.signal} selectionColor={C.signal} returnKeyType="search" style={{ height: 52, fontSize: 16, color: C.onInk, paddingVertical: 0 }} /></Animated.View>
          <Touch accessibilityLabel={t("Fermer la recherche")} depth={0.9} onPress={() => go(false)} style={{ width: 52, height: 52, alignItems: "center", justifyContent: "center" }}><X size={19} color={C.onInk} /></Touch></>}
      </Animated.View>
    </View>
  );
}
