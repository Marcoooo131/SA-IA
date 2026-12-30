import { LinearGradient } from "expo-linear-gradient";
import { FileText, ChevronRight, CreditCard, Gift, Globe, Headset, HeartHandshake, IdCard, LifeBuoy, LogOut, MessageSquare, MessageSquareReply, Mic, Monitor, Package, Palmtree, PhoneMissed, Settings, Star, Store, Tag, type LucideIcon } from "lucide-react-native";
import { Alert, Image, ScrollView, Text, View } from "react-native";
import { type Me } from "../api";
import { HoldButton } from "../components/gestes";
import { Card, Divider, Rise, Section, Touch, s } from "../components/ui";
import { C, TITLE } from "../theme";
import { langueActuelle, t } from "../langue";

type Item = { Icon: LucideIcon; title: string; text?: string; path: string };

export function Menu({ me, open, logout }: { me: Me; open: (path: string, title?: string) => void; logout: () => void }) {
  const pt = langueActuelle() === "pt";   // pas encore d'assistant en portugais
  const activity: Item[] = [
    ...(pt ? [] : [{ Icon: Mic, title: t("Parler à Veanio"), text: t("Votre assistant, à la voix ou à l'écrit"), path: "/app/assistant" }, { Icon: FileText, title: "Devis et plans", text: "Tarifs, devis calculés, plans cotés", path: "/app/devis" }]),
    { Icon: Globe, title: t("Ma page de réservation"), text: me.public_url.replace("https://", ""), path: `/r/${me.tenant.slug}` },
    { Icon: PhoneMissed, title: t("Appels manqués"), path: "/app/appels" },
    { Icon: MessageSquare, title: t("Messages"), path: "/app/messages" },
    { Icon: Package, title: t("Stock"), text: t("Produits, commandes, alertes"), path: "/app/stock" },
    { Icon: Tag, title: t("Promotions"), text: t("Remises sur vos prestations"), path: "/app/promotions" },
    { Icon: Gift, title: t("Fidélité"), text: t("Programme, cartes, relances"), path: "/app/fidelite" },
    { Icon: Star, title: t("Avis clients"), path: "/app/avis" },
    { Icon: HeartHandshake, title: t("Parrainage"), text: t("Mon code et mes mois gagnés"), path: "/app/parrainage" },
  ];
  const settings: Item[] = [
    { Icon: MessageSquareReply, title: t("Réponse automatique aux appels manqués"), text: t("Votre SMS, envoyé tout seul"), path: "#reponse" },
    { Icon: Store, title: t("Ma page"), text: t("Prestations, photos, présentation"), path: "/app/ma-page" },
    { Icon: IdCard, title: t("Employés"), text: t("Équipe, congés, heures"), path: "/app/employes" },
    { Icon: Settings, title: t("Paramètres"), text: pt ? t("Horaires, coordonnées") : t("Horaires, coordonnées, Planity"), path: "/app/parametres" },
    { Icon: CreditCard, title: t("Abonnement"), path: "/app/abonnement" },
    { Icon: Headset, title: t("Contacter Veanio"), text: me.support_unread ? t("Une réponse vous attend") : t("Question, problème, idée"), path: "/app/contact" },
    { Icon: LifeBuoy, title: t("Aide"), text: t("Le guide illustré"), path: "/guide" },
    { Icon: Monitor, title: t("Version complète"), text: t("Toutes les fonctions de Veanio"), path: "/app" },
  ];
  const list = (items: Item[]) => (
    <Card>{items.map((it, i) => (
      <View key={it.path}>{i > 0 && <Divider />}
        <Touch haptic="tap" depth={0.98} onPress={() => open(it.path, it.title)} style={[s.row, { minHeight: 64 }]}>
          <View style={[s.round, { width: 40, height: 40, backgroundColor: C.sunken }]}><it.Icon size={20} color={C.ink} strokeWidth={1.75} /></View>
          <View style={{ flex: 1 }}><Text style={s.title}>{it.title}</Text>{it.text && <Text style={s.sub} numberOfLines={1}>{it.text}</Text>}</View>
          <ChevronRight size={18} color={C.subtle} /></Touch>
      </View>))}</Card>
  );
  const name = me.user.full_name, initials = name.split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("");
  return (
    <ScrollView contentContainerStyle={{ padding: 21, paddingTop: 5, paddingBottom: 89, gap: 34 }}>
      <Rise><Touch haptic="tap" depth={0.98} onPress={() => open("/app/profil", t("Mon profil"))} style={{ flexDirection: "row", alignItems: "center", gap: 13, padding: 21, borderRadius: 22, backgroundColor: C.night, overflow: "hidden" }}>
        <LinearGradient colors={[C.nightLight, C.night]} start={{ x: 1, y: 0 }} end={{ x: 0.2, y: 1 }} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
        <Image source={require("../../assets/glow-orange.png")} style={{ position: "absolute", left: -110, bottom: -130, width: 260, height: 260, opacity: 0.8 }} />
        <View style={{ width: 54, height: 54, borderRadius: 27, borderWidth: 3, borderColor: "#fff", alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#fff", fontWeight: "700", fontSize: 17 }}>{initials}</Text></View>
        <View style={{ flex: 1 }}><Text numberOfLines={1} style={{ fontFamily: TITLE, fontSize: 22, color: "#fff" }}>{name}</Text><Text numberOfLines={1} style={{ color: "rgba(255,255,255,0.7)", marginTop: 2 }}>{me.tenant.name}{t(", mon profil")}</Text></View>
        <ChevronRight size={20} color="rgba(255,255,255,0.7)" /></Touch></Rise>
      {me.role === "employee" ? (
        <Rise i={1}><Section title={t("Mon accès")}>{list([{ Icon: Palmtree, title: t("Congés et heures"), text: t("Demander un congé, déclarer des heures"), path: "/app/mon-espace" }, { Icon: Monitor, title: t("Mon agenda sur le site"), text: t("Version complète"), path: "/app/agenda" }])}</Section></Rise>
      ) : <>
        <Rise i={1}><Section title={t("Mon activité")}>{list(activity)}</Section></Rise>
        <Rise i={2}><Section title={t("Réglages")}>{list(settings)}</Section></Rise></>}
      <View style={{ gap: 8 }}><HoldButton tone="ink" title={t("Se déconnecter")} Icon={LogOut} onConfirm={logout} ask={() => Alert.alert(t("Se déconnecter ?"), t("Vous ne recevrez plus les notifications sur ce téléphone."), [{ text: t("Rester"), style: "cancel" }, { text: t("Se déconnecter"), style: "destructive", onPress: logout }])} />
        <Text style={{ textAlign: "center", fontSize: 13, lineHeight: 18, color: C.muted }}>{t("Restez appuyé pour vous déconnecter. Vous ne recevrez plus les notifications sur ce téléphone.")}</Text></View>
    </ScrollView>
  );
}
