// Fidélité : scanner la carte du client (QR code ou numéro), valider le passage, remettre la récompense.
// Scanner n'ajoute jamais rien : seul le serveur crédite, et une demande renvoyée après une coupure ne compte qu'une fois.
import { CameraView, useCameraPermissions } from "expo-camera";
import { CircleCheck, Flashlight, FlashlightOff, Gift, RotateCcw, Stamp } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, Text, TextInput, useWindowDimensions, Vibration, View } from "react-native";
import { api, ApiError, errorMessage } from "../api";
import { LoyaltyCard, type CardInfo, type Program } from "../components/LoyaltyCard";
import { ScanFrame } from "../components/ScanFrame";
import { Button, Card, ErrorText, Loading, s } from "../components/ui";
import { C, euros } from "../theme";

type Op = { path: "earn" | "redeem"; body: Record<string, unknown> };
const requestId = () => `app-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export function Scanner({ onClose }: { onClose: () => void }) {
  const { width } = useWindowDimensions();
  const [perm, requestPerm] = useCameraPermissions();
  const [program, setProgram] = useState<Program | null>(null);
  const [card, setCard] = useState<CardInfo | null>(null);
  const [phase, setPhase] = useState<"scan" | "check" | "ok">("scan");
  const [number, setNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [torch, setTorch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [landing, setLanding] = useState(false);
  const [retry, setRetry] = useState<Op | null>(null);
  const locked = useRef(false);

  const loadProgram = useCallback(() => { setError(""); api<Program>("/loyalty/program").then(setProgram).catch((e) => setError(errorMessage(e))); }, []);
  useEffect(() => { loadProgram(); }, [loadProgram]);

  const open = async (value: string) => {
    if (locked.current || card || !value.trim()) return;
    locked.current = true; setError(""); setPhase("check");
    try {
      const c = await api<CardInfo>(`/loyalty/scan?c=${encodeURIComponent(value.trim())}`);
      setPhase("ok"); Vibration.vibrate(35);
      setTimeout(() => { setCard(c); setTorch(false); }, 420);
    } catch (e) { setError(errorMessage(e)); setPhase("scan"); setTimeout(() => { locked.current = false; }, 1500); }
  };

  const run = async (op: Op) => {
    if (!card || !program) return;
    setBusy(true); setError(""); setRetry(null);
    try {
      const r = await api<CardInfo & { credited_cents?: number }>(`/loyalty/cards/${card.id}/${op.path}`, { method: "POST", body: op.body });
      const earned = op.path === "earn", stamps = program.mode === "tampons";
      setLanding(earned && stamps); setCard(r); Vibration.vibrate(earned ? [0, 25, 60, 35] : 30);
      setDone(earned ? (stamps ? `Tampon ajouté : ${r.stamps} / ${program.stamps_goal}` : `${euros(r.credited_cents ?? 0)} ajoutés à la cagnotte`) : stamps ? `Récompense remise : ${program.reward_label}` : "Cagnotte utilisée");
    } catch (e) {
      if (e instanceof ApiError && e.code === "recent_credit") {
        Alert.alert("Créditer une seconde fois ?", "Cette carte vient d'être créditée il y a moins d'une minute.", [{ text: "Non", style: "cancel" }, { text: "Oui, créditer encore", onPress: () => run({ ...op, body: { ...op.body, confirm: true } }) }]);
      } else if (e instanceof ApiError && (e.status === 0 || e.status >= 500)) setRetry(op);
      else setError(errorMessage(e));
    } finally { setBusy(false); }
  };
  const cents = Math.round(parseFloat(amount.replace(/\s/g, "").replace(",", ".")) * 100);
  const earn = () => {
    if (program?.mode === "cagnotte" && !(cents > 0)) { setError("Indiquez le montant de l'achat."); return; }
    run({ path: "earn", body: { request_id: requestId(), ...(program?.mode === "cagnotte" ? { amount_cents: cents } : {}) } });
  };
  const redeem = () => {
    if (!card || !program) return;
    const stamps = program.mode === "tampons";
    Alert.alert(stamps ? "Remettre la récompense ?" : "Utiliser la cagnotte ?", stamps ? `${program.reward_label} pour ${card.first_name} : ${program.stamps_goal} tampons seront retirés.` : `${euros(card.balance_cents)} seront déduits de la carte de ${card.first_name}.`,
      [{ text: "Annuler", style: "cancel" }, { text: "Confirmer", onPress: () => run({ path: "redeem", body: { request_id: requestId() } }) }]);
  };
  const reset = () => { setCard(null); setAmount(""); setNumber(""); setDone(""); setError(""); setRetry(null); setLanding(false); setPhase("scan"); locked.current = false; };
  const canRedeem = !!card && !!program && (program.mode === "tampons" ? card.stamps >= program.stamps_goal : card.balance_cents > 0);

  if (!program) return error ? <View style={{ padding: 16, gap: 12 }}><ErrorText>{error}</ErrorText><Button title="Réessayer" onPress={loadProgram} /></View> : <Loading />;
  if (!program.enabled) return (
    <View style={{ padding: 16, gap: 12 }}>
      <Text style={s.title}>Votre carte de fidélité n&apos;est pas encore publiée.</Text>
      <Text style={s.sub}>Créez-la dans Menu › Fidélité › Ma carte, puis publiez-la.</Text>
      <Button title="Fermer" variant="secondary" onPress={onClose} />
    </View>
  );

  if (card) {
    const W = Math.min(width - 32, 420);
    return (
      <ScrollView contentContainerStyle={{ padding: 16, gap: 18 }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: "center" }}><LoyaltyCard program={program} card={card} landing={landing} width={W} /></View>
        <View accessibilityLiveRegion="polite" style={{ gap: 4 }}>
          <Text style={{ fontSize: 20, fontWeight: "700", color: C.ink }}>{card.first_name} {card.last_name}</Text>
          <Text style={{ fontSize: 14, color: C.muted }}>{card.visits} passage{card.visits > 1 ? "s" : ""}</Text>
        </View>
        {!!done && <View style={{ flexDirection: "row", gap: 10, alignItems: "center", backgroundColor: "#e8f3ec", borderRadius: 12, padding: 14 }}><CircleCheck size={22} color={C.good} /><Text style={{ color: C.good, fontWeight: "700", fontSize: 16, flex: 1 }}>{done}</Text></View>}
        {!!error && <ErrorText>{error}</ErrorText>}
        {retry ? (
          <Card style={{ padding: 16, gap: 10 }}>
            <Text style={s.title}>Pas de réponse du serveur</Text>
            <Text style={{ color: C.muted }}>Réessayez sans risque : ce passage ne sera jamais compté deux fois.</Text>
            <Action title="Réessayer" Icon={RotateCcw} onPress={() => run(retry)} busy={busy} />
          </Card>
        ) : done ? <Action title="Scanner une autre carte" onPress={reset} /> : (
          <View style={{ gap: 12 }}>
            {program.mode === "cagnotte" && <View style={{ gap: 6 }}><Text style={{ fontSize: 14, fontWeight: "600", color: C.ink }}>Montant de l&apos;achat ({program.percent} % crédités)</Text>
              <TextInput style={[s.input, { height: 54, fontSize: 20 }]} keyboardType="decimal-pad" placeholder="45,00" value={amount} onChangeText={setAmount} placeholderTextColor={C.subtle} accessibilityLabel="Montant de l'achat en euros" /></View>}
            <Action title={program.mode === "cagnotte" ? (cents > 0 ? `Créditer ${euros(Math.floor(cents * program.percent / 100))}` : "Créditer la cagnotte") : "Ajouter un tampon"} Icon={Stamp} onPress={earn} busy={busy} />
          </View>
        )}
        {canRedeem && !retry && <Action secondary title={program.mode === "tampons" ? `Remettre : ${program.reward_label}` : `Utiliser la cagnotte (${euros(card.balance_cents)})`} Icon={Gift} onPress={redeem} busy={busy} />}
        {!done && !retry && <Button title="Annuler" variant="secondary" onPress={reset} />}
      </ScrollView>
    );
  }

  const side = Math.min(width - 32, 420), blocked = perm && !perm.granted;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
      {!perm ? <Loading /> : blocked ? (
        <Card style={{ padding: 16, gap: 12 }}>
          <Text style={s.title}>Autorisez l&apos;appareil photo pour scanner les cartes de vos clients.</Text>
          {perm.canAskAgain ? <Button title="Autoriser" onPress={requestPerm} /> : <><Text style={{ color: C.muted }}>L&apos;accès a été refusé. Activez « Appareil photo » dans les réglages de l&apos;application.</Text><Button title="Ouvrir les réglages" onPress={() => Linking.openSettings()} /></>}
        </Card>
      ) : (
        <>
          <View style={{ width: side, height: side, alignSelf: "center", borderRadius: 24, overflow: "hidden", backgroundColor: "#0b1220" }}>
            <CameraView style={{ flex: 1 }} facing="back" enableTorch={torch} barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={(r) => open(r.data)} />
            <ScanFrame state={phase} size={side * 0.72} />
            <Pressable onPress={() => setTorch(!torch)} accessibilityRole="button" accessibilityLabel={torch ? "Éteindre la lampe" : "Allumer la lampe"} style={{ position: "absolute", right: 12, top: 12, width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(0,0,0,.55)", alignItems: "center", justifyContent: "center" }}>
              {torch ? <FlashlightOff size={22} color="#fff" /> : <Flashlight size={22} color="#fff" />}</Pressable>
          </View>
          <Text accessibilityLiveRegion="polite" style={{ textAlign: "center", color: C.muted, fontSize: 15 }}>{phase === "check" ? "Vérification de la carte…" : phase === "ok" ? "Carte reconnue" : "Visez le QR code de la carte du client."}</Text>
        </>
      )}
      {!!error && <ErrorText>{error}</ErrorText>}
      <View style={{ gap: 6 }}>
        <Text style={{ fontSize: 14, fontWeight: "600", color: C.ink }}>Ou tapez le numéro de carte</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <TextInput style={[s.input, { flex: 1 }]} keyboardType="number-pad" placeholder="1234 5678" value={number} onChangeText={setNumber} placeholderTextColor={C.subtle} maxLength={11} accessibilityLabel="Numéro de carte" />
          <Button title="Ouvrir" variant="secondary" onPress={() => open(number)} disabled={!number.trim() || phase !== "scan"} />
        </View>
      </View>
    </ScrollView>
  );
}

function Action({ title, onPress, Icon, busy, secondary }: { title: string; onPress: () => void; Icon?: typeof Gift; busy?: boolean; secondary?: boolean }) {
  const fg = secondary ? C.ink : "#fff";
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 56, borderRadius: 14, flexDirection: "row", gap: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, paddingVertical: 8, backgroundColor: secondary ? C.surface : C.ink, borderWidth: secondary ? 1 : 0, borderColor: C.line, opacity: busy ? 0.55 : pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.985 : 1 }] })}>
      {Icon && <Icon size={21} color={fg} strokeWidth={2} />}
      <Text style={{ color: fg, fontSize: 17, fontWeight: "700", flexShrink: 1, textAlign: "center" }}>{busy ? "Un instant…" : title}</Text>
    </Pressable>
  );
}
