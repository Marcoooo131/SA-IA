// Écouter et parler : tout passe par le navigateur (Chrome, Edge, Safari), sans abonnement ni service à payer.
// Le navigateur confie le son à son propre service (Google pour Chrome, Apple pour Safari) ; Veanio ne reçoit que le texte.
// Dans l'application Android, la vue web ne sait ni écouter ni parler : l'application prête la voix du téléphone (mobile/src/voice.ts).

type Heard = { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> };
type Recognition = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void;
  onresult: ((e: Heard) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; onstart: (() => void) | null; onsoundstart: (() => void) | null; onspeechstart: (() => void) | null; onlevel?: ((n: number) => void) | null };
const Recognizer = (): (new () => Recognition) | undefined => {
  if (inApp() === "voix") return AppRecognition;
  const w = window as unknown as Record<string, new () => Recognition>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

/** Ouvert dans l'application Android ? « voix » : elle sait écouter et parler. « muette » : version ancienne, à mettre à jour ; on y écrit. */
export const inApp = (): "voix" | "muette" | null => (typeof document === "undefined" ? null : document.documentElement.dataset.voix ? "voix" : document.documentElement.dataset.app ? "muette" : null);
export const canListen = () => typeof window !== "undefined" && inApp() !== "muette" && !!Recognizer();
export const canSpeak = () => typeof window !== "undefined" && (inApp() === "voix" || "speechSynthesis" in window);

// ------------------------------------------------------------------------------------------------ la voix du téléphone, dans l'application

type FromApp = { id: number; type: "demande" | "ecoute" | "son" | "texte" | "fin" | "erreur" | "parle" | "dit"; texte?: string; niveau?: number; cause?: string };
let order = 0;
const toApp = (o: Record<string, unknown>) => (window as unknown as { ReactNativeWebView?: { postMessage(s: string): void } }).ReactNativeWebView?.postMessage(JSON.stringify(o));
/** Suit une demande faite à l'application. Renvoie de quoi ne plus l'écouter. */
function follow(id: number, f: (e: FromApp) => void) {
  const on = (e: Event) => { const d = (e as CustomEvent<FromApp>).detail; if (d?.id === id) f(d); };
  window.addEventListener("veanio-voix", on);
  return () => window.removeEventListener("veanio-voix", on);
}

/** Se présente comme la reconnaissance vocale d'un navigateur : le reste du site ne voit pas la différence. */
class AppRecognition implements Recognition {
  lang = "fr-FR"; interimResults = true; continuous = false;
  onresult: Recognition["onresult"] = null; onerror: Recognition["onerror"] = null; onend: Recognition["onend"] = null; onstart: Recognition["onstart"] = null;
  onsoundstart: Recognition["onsoundstart"] = null; onspeechstart: Recognition["onspeechstart"] = null; onlevel: Recognition["onlevel"] = null;
  private id = ++order; private off = () => {}; private wait: ReturnType<typeof setTimeout> | undefined;
  start() {
    const over = () => { clearTimeout(this.wait); this.off(); };
    // L'application répond aussitôt qu'elle a reçu la demande (« demande »), avant même l'autorisation d'Android : un silence vient d'une panne.
    this.wait = setTimeout(() => { over(); this.onerror?.({ error: "app-silence" }); }, 8000);
    this.off = follow(this.id, (e) => {
      clearTimeout(this.wait);
      if (e.type === "ecoute") this.onstart?.();
      else if (e.type === "son") this.onlevel?.(e.niveau ?? 0);
      else if (e.type === "texte") this.onresult?.({ results: [Object.assign([{ transcript: e.texte ?? "" }], { isFinal: false })] });
      else if (e.type === "erreur") { over(); this.onerror?.({ error: e.cause ?? "app-service" }); this.onend?.(); }
      else if (e.type === "fin") { over(); this.onend?.(); }
    });
    toApp({ voix: "ecoute", id: this.id });
  }
  stop() { toApp({ voix: "conclus", id: this.id }); }
  abort() { clearTimeout(this.wait); this.off(); toApp({ voix: "abandonne", id: this.id }); }
}

export const WHY: Record<string, string> = {
  "not-allowed": "Le micro est bloqué. Autorisez-le dans les réglages du site, ou écrivez votre demande.",
  "service-not-allowed": "Ce navigateur ne permet pas d'écouter. Écrivez votre demande, ou ouvrez Veanio dans Chrome.",
  "audio-capture": "Je ne trouve pas de micro sur cet appareil. Écrivez votre demande.",
  silent: "Votre navigateur ne répond pas quand je lui demande d'écouter. Ouvrez Veanio dans Chrome, ou écrivez votre demande.",
  network: "La connexion est trop faible pour vous écouter. Réessayez, ou écrivez votre demande.",
  "app-refus": "Sans le micro, je ne peux pas vous entendre. Touchez Parler pour l'autoriser, ou écrivez votre demande.",
  "app-micro": "Le micro est coupé pour l'application Veanio. Dans les réglages du téléphone : Applications, Veanio, Autorisations, Micro.",
  "app-service": "Le service vocal de votre téléphone ne répond pas. Vérifiez que l'application Google est activée et a accès au micro, ou écrivez votre demande.",
  "app-langue": "Il manque le français au service vocal de votre téléphone. Ajoutez-le dans l'application Google, ou écrivez votre demande.",
  "app-occupe": "Une autre application utilise déjà le micro. Réessayez dans un instant.",
  "app-silence": "L'application ne répond pas. Fermez-la, rouvrez-la, puis réessayez.",
  "app-ancienne": "Mettez l'application à jour pour me parler : veanio.fr/application. En attendant, écrivez votre demande.",
};

/** Écoute une phrase. `done` reçoit ce qui a été compris, vide si personne n'a parlé. Renvoie de quoi conclure ou abandonner. */
export function listen(on: { text: (t: string) => void; sound: (level: number) => void; done: (t: string) => void; fail: (why: string) => void }) {
  const R = Recognizer();
  if (!R) { on.fail("service-not-allowed"); return { finish() {}, drop() {} }; }
  const r = new R();
  let said = "", over = false, began = false, wait: ReturnType<typeof setTimeout> | undefined;
  const close = (f: () => void) => { clearTimeout(wait); if (!over) { over = true; f(); } };
  // Certains navigateurs disent savoir écouter, puis ne répondent jamais. Le délai ne court qu'une fois le micro autorisé.
  if (!inApp()) navigator.permissions?.query({ name: "microphone" as PermissionName }).then((p) => {
    const arm = () => { if (p.state === "granted" && !began && !over) { clearTimeout(wait); wait = setTimeout(() => { if (!began) close(() => { try { r.abort(); } catch { /* jamais démarré */ } on.fail("silent"); }); }, 5000); } };
    p.onchange = arm; arm();
  }).catch(() => {});
  r.onstart = () => { began = true; clearTimeout(wait); };
  r.lang = "fr-FR"; r.interimResults = true; r.continuous = false;
  r.onsoundstart = () => on.sound(0.35);
  r.onspeechstart = () => on.sound(0.7);
  if (inApp()) r.onlevel = on.sound;
  r.onresult = (e) => { said = Array.from(e.results, (x) => x[0].transcript).join(" ").replace(/\s+/g, " ").trim(); on.sound(1); if (!over) on.text(said); };
  r.onerror = (e) => { if (e.error !== "no-speech" && e.error !== "aborted") close(() => on.fail(e.error)); };
  r.onend = () => close(() => on.done(said));
  try { r.start(); } catch { close(() => on.fail("audio-capture")); }
  return { finish: () => r.stop(), drop: () => { over = true; clearTimeout(wait); try { r.abort(); } catch { /* déjà arrêté */ } } };
}

// ------------------------------------------------------------------------------------------------ parler

/** La voix française la plus naturelle de l'appareil. */
function frenchVoice(): SpeechSynthesisVoice | null {
  const score = (v: SpeechSynthesisVoice) => (/fr[-_]FR/i.test(v.lang) ? 4 : 0) + (/natural|neural|premium|enhanced|améliorée/i.test(v.name) ? 3 : 0) + (/google|denise|audrey|aurélie|amélie|vivienne/i.test(v.name) ? 2 : 0);
  return speechSynthesis.getVoices().filter((v) => /^fr/i.test(v.lang)).sort((a, b) => score(b) - score(a))[0] ?? null;
}

/** Sur iPhone, la voix ne marche ensuite que si elle a été réveillée par un toucher. */
export function wakeVoice() {
  if (!canSpeak() || inApp() === "voix" || speechSynthesis.speaking) return;
  const u = new SpeechSynthesisUtterance(" ");
  u.volume = 0;
  speechSynthesis.speak(u);
}
export const hush = () => { if (inApp() === "voix") toApp({ voix: "tais" }); else if (canSpeak()) speechSynthesis.cancel(); };

function appSay(texte: string, beat: (level: number) => void) {
  return new Promise<void>((next) => {
    const id = ++order, late = setTimeout(() => end(), 4000 + texte.length * 110), off = follow(id, (e) => { if (e.type === "parle") beat(0.9); else if (e.type === "dit") end(); });
    const end = () => { clearTimeout(late); off(); next(); };
    toApp({ voix: "dis", id, texte });
  });
}

/** Dit un texte, phrase par phrase (Chrome coupe les textes longs). Se termine toujours, même si l'appareil n'annonce pas la fin. */
export async function say(text: string, beat: (level: number) => void, going: () => boolean): Promise<void> {
  if (!canSpeak()) return;
  hush();
  for (const part of phrases(text)) {
    if (!going()) return;
    if (inApp() === "voix") { await appSay(part, beat); continue; }
    await new Promise<void>((next) => {
      const u = new SpeechSynthesisUtterance(part), v = frenchVoice();
      u.lang = "fr-FR"; u.rate = 1.06; if (v) u.voice = v;
      const late = setTimeout(next, 2500 + part.length * 110);
      const end = () => { clearTimeout(late); next(); };
      u.onstart = () => beat(0.8); u.onboundary = () => beat(1); u.onend = end; u.onerror = end;
      speechSynthesis.speak(u);
    });
  }
}

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** Un texte d'écran, écrit comme il se dit : aucun signe que la voix pourrait épeler, seulement des virgules et des fins de phrase. */
export function aloud(t: string): string {
  return t.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/https?:\/\/\S+/g, "votre lien de réservation")
    .split(/\n+/).map((l) => l.replace(/^[\s>#*_•·–—-]+(?=\S)/, "").replace(/^(\d{1,2})[.)]\s+/, "$1, ").replace(/[*_\s]+$/, "")).filter((l) => /[\p{L}\d]/u.test(l))
    .map((l) => (/[.!?…:;,]$/.test(l) ? l.replace(/[:;,]$/, ".") : `${l}.`)).join(" ")   // une ligne, une phrase
    .replace(/\b(\d{1,2})\/(\d{2})(?:\/\d{4})?\b/g, (_, d, m) => `${d === "01" || d === "1" ? "premier" : +d} ${MONTHS[+m - 1] ?? m}`)
    .replace(/\b(\d{1,2})[h:]([0-5]\d)\b/g, (_, h, m) => `${+h} heure${+h > 1 ? "s" : ""}${+m ? ` ${+m}` : ""}`)
    .replace(/\b(\d{1,2})\s?h\b/g, (_, h) => `${+h} heure${+h > 1 ? "s" : ""}`)
    .replace(/(\d)[\u00a0\u202f](?=\d{3}\b)/g, "$1").replace(/(\d)\.(?=\d)/g, "$1,").replace(/(\d|heures?)\s?[-–—]\s?(?=\d)/g, "$1 à ")
    .replace(/\bRDV\b/gi, "rendez-vous").replace(/\bM\.\s+(?=\p{Lu})/gu, "Monsieur ").replace(/\bMme\b/g, "Madame").replace(/\s*&\s*/g, " et ")
    .replace(/…|\.{2,}/g, ".").replace(/\s[-–—]+\s|[–—]|\s*[:;](?=\s|$)|\s*[()→]\s*/g, ", ")
    .replace(/[«»"“”*_#`~|<>[\]{}\\•·\u200d\ufe0f]|\p{Extended_Pictographic}/gu, " ").replace(/(\p{L})\/(?=\p{L})/gu, "$1 ou ").replace(/€\/(?=\p{L})/gu, "€ par ").replace(/(\d)\/(?=\d)/g, "$1 sur ").replace(/\s\/\s/g, ", ")
    .replace(/\s+/g, " ").replace(/\s+([,.!?])/g, "$1").replace(/,(?:\s*,)+/g, ",").replace(/,\s*([.!?])/g, "$1").replace(/([.!?])(?:\s*[,.])+/g, "$1").replace(/^[\s,.]+/, "").trim();
}

/** Les phrases à dire, une par une. Le point final ne sert qu'à couper : il n'est jamais envoyé à la voix. */
export const phrases = (t: string) => aloud(t).split(/(?<=[.!?])\s+/).map((x) => x.replace(/[\s.,!]+$/, "")).filter((x) => /[\p{L}\d]/u.test(x));

/** Un exemple utile à la page ouverte, montré dans le champ. */
export const DESK: [string, string][] = [["/app/agenda", "Mets Nora jeudi à 14h"], ["/app/clients", "Note sur Nora : préfère le matin"], ["/app/promotions", "Lance une promo de 20 % sur tout"], ["/app/avis", "Réponds au dernier avis"], ["/app/fidelite", "Ajoute un tampon à Nora"],
  ["/app/stock", "J'ai reçu 3 cartons"], ["/app/employes", "Qui est absent ?"], ["/app/appels", "Qui dois-je rappeler ?"], ["/app/messages", "Écris à Nora : à demain"], ["/app/ma-page", "Change ma phrase d'accueil : …"], ["/app/instagram", "Prépare une publication : …"], ["/app/parametres", "Ferme vendredi après-midi"]];

/** La question posée avant d'agir, selon ce qui est préparé. */
export const demand = (summary: string) => (/^(SMS|E-mail)/.test(summary) ? "J'envoie ?" : /^Annuler/.test(summary) ? "J'annule ?" : /^Déplacer/.test(summary) ? "Je déplace ?" : /^Rendez-vous/.test(summary) ? "Je réserve ?" : "Je m'en occupe ?");

type Line = { title: string; sub: string };
/** Ce que Veanio dit : la réponse et les premières lignes, ou l'action préparée suivie de la question. */
export function spoken(a: { text: string; speech?: string; rows?: Line[]; actions?: { summary: string }[] }): string {
  const rows = a.rows ?? [], card = a.actions?.[0];
  if (card) return aloud(`${a.speech ?? ""} ${card.summary.replace(/[.\s]+$/, "")}. ${demand(card.summary)}`);
  if (a.speech) return aloud(a.speech);
  const more = rows.length - 3, brief = (t: string) => t.replace(/, dont (.+)$/, (_, l: string) => `, dont ${l.split(", ").slice(0, 2).join(" et ")}`);   // deux heures suffisent, le reste est à l'écran
  return aloud([a.text, ...rows.slice(0, 3).map((r) => `${r.title}${r.sub ? `, ${brief(r.sub)}` : ""}.`), more > 0 ? `Et ${more} autre${more > 1 ? "s" : ""}, à l'écran.` : ""].filter(Boolean).join(" "));
}

/** « Veanio, … », tel que les navigateurs l'écrivent quand on le dit. Rend la suite, ou rien si on ne lui parle pas. */
export function called(t: string): string | null {
  const m = t.match(/^\s*(?:(?:dis|ok|okay|hey|hé|eh|salut|bonjour|bonsoir)[ ,]+)?(?:v[ée]a?[ -]?n[iée]o|v[ie]anio|viano|b[ée]anio)s?(?![\p{L}])[\s,.!:]*(.*)$/iu);
  return m ? m[1].trim() : null;
}

const bare = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z' ]/g, " ").replace(/\s+/g, " ").trim();
const YES = /^(oui|ouais|ok|okay|d'accord|vas y|allez y|allez|c'est bon|c'est ok|parfait|tres bien|je confirme|confirme|confirmez|tu confirmes|envoie|envoyez)( (oui|vas y|allez y|c'est bon|je confirme|confirme|confirmez|envoie|envoie le|merci|parfait|s'il te plait|s'il vous plait|veanio))*$/;
const NO = /^(non|nan|pas maintenant|laisse|laisse tomber|laissez tomber|annule|annulez|annule (?:le|la|ca|cela|tout)|abandonne|surtout pas|n'envoie (?:rien|pas))( (non|merci|pas maintenant|laisse|laisse tomber|annule|c'est bon|veanio))*$/;
/** Oui, non, ou autre chose, quand une carte attend. Toute la phrase compte : « oui mais plutôt vendredi » ne confirme rien, « annule-le » abandonne la carte. */
export const yesNo = (t: string): boolean | null => (YES.test(bare(t)) ? true : NO.test(bare(t)) ? false : null);
/** « Oui, les deux » : seulement quand il y a exactement deux cartes à confirmer. */
export const bothOf = (t: string) => /^(?:(?:oui|ok|d.accord|vas y|c.est bon|confirme|valide) )*(?:les deux|tous les deux|toutes les deux)$/.test(bare(t.replace(/\b2\b/g, "deux")));
export const isBye = (t: string) => /^(merci|merci beaucoup|c'est tout|ce sera tout|stop|au revoir|a plus tard|merci (veanio|c'est tout|au revoir|a plus tard)|non merci|bonne journee|ferme|fermer)$/.test(bare(t));
