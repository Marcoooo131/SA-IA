// Réponse automatique aux appels manqués : activer, écrire son message, choisir quand et à qui répondre, suivre et vérifier.
import { LinearGradient } from "expo-linear-gradient";
import { ArrowRight, BookUser, CalendarClock, Clock, MessageSquareText, PhoneMissed, Send, ShieldCheck, Smartphone, UserRoundCheck, UserRoundSearch, type LucideIcon } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Alert, AppState, Keyboard, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeOut } from "react-native-reanimated";
import { api, ApiError, errorMessage, SITE, type Me } from "../api";
import { askContacts, askPermissions, checks, DAYS, hhmm, hour, HOURS, saveReply, VARIABLES, VeanioCalls, type Call, type Choice, type Linked, type PhoneState, type Preview, type ReplyConfig, type ReplySettings } from "../calls";
import { ReplyCheck, ReplyHistory } from "../components/AutoReply";
import { Drop, Toggle } from "../components/gestes";
import { Button, Card, Divider, ErrorText, LinkText, Loading, Pills, Rise, Section, Sheet, Touch, s, useToast } from "../components/ui";
import { buzz, C, SHADOW, TITLE } from "../theme";
import { langueActuelle, t } from "../langue";

type Tab = "reglages" | "historique" | "verifier";
const TABS: [Tab, string][] = [["reglages", "Réglages"], ["historique", "Historique"], ["verifier", "Diagnostic"]];
const OFF = C.lineStrong;   // interrupteur éteint sur fond clair

type Field = ComponentRef<typeof TextInput>;

