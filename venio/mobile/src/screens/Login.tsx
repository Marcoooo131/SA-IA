import { ChevronRight, Eye, EyeOff, WalletCards } from "lucide-react-native";
import { useRef, useState, type ComponentRef } from "react";
import { LinearGradient } from "expo-linear-gradient";
import { Image, KeyboardAvoidingView, Linking, Platform, ScrollView, Text, TextInput, View } from "react-native";
import Animated from "react-native-reanimated";
import { api, ApiError, errorMessage, SITE } from "../api";
import { Button, ErrorText, LogoMark, Rise, s, Touch, useShake } from "../components/ui";
import { buzz, C, SHADOW, TITLE } from "../theme";
import { choisirLangue, langueActuelle, page, t } from "../langue";

export function Login({ onLogged, onCards }: { onLogged: () => void; onCards: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<string | null>(null);   // demandé si la double vérification est active
  const [error, setError] = useState("");
  const pass = useRef<ComponentRef<typeof TextInput>>(null);
  const { style, shake } = useShake();

  const submit = async () => {
    if (!email || !password || busy) return;
    setBusy(true); setError("");
    try {
      const r = await api<{ workspace: boolean }>("/auth/login", { method: "POST", body: { email: email.trim(), password, ...(code ? { code: code.trim() } : {}) } });
      if (r.workspace === false) throw new Error(t("Ce compte n'a pas d'espace professionnel."));
      buzz.done(); onLogged();
    } catch (e) {
      if (e instanceof ApiError && e.code === "second_factor_required") setCode((c) => c ?? "");
      else { setError(errorMessage(e)); shake(); }
    } finally { setBusy(false); }
  };
  const link = (label: string, path: string) => <Touch haptic="tap" onPress={() => Linking.openURL(`${SITE}${page(path)}`)} style={{ minHeight: 40, justifyContent: "center" }}><Text style={{ color: C.muted, textAlign: "center", fontSize: 15 }}>{label}</Text></Touch>;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      {/* On entre dans le même bureau que sur le site : la ville en haut, le formulaire en bas, sous le pouce. */}
      <Image source={require("../../assets/bureau-entree.webp")} style={{ position: "absolute", top: "-38%", left: 0, width: "100%", height: "100%" }} resizeMode="cover" />
      <LinearGradient colors={["rgba(10,10,11,0.45)", "rgba(10,10,11,0.10)", "rgba(10,10,11,0.55)", C.paper]} locations={[0, 0.1, 0.24, 0.36]} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: "flex-end", padding: 21, gap: 13 }}>
        <Rise><View style={{ marginBottom: 8 }}><LogoMark size={56} /></View><Text style={{ fontFamily: TITLE, fontSize: 38, lineHeight: 46, letterSpacing: -1.6, color: C.ink }}>{t("Bon retour")}</Text><Text style={{ color: C.muted, fontSize: 16, marginTop: 5 }}>{t("Connectez-vous à votre espace Veanio.")}</Text></Rise>
        <Rise i={1}><Animated.View style={[{ gap: 13, marginTop: 5 }, style]}>
          <TextInput style={s.input} placeholder={t("Email")} accessibilityLabel={t("Email")} autoCapitalize="none" autoComplete="email" keyboardType="email-address" returnKeyType="next" onSubmitEditing={() => pass.current?.focus()} value={email} onChangeText={setEmail} placeholderTextColor={C.subtle} />
          <View style={{ justifyContent: "center" }}><TextInput ref={pass} style={[s.input, { paddingRight: 52 }]} placeholder={t("Mot de passe")} accessibilityLabel={t("Mot de passe")} secureTextEntry={!show} autoCapitalize="none" autoComplete="password" returnKeyType="go" value={password} onChangeText={setPassword} onSubmitEditing={submit} placeholderTextColor={C.subtle} />
            <View style={{ position: "absolute", right: 4 }}><Touch accessibilityLabel={show ? t("Masquer le mot de passe") : t("Afficher le mot de passe")} onPress={() => setShow(!show)} style={s.round}>{show ? <EyeOff size={20} color={C.muted} /> : <Eye size={20} color={C.muted} />}</Touch></View></View>
          {code !== null && <TextInput style={s.input} placeholder={t("Code de vérification")} accessibilityLabel={t("Code de vérification")} autoFocus autoCapitalize="none" autoComplete="one-time-code" returnKeyType="go" value={code} onChangeText={setCode} onSubmitEditing={submit} placeholderTextColor={C.subtle} />}
          {!!error && <ErrorText>{error}</ErrorText>}
          <Button title={t("Se connecter")} onPress={submit} busy={busy} disabled={!email || !password} />
        </Animated.View></Rise>
        <Rise i={2}>{link(t("Mot de passe oublié ?"), "/mot-de-passe-oublie")}{link(t("Pas encore de compte ? Essai gratuit 14 jours"), "/inscription")}</Rise>
        <Rise i={3}><Touch onPress={onCards} haptic="tap" style={[s.row, { borderRadius: 18, backgroundColor: C.surface, boxShadow: SHADOW, minHeight: 72 }]}>
          <WalletCards size={24} color={C.signalStrong} strokeWidth={1.75} /><View style={{ flex: 1 }}><Text style={s.title}>{t("Mes cartes de fidélité")}</Text><Text style={s.sub}>{t("Vous êtes client : sans compte ni mot de passe")}</Text></View><ChevronRight size={18} color={C.subtle} /></Touch></Rise>
        <Rise i={4}><View style={{ flexDirection: "row", justifyContent: "center", gap: 8 }}>{([["fr", "Français"], ["pt", "Português"]] as const).map(([k, nom]) => { const on = langueActuelle() === k; return (
          <Touch key={k} haptic="tap" accessibilityState={{ selected: on }} onPress={() => choisirLangue(k)} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 13, borderRadius: 22, backgroundColor: on ? C.sunken : "transparent" }}><Text style={{ fontSize: 15, fontWeight: on ? "700" : "500", color: on ? C.ink : C.muted }}>{nom}</Text></Touch>); })}</View></Rise>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
