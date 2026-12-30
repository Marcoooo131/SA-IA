// Fidélité : scanner la carte du client (QR code ou numéro), valider le passage, remettre la récompense.
// Scanner n'ajoute jamais rien : seul le serveur crédite, et une demande renvoyée après une coupure ne compte qu'une fois.
import { CameraView, useCameraPermissions } from "expo-camera";
import { CircleCheck, Flashlight, FlashlightOff, Gift, RotateCcw, Stamp } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Linking, ScrollView, Text, TextInput, useWindowDimensions, Vibration, View } from "react-native";
import { api, ApiError, errorMessage } from "../api";
import { LoyaltyCard, type CardInfo, type Program } from "../components/LoyaltyCard";
import { HoldButton, Toggle } from "../components/gestes";
import { ScanFrame } from "../components/ScanFrame";
import { Button, Card, ErrorText, Loading, s } from "../components/ui";
import { C, euros } from "../theme";
import { t } from "../langue";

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
      setDone(earned ? (stamps ? t("Tampon ajouté : {0} / {1}", r.stamps, program.stamps_goal) : t("{0} ajoutés à la cagnotte", euros(r.credited_cents ?? 0))) : stamps ? t("Récompense remise : {0}", program.reward_label) : t("Cagnotte utilisée"));
    } catch (e) {
      if (e instanceof ApiError && e.code === "recent_credit") {
        Alert.alert(t("Créditer une seconde fois ?"), t("Cette carte vient d'être créditée il y a moins d'une minute."), [{ text: t("Non"), style: "cancel" }, { text: t("Oui, créditer encore"), onPress: () => run({ ...op, body: { ...op.body, confirm: true } }) }]);
      } else if (e instanceof ApiError && (e.status === 0 || e.status >= 500)) setRetry(op);
      else setError(errorMessage(e));
    } finally { setBusy(false); }
  };
  const cents = Math.round(parseFloat(amount.replace(/\s/g, "").replace(",", ".")) * 100);
  const earn = () => {
    if (program?.mode === "cagnotte" && !(cents > 0)) { setError(t("Indiquez le montant de l'achat.")); return; }
    run({ path: "earn", body: { request_id: requestId(), ...(program?.mode === "cagnotte" ? { amount_cents: cents } : {}) } });
  };
  const redeem = () => {
    if (!card || !program) return;
    const stamps = program.mode === "tampons";
    Alert.alert(stamps ? t("Remettre la récompense ?") : t("Utiliser la cagnotte ?"), stamps ? t("{0} pour {1} : {2} tampons seront retirés.", program.reward_label, card.first_name, program.stamps_goal) : t("{0} seront déduits de la carte de {1}.", euros(card.balance_cents), card.first_name),
      [{ text: t("Annuler"), style: "cancel" }, { text: t("Confirmer"), onPress: () => run({ path: "redeem", body: { request_id: requestId() } }) }]);
  };
  const reset = () => { setCard(null); setAmount(""); setNumber(""); setDone(""); setError(""); setRetry(null); setLanding(false); setPhase("scan"); locked.current = false; };
  const canRedeem = !!card && !!program && (program.mode === "tampons" ? card.stamps >= program.stamps_goal : card.balance_cents > 0);

  if (!program) return error ? <View style={{ padding: 21, gap: 13 }}><ErrorText>{error}</ErrorText><Button title={t("Réessayer")} onPress={loadProgram} /></View> : <Loading />;
  if (!program.enabled) return (
    <View style={{ padding: 21, gap: 13 }}>
      <Text style={s.title}>{t("Votre carte de fidélité n'est pas encore publiée.")}</Text>
      <Text style={s.sub}>{t("Créez-la dans Menu › Fidélité › Ma carte, puis publiez-la.")}</Text>
      <Button title={t("Fermer")} variant="secondary" onPress={onClose} />
    </View>
  );

  if (card) {
    const W = Math.min(width - 42, 420);
    return (
      <ScrollView contentContainerStyle={{ padding: 21, gap: 21 }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: "center" }}><LoyaltyCard program={program} card={card} landing={landing} width={W} /></View>
        <View accessibilityLiveRegion="polite" style={{ gap: 5 }}>
          <Text style={{ fontSize: 20, fontWeight: "700", color: C.ink }}>{card.first_name} {card.last_name}</Text>
          <Text style={{ fontSize: 14, color: C.muted }}>{t(card.visits > 1 ? "{0} passages" : "{0} passage", card.visits)}</Text>
        </View>
        {!!done && <View style={{ flexDirection: "row", gap: 8, alignItems: "center", backgroundColor: C.goodSoft, borderRadius: 12, padding: 13 }}><CircleCheck size={22} color={C.good} /><Text style={{ color: C.good, fontWeight: "700", fontSize: 16, flex: 1 }}>{done}</Text></View>}
        {!!error && <ErrorText>{error}</ErrorText>}
        {retry ? (
          <Card style={{ padding: 13, gap: 8 }}>
            <Text style={s.title}>{t("Pas de réponse du serveur")}</Text>
            <Text style={{ color: C.muted }}>{t("Réessayez sans risque : ce passage ne sera jamais compté deux fois.")}</Text>
            <Button big title={t("Réessayer")} Icon={RotateCcw} onPress={() => run(retry)} busy={busy} />
          </Card>
        ) : done ? <Button big title={t("Scanner une autre carte")} onPress={reset} /> : (
          <View style={{ gap: 13 }}>
            {program.mode === "cagnotte" && <View style={{ gap: 5 }}><Text style={{ fontSize: 14, fontWeight: "600", color: C.ink }}>{t("Montant de l'achat ({0} % crédités)", program.percent)}</Text>
              <TextInput style={[s.input, { height: 54, fontSize: 20 }]} keyboardType="decimal-pad" placeholder="45,00" value={amount} onChangeText={setAmount} placeholderTextColor={C.subtle} accessibilityLabel={t("Montant de l'achat en euros")} /></View>}
            <Button big title={program.mode === "cagnotte" ? (cents > 0 ? t("Créditer {0}", euros(Math.floor(cents * program.percent / 100))) : t("Créditer la cagnotte")) : t("Ajouter un tampon")} Icon={Stamp} onPress={earn} busy={busy} />
          </View>
        )}
        {canRedeem && !retry && <View style={{ gap: 8 }}><HoldButton big tone="ink" title={program.mode === "tampons" ? t("Remettre : {0}", program.reward_label) : t("Utiliser la cagnotte ({0})", euros(card.balance_cents))} Icon={Gift} ask={redeem} onConfirm={() => run({ path: "redeem", body: { request_id: requestId() } })} busy={busy} />
          <Text style={{ textAlign: "center", fontSize: 14, color: C.muted }}>{program.mode === "tampons" ? t("Restez appuyé : {0} tampons seront retirés.", program.stamps_goal) : t("Restez appuyé : la cagnotte sera déduite de la carte.")}</Text></View>}
        {!done && !retry && <Button title={t("Annuler")} variant="secondary" onPress={reset} />}
      </ScrollView>
    );
  }

  const side = Math.min(width - 42, 420), blocked = perm && !perm.granted;
  return (
    <ScrollView contentContainerStyle={{ padding: 21, gap: 13 }} keyboardShouldPersistTaps="handled">
      {!perm ? <Loading /> : blocked ? (
        <Card style={{ padding: 13, gap: 13 }}>
          <Text style={s.title}>{t("Autorisez l'appareil photo pour scanner les cartes de vos clients.")}</Text>
          {perm.canAskAgain ? <Button title={t("Autoriser")} onPress={requestPerm} /> : <><Text style={{ color: C.muted }}>{t("L'accès a été refusé. Activez « Appareil photo » dans les réglages de l'application.")}</Text><Button title={t("Ouvrir les réglages")} onPress={() => Linking.openSettings()} /></>}
        </Card>
      ) : (
        <>
          <View style={{ width: side, height: side, alignSelf: "center", borderRadius: 24, overflow: "hidden", backgroundColor: "#050506" }}>
            <CameraView style={{ flex: 1 }} facing="back" enableTorch={torch} barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={(r) => open(r.data)} />
            <ScanFrame state={phase} size={side * 0.72} />
            <View style={{ position: "absolute", right: 12, top: 12 }}><Toggle on={torch} onChange={setTorch} label={t("Lampe")} Icon={torch ? Flashlight : FlashlightOff} /></View>
          </View>
          <Text accessibilityLiveRegion="polite" style={{ textAlign: "center", color: C.muted, fontSize: 15 }}>{phase === "check" ? t("Vérification de la carte…") : phase === "ok" ? t("Carte reconnue") : t("Visez le QR code de la carte du client.")}</Text>
        </>
      )}
      {!!error && <ErrorText>{error}</ErrorText>}
      <View style={{ gap: 5 }}>
        <Text style={{ fontSize: 14, fontWeight: "600", color: C.ink }}>{t("Ou tapez le numéro de carte")}</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <TextInput style={[s.input, { flex: 1 }]} keyboardType="number-pad" placeholder="1234 5678" value={number} onChangeText={setNumber} placeholderTextColor={C.subtle} maxLength={11} accessibilityLabel={t("Numéro de carte")} />
          <Button title={t("Ouvrir")} variant="secondary" onPress={() => open(number)} disabled={!number.trim() || phase !== "scan"} />
        </View>
      </View>
    </ScrollView>
  );
}