export function AutoReply({ me, open }: { me: Me; open: (path: string, title?: string) => void }) {
  const toast = useToast(), boss = me.role === "owner" || me.role === "admin";
  const [tab, setTab] = useState<Tab>("reglages");
  const [phone, setPhone] = useState<PhoneState | null>(null);
  const [linked, setLinked] = useState<Linked | null>(null);
  const [saved, setSaved] = useState<ReplySettings | null>(null);
  const [cfg, setCfg] = useState<ReplyConfig | null>(null);
  const [calls, setCalls] = useState<Call[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "on" | "save">("");
  const [sheet, setSheet] = useState<"" | "consent" | "blocked" | "test">("");
  const [refreshing, setRefreshing] = useState(false);
  const page = useRef<ComponentRef<typeof ScrollView>>(null), area = useRef<ComponentRef<typeof View>>(null), down = useRef(0);
  // Le message se remonte en haut de la page quand le clavier s'ouvre : on voit tout ce qu'on écrit.
  const showField = useCallback((field: Field | null) => {
    const move = () => setTimeout(() => area.current?.measureInWindow((_x, top) => field?.measureInWindow((_y, y) => page.current?.scrollTo({ y: down.current + y - top - 8 }))), 120);
    if (Keyboard.isVisible()) { move(); return; }
    const once = Keyboard.addListener("keyboardDidShow", () => { once.remove(); move(); });
    setTimeout(() => once.remove(), 1500);
  }, []);

  // Depuis un appel de l'historique : les réglages s'ouvrent sur la partie qui a décidé de ne pas envoyer.
  const parts = useRef<Record<string, ComponentRef<typeof View> | null>>({});
  const part = (name: string) => ({ collapsable: false, ref: (v: ComponentRef<typeof View> | null) => { parts.current[name] = v; } });
  const showPart = (name: string) => {
    setTab("reglages");
    setTimeout(() => area.current?.measureInWindow((_x, top) => parts.current[name]?.measureInWindow((_y, y) => page.current?.scrollTo({ y: down.current + y - top - 13 }))), 350);
  };

  const look = useCallback(async () => { const p = await VeanioCalls?.getState(); if (p) setPhone(p); return p ?? null; }, []);
  const loadCalls = useCallback(() => api<Call[]>("/missed-calls/calls?limit_=100").then((r) => setCalls(r.filter((c) => !c.is_test))), []);
  const adopt = useCallback((r: ReplySettings) => {
    // Première fois : le message proposé par Veanio, sans rien changer à un réglage déjà fait sur le site.
    const c = { ...r.config, send_start: hhmm(r.config.send_start), send_end: hhmm(r.config.send_end), ...(r.configured ? {} : { tone: "personnalise", custom_text: r.phone_default_text, max_per_day: 50 }) };
    setSaved({ ...r, config: c }); setCfg(c);
  }, []);
  const load = useCallback(async () => {
    try {
      const p = await look();
      const [st, li] = await Promise.all([api<ReplySettings>("/missed-calls/settings"), api<Linked>(`/missed-calls/phone${p ? `?install_id=${p.installId}` : ""}`), loadCalls()]);
      adopt(st); setLinked(li); setError("");
      // Réglage changé sur le site depuis la dernière ouverture : le téléphone s'aligne.
      if (p?.connected && li.device?.this_phone && li.device.status === "active" && p.enabled !== st.enabled) await VeanioCalls?.configure(st.enabled, st.config.rejected_calls === "send").then(setPhone);
    } catch (e) { setError(errorMessage(e)); }
  }, [adopt, look, loadCalls]);
  useEffect(() => { load(); }, [load]);
  // Un appel vient d'être traité, ou l'on revient des paramètres du téléphone : l'écran suit.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { clearTimeout(t); t = setTimeout(() => { look(); loadCalls().catch(() => {}); }, 400); };
    const a = VeanioCalls?.addListener("onChange", refresh), b = AppState.addEventListener("change", (st) => { if (st === "active") refresh(); });
    return () => { clearTimeout(t); a?.remove(); b.remove(); };
  }, [look, loadCalls]);

  const here = !!linked?.device?.this_phone && !!phone?.connected, paused = linked?.device?.status === "paused", on = !!saved?.enabled && here && !paused;
  const dirty = !!cfg && !!saved && JSON.stringify(cfg) !== JSON.stringify(saved.config);
  const list = useMemo(() => (phone ? checks(phone, linked) : []), [phone, linked]);
  const urgent = list.filter((c) => c.tone === "bad" || (c.tone === "warn" && c.key !== "notif"));

  const activate = async (replace = false): Promise<void> => {
    if (!phone || !cfg || !linked || !VeanioCalls) return;
    setBusy("on");
    try {
      const r = await api<{ token: string }>("/missed-calls/phone/connect", { method: "POST", body: { install_id: phone.installId, label: phone.label, android_sdk: phone.sdk, consent_version: linked.consent_version, accept: true, replace } });
      const st = await saveReply(true, cfg);
      setPhone(await VeanioCalls.connect(SITE, r.token, cfg.rejected_calls === "send"));
      adopt(st); setLinked(await api<Linked>(`/missed-calls/phone?install_id=${phone.installId}`));
      buzz.done(); toast(t("Réponse automatique activée"));
      if (!phone.batteryFree) VeanioCalls.openSettings("battery").catch(() => {});
    } catch (e) {
      if (e instanceof ApiError && e.code === "other_phone") Alert.alert(t("Déjà en service"), e.message, [{ text: t("Annuler"), style: "cancel" }, { text: t("Remplacer"), onPress: () => { activate(true); } }]);
      else toast(errorMessage(e), true);
    } finally { setBusy(""); }
  };
  const accept = async () => {
    setSheet("");
    const stuck = await askPermissions(), p = await look();
    if (!p) return;
    if (!p.permissions.callLog || !p.permissions.phoneState) { if (stuck) setSheet("blocked"); else toast(t("Sans accès aux appels, Veanio ne peut pas répondre à votre place"), true); return; }
    await activate();
    if (!p.permissions.sms) setSheet("blocked");
  };
  const toggle = async (want: boolean) => {
    if (!phone || !cfg || !saved) return;
    if (want && (!here || !phone.permissions.callLog || !phone.permissions.phoneState)) { setSheet("consent"); return; }
    if (want && paused) { await activate(); return; }      // mise en pause depuis le site : on relie de nouveau ce téléphone
    setBusy("on"); setSaved({ ...saved, enabled: want });
    try { const st = await saveReply(want, saved.config); setSaved((x) => x && { ...x, enabled: st.enabled }); setPhone((await VeanioCalls?.configure(want, saved.config.rejected_calls === "send")) ?? phone); toast(want ? t("Réponse automatique activée") : t("Réponse automatique en pause")); }
    catch (e) { setSaved({ ...saved, enabled: !want }); toast(errorMessage(e), true); }
    setBusy("");
  };
  const save = async () => {
    if (!cfg || !saved) return;
    setBusy("save");
    try { adopt(await saveReply(saved.enabled, cfg)); if (here) setPhone((await VeanioCalls?.configure(saved.enabled, cfg.rejected_calls === "send")) ?? phone); toast(t("Réglages enregistrés")); }
    catch (e) { toast(errorMessage(e), true); }
    setBusy("");
  };
  const fix = useCallback(async (what: string) => {
    if (what === "permissions") { const stuck = await askPermissions(), p = await look(); if (p && (stuck || !p.permissions.sms || !p.permissions.callLog)) setSheet("blocked"); }
    else if (what === "contacts") { if (await askContacts()) VeanioCalls?.openSettings("app"); await look(); }
    else VeanioCalls?.openSettings(what as "app");
  }, [look]);

  if (error && !saved) return <View style={{ padding: 21, gap: 13 }}><ErrorText>{error}</ErrorText><Button title={t("Réessayer")} onPress={load} /></View>;
  if (!VeanioCalls || (phone && !phone.supported) || linked?.available === false || linked?.other === "forward") return <Elsewhere reason={linked?.other === "forward" ? "forward" : linked?.available === false && phone?.supported ? "soon" : "device"} open={open} />;
  if (!phone || !cfg || !saved || !linked) return <View style={{ padding: 21 }}><Loading rows={5} /></View>;
  const set = (patch: Partial<ReplyConfig>) => setCfg({ ...cfg, ...patch });

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
      <View ref={area} collapsable={false} style={{ flex: 1 }}><ScrollView ref={page} onScroll={(e) => { down.current = e.nativeEvent.contentOffset.y; }} scrollEventThrottle={16} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 21, paddingTop: 8, paddingBottom: dirty ? 110 : 34, gap: 21 }}
        refreshControl={<RefreshControl refreshing={refreshing} colors={[C.signal]} tintColor={C.signal} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        <Hero on={on} busy={busy === "on"} mode={phone.mode} urgent={on ? urgent.length : 0} onChange={boss ? toggle : undefined} onFix={() => setTab("verifier")} />
        {!boss && <Text style={{ color: C.muted, lineHeight: 21 }}>{t("Seul le responsable de l'entreprise peut modifier ces réglages.")}</Text>}
        <Pills items={TABS.map(([k, l]) => [k, t(l)] as [Tab, string])} value={tab} onChange={setTab} />
        {tab === "reglages" && <View pointerEvents={boss ? "auto" : "none"} style={{ gap: 34, opacity: boss ? 1 : 0.6 }}>
          <Message cfg={cfg} set={set} templates={saved.templates} standard={saved.phone_default_text} first={saved.preview} company={me.tenant.name} onTest={() => setSheet("test")} onEdit={showField} />
          <View {...part("Quand répondre")}><When cfg={cfg} set={set} /></View>
          <View {...part("À qui répondre")}><Who cfg={cfg} set={set} contacts={phone.permissions.contacts} onContacts={() => fix("contacts")} /></View>
          {phone.sims.length > 1 && <Section title={t("Carte SIM surveillée")}><Pills items={[["", t("Toutes")] as [string, string], ...phone.sims.map((x) => [String(x.id), x.label] as [string, string])]} value={phone.sim === null ? "" : String(phone.sim)} onChange={(v) => { VeanioCalls?.setSim(v ? Number(v) : null).then(setPhone); }} /></Section>}
          <View {...part("Limites")}><Limits cfg={cfg} set={set} /></View>
          <Text style={{ color: C.subtle, fontSize: 13, lineHeight: 19 }}>{t("Jamais de SMS à un numéro masqué, fixe ou de démarchage, ni à une personne qui a demandé à ne plus en recevoir. Restez sur un message de service : une promotion exigerait l'accord préalable de la personne.")}</Text>
        </View>}
        {tab === "historique" && <ReplyHistory calls={calls} reload={loadCalls} open={open} onSettings={boss ? showPart : undefined} />}
        {tab === "verifier" && <ReplyCheck phone={phone} list={list} onFix={fix} onRetry={async () => { setPhone((await VeanioCalls?.checkNow()) ?? phone); toast(t("Vérification lancée")); }} />}
      </ScrollView></View>
      {dirty && tab === "reglages" && <Animated.View entering={FadeInDown.duration(220)} exiting={FadeOut.duration(140)} style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 21, paddingTop: 13, paddingBottom: 21, backgroundColor: C.paper, boxShadow: "0 -14px 28px -18px rgba(0,0,0,0.6)" }}>
        <Button title={t("Enregistrer les réglages")} onPress={save} busy={busy === "save"} disabled={!cfg.send_days.length || !(cfg.custom_text ?? "x").trim()} /></Animated.View>}
      {sheet === "consent" && <Consent onClose={() => setSheet("")} onAccept={accept} />}
      {sheet === "blocked" && <Blocked phone={phone} onClose={() => setSheet("")} />}
      {sheet === "test" && <TestSheet cfg={cfg} allowed={phone.permissions.sms} onClose={() => setSheet("")} />}
    </KeyboardAvoidingView>
  );
}

