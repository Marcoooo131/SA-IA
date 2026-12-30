// Réponse automatique : historique des appels et diagnostic du téléphone.
import { Check, CircleAlert, FileText, MessageSquare, Phone, PhoneMissed, PhoneOff, TriangleAlert, UserPlus } from "lucide-react-native";
import { useState } from "react";
import { Alert, Linking, Text, TextInput, View } from "react-native";
import { api, errorMessage } from "../api";
import { outcome, VeanioCalls, whyNot, type Call, type Check as Point, type PhoneState } from "../calls";
import { ago, C, fmtDate, fmtTime } from "../theme";
import { Drop } from "./gestes";
import { Button, Card, Divider, Empty, LinkText, Loading, Rise, Section, Sheet, Touch, s, useToast } from "./ui";
import { t } from "../langue";

const TONE = { good: [C.good, C.goodSoft], bad: [C.danger, C.dangerSoft], warn: [C.signalStrong, C.signalSoft], neutral: [C.muted, C.sunken] } as const;
const Tag = ({ label, tone }: { label: string; tone: keyof typeof TONE }) => <View style={{ alignSelf: "flex-start", borderRadius: 13, paddingVertical: 3, paddingHorizontal: 8, backgroundColor: TONE[tone][1] }}><Text style={{ color: TONE[tone][0], fontSize: 13, fontWeight: "700" }}>{label}</Text></View>;

export function ReplyHistory({ calls, reload, open, onSettings }: { calls: Call[] | null; reload: () => Promise<void>; open: (path: string, title?: string) => void; onSettings?: (part: string) => void }) {
  const [pick, setPick] = useState<Call | null>(null), [add, setAdd] = useState<Call | null>(null);
  if (!calls) return <Loading rows={5} />;
  if (!calls.length) return <Empty>{t("Vos appels manqués et les SMS envoyés apparaîtront ici.")}</Empty>;
  return (
    <>
      <Card>{calls.map((c, i) => { const o = outcome(c), why = whyNot(c), Icon = c.kind === "rejected" ? PhoneOff : PhoneMissed; return (
        <View key={c.call_id}>{i > 0 && <Divider />}
          <Touch haptic="tap" depth={0.98} onPress={() => setPick(c)} accessibilityLabel={`${c.client_name ?? c.number_display}, ${o.label}${why ? `. ${why.short}` : ""}`} style={[s.row, { minHeight: 76, gap: 13 }]}>
            <View style={[s.round, { width: 40, height: 40, backgroundColor: C.sunken }]}><Icon size={19} color={C.ink} strokeWidth={1.9} /></View>
            <View style={{ flex: 1, gap: 5 }}><View style={{ flexDirection: "row", gap: 8, alignItems: "baseline" }}><Text style={[s.title, { flex: 1 }]} numberOfLines={1}>{c.client_name ?? c.number_display}</Text><Text style={{ fontSize: 13, color: C.subtle }}>{ago(c.started_at)}</Text></View><Tag {...o} />{why && <Text style={{ color: C.muted, fontSize: 14, lineHeight: 20 }}>{why.short}</Text>}</View></Touch>
        </View>); })}</Card>
      {pick && <CallSheet call={pick} onClose={() => setPick(null)} onAdd={() => { setPick(null); setAdd(pick); }} reload={reload} open={open} onSettings={onSettings} />}
      {add && <NewClient call={add} onClose={() => setAdd(null)} reload={reload} />}
    </>
  );
}

