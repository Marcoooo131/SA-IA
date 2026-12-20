// Fidélité : scanner la carte du client (QR code), puis ajouter la visite (cagnotte : montant du ticket).
import { CameraView, useCameraPermissions } from "expo-camera";
import { CircleCheck } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { api, errorMessage } from "../api";
import { Button, Card, ErrorText, Loading, s } from "../components/ui";
import { C, euros } from "../theme";

type Program = { enabled: boolean; mode: "cagnotte" | "tampons"; percent: number; stamps_goal: number; reward_label: string };
type CardInfo = { id: string; first_name: string; last_name: string | null; balance_cents: number; stamps: number; visits: number };

export function Scanner({ onClose }: { onClose: () => void }) {
  const [perm, requestPerm] = useCameraPermissions();
  const [program, setProgram] = useState<Program | null>(null);
  const [card, setCard] = useState<CardInfo | null>(null);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const scanning = useRef(false);

  useEffect(() => { api<Program>("/loyalty/program").then(setProgram).catch((e) => setError(errorMessage(e))); }, []);

  const onScan = async (data: string) => {
    if (scanning.current || card) return;
    scanning.current = true; setError("");
    try { setCard(await api<CardInfo>(`/loyalty/scan?c=${encodeURIComponent(data)}`)); }
    catch (e) { setError(errorMessage(e)); setTimeout(() => { scanning.current = false; }, 1500); }
  };

  const earn = async () => {
    if (!card || !program) return;
    const cents = Math.round(parseFloat(amount.replace(",", ".")) * 100);
    if (program.mode === "cagnotte" && !(cents > 0)) { setError("Indiquez le montant du ticket."); return; }
    setBusy(true); setError("");
    try {
      const r = await api<CardInfo & { credited_cents?: number }>(`/loyalty/cards/${card.id}/earn`, { method: "POST", body: program.mode === "cagnotte" ? { amount_cents: cents } : {} });
      setCard(r);
      setDone(program.mode === "cagnotte" ? `${euros(r.credited_cents ?? 0)} ajoutés. Cagnotte : ${euros(r.balance_cents)}.` : `Tampon ajouté : ${r.stamps}/${program.stamps_goal}.`);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  const redeem = async () => {
    if (!card) return;
    setBusy(true); setError("");
    try {
      const r = await api<CardInfo>(`/loyalty/cards/${card.id}/redeem`, { method: "POST", body: {} });
      setCard(r);
      setDone(program?.mode === "tampons" ? `Récompense utilisée : ${program.reward_label}.` : "Cagnotte utilisée.");
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  const canRedeem = !!card && !!program && (program.mode === "tampons" ? card.stamps >= program.stamps_goal : card.balance_cents > 0);

  const reset = () => { setCard(null); setAmount(""); setDone(""); setError(""); scanning.current = false; };

  if (program && !program.enabled) {
    return <View style={{ padding: 16, gap: 12 }}><Text style={s.title}>Le programme de fidélité n&apos;est pas activé.</Text><Text style={s.sub}>Activez-le dans Menu › Fidélité.</Text><Button title="Fermer" variant="secondary" onPress={onClose} /></View>;
  }
  if (!perm) return <Loading />;
  if (!perm.granted) {
    return (
      <View style={{ padding: 16, gap: 12 }}>
        <Text style={s.title}>Autorisez l&apos;appareil photo pour scanner les cartes de fidélité.</Text>
        <Button title="Autoriser" onPress={requestPerm} />
        <Button title="Fermer" variant="secondary" onPress={onClose} />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
      {!card ? (
        <>
          <View style={{ height: 340, borderRadius: 18, overflow: "hidden", backgroundColor: "#000" }}>
            <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={(r) => onScan(r.data)} />
          </View>
          <Text style={{ textAlign: "center", color: C.muted }}>Visez le QR code de la carte de fidélité du client.</Text>
        </>
      ) : (
        <Card style={{ padding: 16, gap: 12 }}>
          <Text style={{ fontSize: 20, fontWeight: "700", color: C.ink }}>{card.first_name} {card.last_name}</Text>
          <Text style={s.sub}>{program?.mode === "tampons" ? `${card.stamps}/${program.stamps_goal} tampons` : `Cagnotte : ${euros(card.balance_cents)}`} · {card.visits} visite{card.visits > 1 ? "s" : ""}</Text>
          {done ? (
            <>
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}><CircleCheck size={20} color={C.good} /><Text style={{ color: C.good, fontWeight: "700", fontSize: 16, flex: 1 }}>{done}</Text></View>
              <Button title="Scanner une autre carte" onPress={reset} />
            </>
          ) : (
            <>
              {program?.mode === "cagnotte" && (
                <TextInput style={s.input} keyboardType="decimal-pad" placeholder="Montant du ticket (€)" value={amount} onChangeText={setAmount} placeholderTextColor={C.subtle} />
              )}
              <Button title={busy ? "Ajout…" : program?.mode === "cagnotte" ? "Créditer la cagnotte" : "Ajouter un tampon"} onPress={earn} disabled={busy} />
              {canRedeem && <Button title={program?.mode === "tampons" ? `Utiliser la récompense (${program.reward_label})` : `Utiliser la cagnotte (${euros(card.balance_cents)})`} variant="secondary" onPress={redeem} disabled={busy} />}
              <Button title="Annuler" variant="secondary" onPress={reset} />
            </>
          )}
        </Card>
      )}
      {!!error && <ErrorText>{error}</ErrorText>}
    </ScrollView>
  );
}