function Hero({ on, busy, mode, urgent, onChange, onFix }: { on: boolean; busy: boolean; mode: PhoneState["mode"]; urgent: number; onChange?: (v: boolean) => void; onFix: () => void }) {
  const text = !on ? t("Un client vous appelle, vous ne pouvez pas répondre : il reçoit votre message aussitôt.") : mode === "manual" ? t("Vos réponses sont préparées : une notification vous propose de les envoyer.") : mode === "off" ? t("Veanio ne voit plus vos appels : une autorisation manque.") : t("Vos appels manqués reçoivent votre message, même application fermée.");
  return (
    <Rise><View style={{ borderRadius: 21, overflow: "hidden", backgroundColor: C.night }}>
      <LinearGradient colors={[C.nightLight, C.night]} start={{ x: 1, y: 0 }} end={{ x: 0.2, y: 1 }} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
      <View style={{ padding: 21, gap: 13 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 13 }}>
          <View style={[s.round, { backgroundColor: "rgba(255,255,255,0.1)" }]}><PhoneMissed size={21} color={C.signal} strokeWidth={2} /></View>
          <Text accessibilityLiveRegion="polite" style={{ flex: 1, fontFamily: TITLE, fontSize: 25, color: "#fff" }}>{!on ? t("Désactivée") : mode === "off" ? t("Bloquée") : t("Activée")}</Text>
          <View pointerEvents={onChange && !busy ? "auto" : "none"} style={{ opacity: busy ? 0.6 : 1 }}><Toggle on={on} onChange={(v) => onChange?.(v)} label={t("Réponse automatique aux appels manqués")} /></View>
        </View>
        <Text style={{ color: "rgba(255,255,255,0.86)", fontSize: 15, lineHeight: 22 }}>{text}</Text>
        {urgent > 0 && <Touch haptic="tap" onPress={onFix} style={{ flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", minHeight: 44 }}><Text style={{ color: C.signal, fontWeight: "700", fontSize: 15 }}>{urgent === 1 ? t("1 point à régler") : t("{0} points à régler", urgent)}</Text><ArrowRight size={17} color={C.signal} strokeWidth={2.4} /></Touch>}
      </View>
    </View></Rise>
  );
}

function Message({ cfg, set, templates, standard, first, company, onTest, onEdit }: { cfg: ReplyConfig; set: (p: Partial<ReplyConfig>) => void; templates: ReplySettings["templates"]; standard: string; first: Preview; company: string; onTest: () => void; onEdit: (field: Field | null) => void }) {
  const text = cfg.tone === "personnalise" ? cfg.custom_text ?? "" : (templates.find((t) => t.tone === cfg.tone)?.text ?? "").replace("{stop}", "");
  const [prev, setPrev] = useState<Preview>(first), [who, setWho] = useState<"known" | "unknown">("unknown");
  const at = useRef(text.length), field = useRef<Field>(null);
  const write = (v: string) => set({ tone: "personnalise", custom_text: v });
  // Aperçu calculé par le serveur : exactement ce que recevra la personne, variables remplacées.
  useEffect(() => {
    if (!text.trim()) return;
    const t = setTimeout(() => { api<Preview>("/missed-calls/preview", { method: "POST", body: { tone: "personnalise", custom_text: text, stop_mention: cfg.stop_mention } }).then(setPrev).catch(() => {}); }, 350);
    return () => clearTimeout(t);
  }, [text, cfg.stop_mention]);
  const add = (k: string) => { const i = Math.min(at.current, text.length), v = `${text.slice(0, i)}{${k}}${text.slice(i)}`; at.current = i + k.length + 2; if (v.length <= 480) write(v); };
  const wrong = prev.unknown_variables?.[0];
  return (
    <Section title={t("Votre message")}>
      <View style={{ borderRadius: 21, backgroundColor: C.sunken, padding: 13, gap: 13 }}>
        <Pills items={[["unknown", t("Numéro inconnu")], ["known", t("Client connu")]]} value={who} onChange={setWho} />
        <View style={{ gap: 5 }}><Text style={{ fontSize: 13, color: C.muted, textAlign: "center" }}>{t("{0}, depuis votre numéro", company)}</Text>
          <Animated.View key={who} entering={FadeIn.duration(200)} style={{ alignSelf: "flex-start", maxWidth: "94%", backgroundColor: C.surface, borderRadius: 18, borderBottomLeftRadius: 5, paddingVertical: 13, paddingHorizontal: 13, boxShadow: SHADOW }}><Text testID="apercu" style={{ fontSize: 16, lineHeight: 23, color: C.ink }}>{who === "known" ? prev.text : prev.text_unknown}</Text></Animated.View></View>
      </View>
      <TextInput ref={field} onFocus={() => onEdit(field.current)} value={text} onChangeText={write} onSelectionChange={(e) => { at.current = e.nativeEvent.selection.end; }} multiline maxLength={480} accessibilityLabel={t("Votre message")} placeholder={t("Bonjour, …")} placeholderTextColor={C.subtle} style={[s.input, { height: undefined, minHeight: 134, paddingTop: 13, paddingBottom: 13, lineHeight: 23, textAlignVertical: "top" }]} />
      {!!wrong && <ErrorText>{t("« {{0}} » n'est pas reconnu. Utilisez les boutons ci-dessous.", wrong)}</ErrorText>}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{VARIABLES.map(([k, l]) => <Touch key={k} haptic="tap" accessibilityLabel={t("Ajouter : {0}", t(l))} onPress={() => add(k)} style={{ minHeight: 40, justifyContent: "center", paddingHorizontal: 13, borderRadius: 21, backgroundColor: C.signalSoft }}><Text style={{ color: C.signalStrong, fontWeight: "600", fontSize: 14 }}>+ {t(l)}</Text></Touch>)}</View>
      <Text style={{ color: C.muted, fontSize: 13, lineHeight: 19 }}>{t("Une information inconnue disparaît du message sans laisser de trace.")}{" "}{t("{0} caractères sur 480, envoyés avec votre forfait.", text.length)}</Text>
      <Button title={t("Tester le SMS")} variant="secondary" Icon={Send} onPress={onTest} disabled={!text.trim() || !!wrong} />
      {text !== standard && <View style={{ alignItems: "center", paddingVertical: 5 }}><LinkText title={t("Revenir au message proposé")} onPress={() => write(standard)} /></View>}
    </Section>
  );
}

function When({ cfg, set }: { cfg: ReplyConfig; set: (p: Partial<ReplyConfig>) => void }) {
  const [pick, setPick] = useState<"" | "send_start" | "send_end">("");
  const time = (k: "send_start" | "send_end", label: string) => (
    <View style={{ flex: 1 }}><Touch haptic="tap" accessibilityLabel={`${label} ${hour(cfg[k])}`} onPress={() => setPick(k)} style={{ borderRadius: 14, borderWidth: 1, borderColor: C.lineStrong, backgroundColor: C.surface, paddingVertical: 8, paddingHorizontal: 13 }}><Text style={{ fontSize: 13, color: C.muted }}>{label}</Text><Text style={{ fontSize: 19, fontWeight: "700", color: C.ink }}>{hour(cfg[k])}</Text></Touch></View>);
  return (
    <Section title={t("Quand répondre")}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 5 }}>{DAYS.map(([d, name]) => { const on = cfg.send_days.includes(d); return (
        <Pressable key={d} accessibilityRole="checkbox" accessibilityLabel={t(name)} accessibilityState={{ checked: on }} onPress={() => { buzz.tap(); set({ send_days: on ? cfg.send_days.filter((x) => x !== d) : [...cfg.send_days, d].sort() }); }} style={{ flex: 1, maxWidth: 48, aspectRatio: 1, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: on ? C.ink : C.surface, borderWidth: 1, borderColor: on ? C.ink : C.lineStrong }}><Text style={{ fontWeight: "700", fontSize: 16, color: on ? C.onInk : C.muted }}>{t(name).charAt(0).toUpperCase()}</Text></Pressable>); })}</View>
      {!cfg.send_days.length && <ErrorText>{t("Choisissez au moins un jour.")}</ErrorText>}
      <View style={{ flexDirection: "row", gap: 13 }}>{time("send_start", t("De"))}{time("send_end", t("À"))}</View>
      <Card>
        <Line Icon={Clock} title={t("Appel reçu en dehors de ces horaires")} text={cfg.out_of_hours === "defer" ? t("Le SMS part à la réouverture, si l'appel date de moins de 12 h.") : t("Aucun SMS.")} on={cfg.out_of_hours === "defer"} onChange={(v) => set({ out_of_hours: v ? "defer" : "skip" })} />
        <Divider /><Line Icon={CalendarClock} title={t("Pause les jours fériés")} on={cfg.skip_holidays} onChange={(v) => set({ skip_holidays: v })} />
      </Card>
      {!!pick && <Sheet title={pick === "send_start" ? t("Répondre à partir de") : t("Répondre jusqu'à")} subtitle={t("Entre 8 h et 21 h 30, jamais la nuit")} onClose={() => setPick("")}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{HOURS.filter((h) => (pick === "send_start" ? h < cfg.send_end : h > cfg.send_start)).map((h) => { const on = cfg[pick] === h; return (
          <Touch key={h} haptic="tap" accessibilityState={{ selected: on }} onPress={() => { set({ [pick]: h }); setPick(""); }} style={{ minWidth: 84, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: on ? C.ink : C.sunken }}><Text style={{ fontWeight: "600", fontSize: 16, color: on ? C.onInk : C.ink }}>{hour(h)}</Text></Touch>); })}</View></Sheet>}
    </Section>
  );
}

function Who({ cfg, set, contacts, onContacts }: { cfg: ReplyConfig; set: (p: Partial<ReplyConfig>) => void; contacts: boolean; onContacts: () => void }) {
  const line = (k: "unknown_numbers" | "known_contacts" | "phone_contacts" | "rejected_calls", Icon: LucideIcon, title: string, text: string) => <Line Icon={Icon} title={title} text={text} on={cfg[k] === "send"} onChange={(v) => set({ [k]: (v ? "send" : "skip") as Choice })} />;
  const none = cfg.unknown_numbers === "skip" && cfg.known_contacts === "skip" && cfg.phone_contacts === "skip";
  return (
    <Section title={t("À qui répondre")}>
      <Card>
        {line("unknown_numbers", UserRoundSearch, t("Numéros inconnus"), t("Ni client, ni contact : souvent un nouveau client."))}<Divider />
        {line("known_contacts", UserRoundCheck, t("Clients déjà enregistrés"), t("Ils ont une fiche dans Veanio."))}<Divider />
        {line("phone_contacts", BookUser, t("Contacts de mon téléphone"), t("Votre répertoire personnel : famille, amis, fournisseurs."))}
      </Card>
      {none && <ErrorText>{t("Personne ne recevra de SMS : activez au moins un choix.")}</ErrorText>}
      {!contacts && (cfg.phone_contacts !== cfg.unknown_numbers) && <Touch haptic="tap" onPress={onContacts} style={{ borderRadius: 14, backgroundColor: C.infoSoft, padding: 13 }}><Text style={{ color: C.info, lineHeight: 21 }}>{t("Pour bien distinguer vos contacts des inconnus, autorisez l'accès au répertoire. Il reste sur votre téléphone.")}{" "}<Text style={{ fontWeight: "700" }}>{t("Autoriser")}</Text></Text></Touch>}
      <Card>{line("rejected_calls", PhoneMissed, t("Appels que je refuse"), t("Répondre aussi quand vous appuyez sur « Refuser »."))}</Card>
    </Section>
  );
}

function Limits({ cfg, set }: { cfg: ReplyConfig; set: (p: Partial<ReplyConfig>) => void }) {
  const near = <T extends number>(values: readonly T[], v: number) => (values as readonly number[]).includes(v) ? [...values] : [...values, v].sort((a, b) => a - b);
  const row = (title: string, k: "burst_window_hours" | "max_per_number_30d" | "max_per_day", values: readonly number[], label: (n: number) => string) => (
    <View style={{ gap: 8 }}><Text style={s.title}>{title}</Text><Pills items={near(values, cfg[k]).map((n) => [String(n), label(n)] as [string, string])} value={String(cfg[k])} onChange={(v) => set({ [k]: Number(v) })} /></View>);
  return (
    <Section title={t("Limites")}>
      <View style={{ gap: 21 }}>
        {row(t("Délai entre deux SMS à la même personne"), "burst_window_hours", [1, 4, 12, 24, 72], (n) => (n < 48 ? `${n} h` : t("{0} jours", n / 24)))}
        {row(t("SMS par personne sur 30 jours"), "max_per_number_30d", [1, 2, 3, 5, 10], String)}
        {row(t("SMS par jour, au total"), "max_per_day", [10, 25, 50, 100, 200], String)}
      </View>
    </Section>
  );
}

function Line({ Icon, title, text, on, onChange }: { Icon: LucideIcon; title: string; text?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={[s.row, { minHeight: 68, gap: 13 }]}><Icon size={21} color={C.ink} strokeWidth={1.75} /><View style={{ flex: 1 }}><Text style={s.title}>{title}</Text>{!!text && <Text style={[s.sub, { lineHeight: 18 }]}>{text}</Text>}</View><Toggle on={on} onChange={onChange} label={title} rest={OFF} /></View>
  );
}

const Point = ({ Icon, title, children }: { Icon: LucideIcon; title: string; children: ReactNode }) => (
  <View style={{ flexDirection: "row", gap: 13 }}><View style={[s.round, { width: 40, height: 40, backgroundColor: C.sunken }]}><Icon size={20} color={C.ink} strokeWidth={1.75} /></View><View style={{ flex: 1, gap: 2 }}><Text style={s.title}>{title}</Text><Text style={{ color: C.muted, fontSize: 15, lineHeight: 22 }}>{children}</Text></View></View>
);

/** Ce que Veanio lit et envoie, avant toute demande d'autorisation. La version acceptée est enregistrée avec la date. */
function Consent({ onClose, onAccept }: { onClose: () => void; onAccept: () => void }) {
  return (
    <Sheet title={t("Avant de commencer")} subtitle={t("Ce que Veanio fera sur ce téléphone")} onClose={onClose} footer={<View style={{ gap: 8 }}><Button title={t("Accepter et continuer")} onPress={onAccept} /><View style={{ alignItems: "center", paddingVertical: 8 }}><LinkText title={t("Pas maintenant")} onPress={onClose} /></View></View>}>
      <Point Icon={PhoneMissed} title={t("Lire votre journal d'appels")}>{t("Même application fermée, pour repérer les appels manqués. Seuls ceux-là sont transmis à Veanio : numéro, date, durée de sonnerie, et si la personne est dans votre répertoire.")}</Point>
      <Point Icon={MessageSquareText} title={t("Envoyer des SMS à votre place")}>{t("Votre message part de votre numéro, avec votre forfait. Veanio ne lit jamais vos SMS.")}</Point>
      <Point Icon={Smartphone} title={t("Suivre l'état du téléphone")}>{t("Pour savoir quand il sonne et choisir la bonne carte SIM. Vos conversations ne sont ni écoutées, ni enregistrées.")}</Point>
      <Point Icon={ShieldCheck} title={t("Vous gardez la main")}>{t("Un appui suffit pour tout arrêter. L'historique est conservé 12 mois dans votre espace, et vous pouvez effacer un client à tout moment.")}</Point>
    </Sheet>
  );
}

/** Autorisation refusée ou bloquée par Android : la marche à suivre, pas à pas. */
function Blocked({ phone, onClose }: { phone: PhoneState; onClose: () => void }) {
  const sms = phone.permissions.callLog && phone.permissions.phoneState;
  const steps = phone.smsRestricted ? [t("Ouvrez les paramètres de Veanio avec le bouton ci-dessous."), t("Touchez les trois points ⋮ en haut à droite, puis « Autoriser les paramètres restreints ». Ils n'apparaissent qu'après un premier refus."), t("Revenez dans « Autorisations », puis « SMS », et choisissez « Autoriser ».")]
    : [t("Ouvrez les paramètres de Veanio avec le bouton ci-dessous."), t("Touchez « Autorisations », puis {0}.", sms ? t("« SMS »") : t("« Téléphone », « Journal d'appels » et « SMS »")), t("Choisissez « Autoriser », puis revenez ici.")];
  return (
    <Sheet title={sms ? t("Autoriser l'envoi de SMS") : t("Une autorisation manque")} subtitle={sms ? t("En attendant, vos réponses sont préparées et vous les envoyez vous-même.") : undefined} onClose={onClose} footer={<Button title={t("Ouvrir les paramètres de Veanio")} onPress={() => { VeanioCalls?.openSettings("app"); onClose(); }} />}>
      {steps.map((t, i) => <View key={t} style={{ flexDirection: "row", gap: 13 }}><View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: C.signalSoft, alignItems: "center", justifyContent: "center" }}><Text style={{ fontWeight: "800", color: C.signalStrong }}>{i + 1}</Text></View><Text style={{ flex: 1, fontSize: 16, lineHeight: 23, color: C.ink }}>{t}</Text></View>)}
    </Sheet>
  );
}