/** Un appelant inconnu devient un client seulement si le professionnel le demande. En haut de l'écran : le clavier ne cache rien. */
function NewClient({ call: c, onClose, reload }: { call: Call; onClose: () => void; reload: () => Promise<void> }) {
  const toast = useToast(), [name, setName] = useState(""), [busy, setBusy] = useState(false);
  // Un numéro déjà connu ouvre sa fiche au lieu d'en créer une seconde : la vérification est faite par le serveur.
  const create = async (leave: () => void) => {
    const [first, ...rest] = name.trim().split(/\s+/);
    setBusy(true);
    try { const r = await api<{ existing: boolean }>(`/inbox/a-${c.recovery_id}/client`, { method: "POST", body: { first_name: first, last_name: rest.join(" ") || null } }); toast(r.existing ? t("Ce client avait déjà une fiche") : t("Fiche client créée")); await reload(); leave(); }
    catch (e) { toast(errorMessage(e), true); }
    setBusy(false);
  };
  return (
    <Drop title={t("Nouveau client")} subtitle={c.number_display} onClose={onClose}>{(leave) => <>
      <TextInput autoFocus value={name} onChangeText={setName} placeholder={t("Prénom et nom")} placeholderTextColor={C.subtle} accessibilityLabel={t("Prénom et nom du client")} autoCapitalize="words" returnKeyType="done" onSubmitEditing={() => { if (name.trim()) create(leave); }} style={s.input} />
      <Button title={t("Enregistrer le client")} onPress={() => create(leave)} busy={busy} disabled={!name.trim()} />
    </>}</Drop>
  );
}

function CallSheet({ call: c, onClose, onAdd, reload, open, onSettings }: { call: Call; onClose: () => void; onAdd: () => void; reload: () => Promise<void>; open: (path: string, title?: string) => void; onSettings?: (part: string) => void }) {
  const toast = useToast(), o = outcome(c), no = whyNot(c);
  const todo = c.phone_status === "prepared" || c.phone_status === "failed" || c.phone_status === "unknown";
  const why = c.decision === "pending" && c.deferred_until ? t("Appel reçu hors horaires : le SMS partira {0} à {1}.", fmtDate(c.deferred_until), fmtTime(c.deferred_until)) : c.decision === "not_sent" ? no && `${no.short}.` : c.phone_error ?? c.sms_error, say = why && t(why);
  const act = async (run: () => Promise<unknown>, done: string) => { try { await run(); toast(done); await reload(); onClose(); } catch (e) { toast(errorMessage(e), true); } };
  const stop = () => Alert.alert(t("Ne plus envoyer de SMS ?"), t("{0} ne recevra plus aucun SMS de votre part, y compris les rappels de rendez-vous.", c.client_name ?? c.number_display), [{ text: t("Annuler"), style: "cancel" }, { text: t("Ne plus envoyer"), style: "destructive", onPress: () => act(() => api("/missed-calls/exclusions", { method: "POST", body: { number: c.number_tel, kind: "opt_out", label: t("Demandé par la personne") } }), t("C'est noté : plus de SMS à ce numéro")) }]);
  return (
    <Sheet title={c.client_name ?? c.number_display} subtitle={t("{0} {1} à {2}", c.kind === "rejected" ? t("Appel refusé") : t("Appel manqué"), fmtDate(c.started_at), fmtTime(c.started_at))} onClose={onClose}>
      <View style={{ gap: 8 }}><Tag {...o} />{!!say && <Text style={{ color: C.muted, fontSize: 15, lineHeight: 22 }}>{say}</Text>}
        {no?.setting && onSettings && <Touch haptic="tap" onPress={() => { onClose(); onSettings(no.setting!); }} style={{ alignSelf: "flex-start", minHeight: 44, justifyContent: "center" }}><Text style={{ color: C.signalStrong, fontWeight: "700", fontSize: 15 }}>{t("Changer dans « {0} »", t(no.setting))}</Text></Touch>}</View>
      {!!c.sms_body && c.decision === "sent" && <View style={{ alignSelf: "flex-start", backgroundColor: C.sunken, borderRadius: 18, borderBottomLeftRadius: 5, padding: 13 }}><Text selectable style={{ fontSize: 16, lineHeight: 23, color: C.ink }}>{c.sms_body}</Text></View>}
      {c.number_tel && <View style={{ gap: 8 }}>
        <Button title={t("Rappeler")} Icon={Phone} onPress={() => Linking.openURL(`tel:${c.number_tel}`)} />
        {todo && c.sms_body && <Button title={t("Envoyer moi-même ce SMS")} variant="secondary" Icon={MessageSquare} onPress={() => { VeanioCalls?.compose(c.number_tel!, c.sms_body!); }} />}
        {c.client_key ? <Button title={t("Ouvrir la fiche client")} variant="secondary" Icon={FileText} onPress={() => { onClose(); open(`/app/clients?q=${encodeURIComponent(c.number_tel!)}`, c.client_name ?? t("Client")); }} />
          : c.recovery_id && <Button title={t("Créer la fiche client")} variant="secondary" Icon={UserPlus} onPress={onAdd} />}
      </View>}
      {c.number_tel && <View style={{ alignItems: "center", paddingVertical: 8 }}><LinkText title={t("Ne plus lui envoyer de SMS")} onPress={stop} /></View>}
    </Sheet>
  );
}

