import { Pressable, ScrollView, Text, View } from "react-native";
import { type Me } from "../api";
import { Button, Card, Divider, Section, s } from "../components/ui";
import { C } from "../theme";

type Item = { emoji: string; title: string; text?: string; path: string };

export function Menu({ me, open, logout }: { me: Me; open: (path: string) => void; logout: () => void }) {
  const activity: Item[] = [
    { emoji: "🌐", title: "Ma page de réservation", text: me.public_url.replace("https://", ""), path: `/r/${me.tenant.slug}` },
    { emoji: "📵", title: "Appels manqués", path: "/app/appels" },
    { emoji: "💬", title: "Messages", path: "/app/messages" },
    { emoji: "🎁", title: "Fidélité", text: "Programme, cartes, relances", path: "/app/fidelite" },
    { emoji: "⭐", title: "Avis clients", path: "/app/avis" },
  ];
  const settings: Item[] = [
    { emoji: "🏪", title: "Ma page", text: "Prestations, photos, présentation", path: "/app/ma-page" },
    { emoji: "⚙️", title: "Paramètres", text: "Horaires, coordonnées, Planity", path: "/app/parametres" },
    { emoji: "💳", title: "Abonnement", path: "/app/abonnement" },
    { emoji: "❓", title: "Aide", text: "Le guide illustré", path: "/guide" },
    { emoji: "🖥️", title: "Version complète", text: "Toutes les fonctions de Veanio", path: "/app" },
  ];
  const list = (items: Item[]) => (
    <Card>{items.map((it, i) => (
      <View key={it.path}>{i > 0 && <Divider />}
        <Pressable onPress={() => open(it.path)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.sunken }]}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.sunken, alignItems: "center", justifyContent: "center" }}><Text style={{ fontSize: 18 }}>{it.emoji}</Text></View>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{it.title}</Text>
            {it.text && <Text style={s.sub} numberOfLines={1}>{it.text}</Text>}
          </View>
          <Text style={{ color: C.subtle, fontSize: 18 }}>›</Text>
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
      <Section title="Mon activité">{list(activity)}</Section>
      <Section title="Réglages">{list(settings)}</Section>
      <Button title="Se déconnecter" variant="danger" onPress={logout} />
    </ScrollView>
  );
}