/** Mobiles français, ou portugais. */
const MOBILE = /^(0[67]\d{8}|(\+|00)33[67]\d{8}|(?:(?:\+|00)351)?9[1236]\d{7})$/;
/** Un vrai SMS, vers le numéro saisi, et le vrai résultat du réseau. En haut de l'écran : le clavier ne cache rien. */
function TestSheet({ cfg, allowed, onClose }: { cfg: ReplyConfig; allowed: boolean; onClose: () => void }) {
  const [number, setNumber] = useState(""), [busy, setBusy] = useState(false), [res, setRes] = useState<{ status: string; error: string | null } | null>(null);
  const digits = number.replace(/[^\d+]/g, ""), ok = MOBILE.test(digits);
  const go = async () => {
    setBusy(true); setRes(null);
    try {
      const p = await api<Preview>("/missed-calls/preview", { method: "POST", body: { tone: cfg.tone, custom_text: cfg.custom_text, stop_mention: cfg.stop_mention } });
      if (allowed) setRes((await VeanioCalls?.sendTest(digits, p.test_text)) ?? null);
      else { await VeanioCalls?.compose(digits, p.test_text); setRes({ status: "prepared", error: null }); }
    } catch (e) { setRes({ status: "failed", error: errorMessage(e) }); }
    setBusy(false);
  };
  const say = res && ({ sent: [t("Envoyé par votre opérateur. Il arrive dans quelques secondes."), C.good, C.goodSoft], failed: [t("Non parti : {0}.", res.error ? t(res.error) : t("erreur inconnue")), C.danger, C.dangerSoft], unknown: [t("Le téléphone n'a pas confirmé l'envoi. Vérifiez le mobile qui devait le recevoir."), C.signalStrong, C.signalSoft], prepared: [t("Préparé dans l'application Messages, pas encore envoyé. Touchez « Envoyer » là-bas."), C.signalStrong, C.signalSoft] } as Record<string, [string, string, string]>)[res.status];
  return (
    <Drop title={t("Tester le SMS")} subtitle={t("Un vrai SMS part avec votre forfait")} onClose={onClose}>{() => <>
      <Text style={{ color: C.muted, fontSize: 15, lineHeight: 22 }}>{t("Indiquez un mobile que vous avez sous la main : un second téléphone, celui d'un proche prévenu, ou le vôtre.")}</Text>
      <Text style={{ color: C.muted, fontSize: 15, lineHeight: 22 }}>{t("Ce test part tout de suite, à toute heure et vers n'importe quel mobile. Un vrai appel manqué suit vos horaires, « À qui répondre » et vos limites.")}</Text>
      <TextInput value={number} onChangeText={(v) => { setNumber(v); setRes(null); if (MOBILE.test(v.replace(/[^\d+]/g, ""))) Keyboard.dismiss(); }} keyboardType="phone-pad" autoComplete="tel" placeholder={langueActuelle() === "pt" ? "912 345 678" : "06 12 34 56 78"} placeholderTextColor={C.subtle} accessibilityLabel={t("Numéro qui recevra le SMS d'essai")} style={s.input} />
      {say && <Animated.View entering={FadeInDown.duration(220)} accessibilityLiveRegion="polite" style={{ borderRadius: 14, backgroundColor: say[2], padding: 13 }}><Text style={{ color: say[1], fontWeight: "600", lineHeight: 21 }}>{say[0]}</Text></Animated.View>}
      <Button title={allowed ? t("Envoyer un vrai SMS") : t("Ouvrir dans Messages")} Icon={Send} onPress={go} busy={busy} disabled={!ok} />
    </>}</Drop>
  );
}

