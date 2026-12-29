import { LinearGradient } from "expo-linear-gradient";
import { ChevronRight, CreditCard, Gift, Globe, Headset, HeartHandshake, IdCard, LifeBuoy, LogOut, MessageSquare, MessageSquareReply, Mic, Monitor, Package, Palmtree, PhoneMissed, Settings, Star, Store, Tag, type LucideIcon } from "lucide-react-native";
import { Alert, Image, ScrollView, Text, View } from "react-native";
import { type Me } from "../api";
import { HoldButton } from "../components/gestes";
import { Card, Divider, Rise, Section, Touch, s } from "../components/ui";
import { C, TITLE } from "../theme";

type Item = { Icon: LucideIcon; title: string; text?: string; path: string };

export function Menu({ me, open, logout }: { me: Me; open: (path: string, title?: string) => void; logout: () => void }) {
  const activity: Item[] = [
    { Icon: Mic, title: "Parler à Veanio", text: "Votre assistant, à la voix ou à l'écrit", path: "/app/assistant" },
    { Icon: Globe, title: "Ma page de réservation", text: me.public_url.replace("https://", ""), path: `/r/${me.tenant.slug}` },
    { Icon: PhoneMissed, title: "Appels manqués", path: "/app/appels" },
    { Icon: MessageSquare, title: "Messages", path: "/app/messages" },
    { Icon: Package, title: "Stock", text: "Produits, commandes, alertes", path: "/app/stock" },
    { Icon: Tag, title: "Promotions", text: "Remises sur vos prestations", path: "/app/promotions" },
    { Icon: Gift, title: "Fidélité", text: "Programme, cartes, relances", path: "/app/fidelite" },
    { Icon: Star, title: "Avis clients", path: "/app/avis" },
    { Icon: HeartHandshake, title: "Parrainage", text: "Mon code et mes mois gagnés", path: "/app/parrainage" },
  ];
  const settings: Item[] = [
    { Icon: MessageSquareReply, title: "Réponse automatique aux appels manqués", text: "Votre SMS, envoyé tout seul", path: "#reponse" },
    { Icon: Store, title: "Ma page", text: "Prestations, photos, présentation", path: "/app/ma-page" },
    { Icon: IdCard, title: "Employés", text: "Équipe, congés, heures", path: "/app/employes" },
    { Icon: Settings, title: "Paramètres", text: "Horaires, coordonnées, Planity", path: "/app/parametres" },
    { Icon: CreditCard, title: "Abonnement", path: "/app/abonnement" },
    { Icon: Headset, title: "Contacter Veanio", text: me.support_unread ? "Une réponse vous attend" : "Question, problème, idée", path: "/app/contact" },
    { Icon: LifeBuoy, title: "Aide", text: "Le guide illustré", path: "/guide" },
    { Icon: Monitor, title: "Version complète", text: "Toutes les fonctions de Veanio", path: "/app" },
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
      <Rise><Touch haptic="tap" depth={0.98} onPress={() => open("/app/profil", "Mon profil")} style={{ flexDirection: "row", alignItems: "center", gap: 13, padding: 21, borderRadius: 22, backgroundColor: C.night, overflow: "hidden" }}>
        <LinearGradient colors={[C.blueLight, C.blue]} start={{ x: 1, y: 0 }} end={{ x: 0.2, y: 1 }} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
        <Image source={require("../../assets/glow-orange.png")} style={{ position: "absolute", left: -110, bottom: -130, width: 260, height: 260, opacity: 0.8 }} />
        <View style={{ width: 54, height: 54, borderRadius: 27, borderWidth: 3, borderColor: "#fff", alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#fff", fontWeight: "700", fontSize: 17 }}>{initials}</Text></View>
        <View style={{ flex: 1 }}><Text numberOfLines={1} style={{ fontFamily: TITLE, fontSize: 22, color: "#fff" }}>{name}</Text><Text numberOfLines={1} style={{ color: "rgba(255,255,255,0.7)", marginTop: 2 }}>{me.tenant.name}, mon profil</Text></View>
        <ChevronRight size={20} color="rgba(255,255,255,0.7)" /></Touch></Rise>
      {me.role === "employee" ? (
        <Rise i={1}><Section title="Mon accès">{list([{ Icon: Palmtree, title: "Congés et heures", text: "Demander un congé, déclarer des heures", path: "/app/mon-espace" }, { Icon: Monitor, title: "Mon agenda sur le site", text: "Version complète", path: "/app/agenda" }])}</Section></Rise>
      ) : <>
        <Rise i={1}><Section title="Mon activité">{list(activity)}</Section></Rise>
        <Rise i={2}><Section title="Réglages">{list(settings)}</Section></Rise></>}
      <View style={{ gap: 8 }}><HoldButton tone="ink" title="Se déconnecter" Icon={LogOut} onConfirm={logout} ask={() => Alert.alert("Se déconnecter ?", "Vous ne recevrez plus les notifications sur ce téléphone.", [{ text: "Rester", style: "cancel" }, { text: "Se déconnecter", style: "destructive", onPress: logout }])} />
        <Text style={{ textAlign: "center", fontSize: 13, lineHeight: 18, color: C.muted }}>Restez appuyé pour vous déconnecter. Vous ne recevrez plus les notifications sur ce téléphone.</Text></View>
    </ScrollView>
  );
}
