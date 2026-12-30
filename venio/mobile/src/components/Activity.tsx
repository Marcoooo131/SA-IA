// Fil d'activité : même source que la cloche du site. La date de dernière lecture vit le temps de la session.
import { CalendarCheck, CalendarClock, CalendarX, Headset, Hourglass, MessageSquare, Palmtree, PhoneMissed, Star, type LucideIcon } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Text, View } from "react-native";
import { api, type Activity } from "../api";
import { ago, C } from "../theme";
import { Drop } from "./gestes";
import { Empty, Loading, Rise, Section, Touch, useToast } from "./ui";
import { t } from "../langue";

const LOOK: Record<Activity["kind"], [LucideIcon, string, string]> = {
  confirmed: [CalendarCheck, C.goodSoft, C.good], rescheduled: [CalendarClock, C.infoSoft, C.info], cancelled: [CalendarX, C.dangerSoft, C.danger], call: [PhoneMissed, C.signalSoft, C.signalStrong],
  message: [MessageSquare, C.infoSoft, C.info], review: [Star, C.signalSoft, C.signalStrong], waitlist: [Hourglass, C.sunken, C.muted], absence: [Palmtree, C.warningSoft, C.warning], support: [Headset, C.ink, C.onInk] };

export function useActivity(on: boolean) {
  const [items, setItems] = useState<Activity[] | null>(null);
  const [seen, setSeen] = useState(() => Date.now() - 86_400_000);
  const known = useRef<Set<string> | null>(null);
  const toast = useToast();
  const read = useCallback(async () => {
    const r = await api<{ items: Activity[] }>("/activity").catch(() => null);
    if (!r) return;
    const fresh = known.current ? r.items.filter((i) => !known.current!.has(i.id)) : [];
    if (fresh[0]) toast(fresh.length > 1 ? t("{0} nouveautés", fresh.length) : `${fresh[0].title} : ${fresh[0].text}`);
    known.current = new Set(r.items.map((i) => i.id)); setItems(r.items);
  }, [toast]);
  useEffect(() => {
    if (!on) { known.current = null; setItems(null); return; }
    read();
    const t = setInterval(() => { if (AppState.currentState === "active") read(); }, 45_000), sub = AppState.addEventListener("change", (st) => { if (st === "active") read(); });
    return () => { clearInterval(t); sub.remove(); };
  }, [on, read]);
  return { items, seen, unseen: (items ?? []).filter((i) => Date.parse(i.at) > seen).length, markSeen: useCallback(() => setSeen(Date.now()), []) };
}

export function ActivityRow({ a, fresh, onPress }: { a: Activity; fresh?: boolean; onPress: () => void }) {
  const [Icon, bg, fg] = LOOK[a.kind] ?? LOOK.message;
  return (
    <Touch onPress={onPress} haptic="tap" depth={0.98} style={{ flexDirection: "row", gap: 13, paddingVertical: 13 }}>
      <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}><Icon size={19} color={fg} strokeWidth={1.9} /></View>
      <View style={{ flex: 1 }}><View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}><Text numberOfLines={1} style={{ flex: 1, fontSize: 15, fontWeight: "600", color: C.ink }}>{a.title}</Text><Text style={{ fontSize: 12, color: C.subtle }}>{ago(a.at)}</Text>{fresh && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.signal }} />}</View>
        <Text numberOfLines={2} style={{ fontSize: 14, color: C.muted, lineHeight: 19 }}>{a.text}</Text></View>
    </Touch>
  );
}

export function ActivitySheet({ items, seen, onClose, open }: { items: Activity[] | null; seen: number; onClose: () => void; open: (path: string, title?: string) => void }) {
  const today = new Date().toDateString(), rest = (items ?? []).filter((i) => !i.todo);
  const groups: [string, Activity[]][] = [[t("À traiter"), (items ?? []).filter((i) => i.todo)], [t("Aujourd'hui"), rest.filter((i) => new Date(i.at).toDateString() === today)], [t("Plus tôt"), rest.filter((i) => new Date(i.at).toDateString() !== today)]];
  return (
    <Drop title={t("Activité")} subtitle={t("30 derniers jours")} onClose={onClose}>
      {(leave) => !items ? <Loading /> : items.length === 0 ? <Empty>{t("Les rendez-vous, appels manqués, messages et avis s'afficheront ici.")}</Empty>
        : groups.filter(([, l]) => l.length).map(([t, l]) => <Section key={t} title={t}><View>{l.map((a, i) => <Rise key={a.id} i={i}><ActivityRow a={a} fresh={Date.parse(a.at) > seen} onPress={() => leave(() => open(a.href, a.title))} /></Rise>)}</View></Section>)}
    </Drop>
  );
}