/** Ce téléphone ne peut pas (ou n'a pas besoin de) répondre lui-même : ce qui marche à la place. */
function Elsewhere({ reason, open }: { reason: "forward" | "device" | "soon"; open: (path: string, title?: string) => void }) {
  const [title, text] = ({
    forward: [t("Votre numéro Veanio s'en charge"), t("Vos appels sans réponse sont renvoyés vers votre numéro Veanio, qui envoie les SMS à votre place. Rien à faire sur ce téléphone.")],
    device: [t("Pas possible sur cet appareil"), t("L'envoi depuis le téléphone demande un mobile Android avec une carte SIM et l'application téléchargée sur veanio.fr. Votre numéro Veanio fait la même chose sur tous les téléphones : vos appels sans réponse y sont renvoyés et le SMS part tout seul.")],
    soon: [t("Bientôt disponible"), t("Votre espace est en cours de mise à jour. Réessayez dans quelques minutes.")],
  } as const)[reason];
  return (
    <View style={{ padding: 21, gap: 21 }}><View style={[s.round, { width: 55, height: 55, borderRadius: 28, backgroundColor: C.signalSoft }]}><PhoneMissed size={26} color={C.signalStrong} strokeWidth={1.9} /></View>
      <View style={{ gap: 8 }}><Text style={{ fontFamily: TITLE, fontSize: 26, lineHeight: 34, color: C.ink }}>{title}</Text><Text style={{ color: C.muted, fontSize: 16, lineHeight: 24 }}>{text}</Text></View>
      {reason !== "soon" && langueActuelle() !== "pt" && <Button title={reason === "forward" ? t("Voir les réglages") : t("Obtenir mon numéro Veanio")} onPress={() => open("/app/parametres?onglet=appels", t("Appels manqués"))} />}</View>
  );
}