const SMS: Record<string, string> = { sent: "Envoyé", delivered: "Remis", prepared: "Préparé, à envoyer", failed: "Non parti", unknown: "Envoi non confirmé", retry: "Nouvel essai prévu" };

export function ReplyCheck({ phone, list, onFix, onRetry }: { phone: PhoneState; list: Point[]; onFix: (what: string) => void; onRetry: () => void }) {
  const fact = (title: string, value: string, sub?: string | null) => <View style={[s.row, { minHeight: 60 }]}><View style={{ flex: 1 }}><Text style={s.sub}>{title}</Text><Text style={[s.title, { marginTop: 2 }]}>{value}</Text>{!!sub && <Text style={[s.sub, { lineHeight: 18 }]}>{sub}</Text>}</View></View>;
  const when = (e: { at: number } | null) => (e ? ago(new Date(e.at).toISOString()) : "");
  const { lastCall: call, lastSms: sms, lastError: err } = phone;
  return (
    <View style={{ gap: 34 }}>
      <Section title={t("État du téléphone")}>
        <Card>{list.map((c, i) => { const [ink, soft] = TONE[c.tone], Icon = c.tone === "good" ? Check : c.tone === "bad" ? CircleAlert : TriangleAlert; return (
          <Rise key={c.key} i={i}>{i > 0 && <Divider />}
            <View style={[s.row, { alignItems: "flex-start", gap: 13 }]}><View accessibilityLabel={c.tone === "good" ? t("En ordre") : c.tone === "bad" ? t("À régler") : t("À vérifier")} style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: soft, alignItems: "center", justifyContent: "center" }}><Icon size={16} color={ink} strokeWidth={2.6} /></View>
              <View style={{ flex: 1, gap: 2 }}><Text style={s.title}>{c.title}</Text><Text style={{ color: C.muted, fontSize: 14, lineHeight: 20 }}>{c.text}</Text>
                {c.fix && <Touch haptic="tap" onPress={() => onFix(c.fix!)} style={{ alignSelf: "flex-start", minHeight: 44, justifyContent: "center" }}><Text style={{ color: C.signalStrong, fontWeight: "700", fontSize: 15 }}>{c.fixLabel}</Text></Touch>}</View></View></Rise>); })}</Card>
      </Section>
      <Section title={t("Activité")}>
        <Card>
          {fact(t("Dernier appel détecté"), call ? `${t(call.number ?? "Numéro inconnu")}, ${when({ at: call.call ?? call.at })}` : t("Aucun pour l'instant"), call?.outcome ? t(call.outcome) : null)}<Divider />
          {fact(t("Dernier SMS"), sms ? `${t(SMS[sms.status ?? ""] ?? "En cours")}, ${when(sms)}` : t("Aucun pour l'instant"), sms ? [sms.number, sms.error].filter((x): x is string => !!x).map((x) => t(x)).join(". ") : null)}<Divider />
          {fact(t("Dernière erreur"), err ? t(err.text ?? "Erreur inconnue") : t("Aucune"), when(err))}
          {phone.waiting > 0 && <><Divider />{fact(t("En attente"), phone.waiting === 1 ? t("1 appel en cours de traitement") : t("{0} appels en cours de traitement", phone.waiting))}</>}
        </Card>
        <Button title={t("Vérifier maintenant")} variant="secondary" onPress={onRetry} />
        {!!phone.checkedAt && <Text style={{ color: C.subtle, fontSize: 13, textAlign: "center" }}>{t("Journal d'appels lu {0}", ago(new Date(phone.checkedAt).toISOString()))}</Text>}
      </Section>
    </View>
  );
}
