import { ChevronRight, WalletCards } from "lucide-react-native";
import { useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, Pressable, Text, TextInput, View } from "react-native";
import { api, errorMessage, SITE } from "../api";
import { Button, ErrorText, LogoMark, s } from "../components/ui";
import { C } from "../theme";

export function Login({ onLogged, onCards }: { onLogged: () => void; onCards: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setBusy(true); setError("");
    try {
      const r = await api<{ workspace: boolean }>("/auth/login", { method: "POST", body: { email: email.trim(), password } });
      if (r.workspace === false) throw new Error("Ce compte n'a pas d'espace professionnel.");
      onLogged();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: "center", padding: 24, gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <LogoMark size={40} />
        <Text style={{ fontSize: 34, fontWeight: "700", color: C.ink, letterSpacing: -1 }}>Veanio</Text>
      </View>
      <Text style={{ fontSize: 22, fontWeight: "700", color: C.ink }}>Connexion</Text>
      <TextInput style={s.input} placeholder="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address"
        value={email} onChangeText={setEmail} placeholderTextColor={C.subtle} />
      <TextInput style={s.input} placeholder="Mot de passe" secureTextEntry autoComplete="password" value={password}
        onChangeText={setPassword} onSubmitEditing={submit} placeholderTextColor={C.subtle} />
      {!!error && <ErrorText>{error}</ErrorText>}
      <Button title={busy ? "Connexion…" : "Se connecter"} onPress={submit} disabled={busy || !email || !password} />
      <Pressable onPress={() => Linking.openURL(`${SITE}/mot-de-passe-oublie`)}><Text style={{ color: C.muted, textAlign: "center" }}>Mot de passe oublié ?</Text></Pressable>
      <Pressable onPress={() => Linking.openURL(`${SITE}/inscription`)}><Text style={{ color: C.muted, textAlign: "center" }}>Pas encore de compte ? Essai gratuit 14 jours</Text></Pressable>
      <View style={{ height: 1, backgroundColor: C.line, marginVertical: 6 }} />
      <Pressable onPress={onCards} accessibilityRole="button" style={({ pressed }) => [s.row, { borderRadius: 14, borderWidth: 1, borderColor: C.line, backgroundColor: pressed ? C.sunken : C.surface }]}>
        <WalletCards size={24} color={C.ink} strokeWidth={1.75} />
        <View style={{ flex: 1 }}><Text style={s.title}>Mes cartes de fidélité</Text><Text style={s.sub}>Vous êtes client : sans compte ni mot de passe</Text></View>
        <ChevronRight size={18} color={C.subtle} />
      </Pressable>
    </KeyboardAvoidingView>
  );
}
