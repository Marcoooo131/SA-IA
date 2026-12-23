import { ChevronRight, CreditCard, Gift, Globe, Headset, HeartHandshake, IdCard, LifeBuoy, MessageSquare, Monitor, Palmtree, PhoneMissed, Settings, Star, Store, Tag, type LucideIcon } from "lucide-react-native";
import { Pressable, ScrollView, Text, View } from "react-native";
import { type Me } from "../api";
import { Button, Card, Divider, Section, s } from "../components/ui";
import { C } from "../theme";

type Item = { Icon: LucideIcon; title: string; text?: string; path: string };

export function Menu({ me, open, logout }: { me: Me; open: (path: string) => void; logout: () => void }) {
  const activity: Item[] = [
    { Icon: Globe, title: "Ma page de réservation", text: me.public_url.replace("https://", ""), path: `/r/${me.tenant.slug}` },
    { Icon: PhoneMissed, title: "Appels manqués", path: "/app/appels" },
    { Icon: MessageSquare, title: "Messages", path: "/app/messages" },
    { Icon: Tag, title: "Promotions", text: "Remises sur vos prestations", path: "/app/promotions" },
    { Icon: Gift, title: "Fidélité", text: "Programme, cartes, relances", path: "/app/fidelite" },
    { Icon: Star, title: "Avis clients", path: "/app/avis" },
    { Icon: HeartHandshake, title: "Parrainage", text: "Mon code et mes mois gagnés", path: "/app/parrainage" },
  ];
  const settings: Item[] = [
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
        <Pressable onPress={() => open(it.path)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.sunken }]}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.sunken, alignItems: "center", justifyContent: "center" }}><it.Icon size={20} color={C.ink} strokeWidth={1.75} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{it.title}</Text>
            {it.text && <Text style={s.sub} numberOfLines={1}>{it.text}</Text>}
          </View>
          <ChevronRight size={18} color={C.subtle} />
        </Pressable>
      </View>
    ))}</Card>
  );
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 22 }}>
      <Card style={{ padding: 14 }}>
        <Text style={s.title}>{me.tenant.name}</Text>
        <Text style={s.sub}>{me.user.email}</Text>
      </Card>
      {me.role === "employee" ? (
        <Section title="Mon accès">{list([{ Icon: Palmtree, title: "Congés et heures", text: "Demander un congé, déclarer des heures", path: "/app/mon-espace" },
          { Icon: Monitor, title: "Mon agenda sur le site", text: "Version complète", path: "/app/agenda" }])}</Section>
      ) : (
        <>
          <Section title="Mon activité">{list(activity)}</Section>
          <Section title="Réglages">{list(settings)}</Section>
        </>
      )}
      <Button title="Se déconnecter" variant="danger" onPress={logout} />
    </ScrollView>
  );
}
