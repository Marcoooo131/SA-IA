// Publications Instagram et TikTok (back-office) : types de /api/crm/publications, propositions de texte, relecture, envoi des fichiers.
import { DEMO } from "./routes";
import { typo } from "./typo";

export type Net = "instagram" | "tiktok";
export type PubState = "brouillon" | "programme" | "envoi" | "a_faire" | "publie" | "echec";
export type PubFile = { id: string; mime: string; bytes: number; ready: boolean; url: string | null };
export type Target = { network: Net; mode: "auto" | "manuel"; status: PubState; url: string | null; error: string | null; published_at: string | null };
export type Publication = {
  id: string; caption: string; brief?: string | null; cover_ms: number; ai_label: boolean; scheduled_at: string | null; validated_at: string | null; created_at: string;
  state: PubState; files: PubFile[]; files_gone: boolean; targets: Target[]; muse_at?: string | null;
};
export type Publications = { ready: boolean; auto?: Record<Net, boolean>; items: Publication[] };

export const title = (caption: string) => caption.split("\n").map((l) => l.trim()).find(Boolean) ?? "Sans texte";
export const isVideo = (f: { mime: string }) => f.mime.startsWith("video/");

// ------------------------------------------------------------------ propositions de texte
// Textes tout prêts, sans service payant. Uniquement des faits du produit (voir content/veanio.ts) : ni chiffre ni témoignage inventé.

export const TRADES: Record<string, { label: string; scene: string; who: string; tags: string }> = {
  tous: { label: "Tous les métiers", scene: "Vous travaillez, le téléphone sonne", who: "les indépendants", tags: "#independant #rendezvousenligne" },
  coiffure: { label: "Coiffure", scene: "Vous coupez, le téléphone sonne", who: "les coiffeurs", tags: "#coiffeur #salondecoiffure" },
  ongles: { label: "Ongles", scene: "Vous posez un vernis, le téléphone sonne", who: "les prothésistes ongulaires", tags: "#prothesisteongulaire #onglerie" },
  artisan: { label: "Artisans du bâtiment", scene: "Vous êtes sur un chantier, le téléphone sonne", who: "les artisans", tags: "#artisan #artisandubatiment" },
  garage: { label: "Garages", scene: "Vous êtes sous une voiture, le téléphone sonne", who: "les garages", tags: "#garageauto #mecanicien" },
  menage: { label: "Ménage", scene: "Vous êtes en plein ménage, le téléphone sonne", who: "les professionnels du ménage", tags: "#menageadomicile #aidemenagere" },
  garde: { label: "Garde d'enfants", scene: "Vous gardez un enfant, le téléphone sonne", who: "les baby-sitters", tags: "#babysitter #gardedenfants" },
  animaux: { label: "Garde d'animaux", scene: "Vous promenez un chien, le téléphone sonne", who: "les pet sitters", tags: "#petsitter #gardedanimaux" },
};
const ESSAI = "Essai gratuit 14 jours, sans carte bancaire : le lien est dans la bio.";
type Trade = (typeof TRADES)[string];
export const SUBJECTS: Record<string, { label: string; texts: ((t: Trade) => string)[] }> = {
  appel: { label: "L'appel manqué", texts: [
    (t) => `${t.scene}. Personne ne décroche.\n\nVeanio envoie un SMS avec votre lien de réservation. Votre client choisit son créneau tout seul, et vous finissez ce que vous faisiez.`,
    (t) => `Un appel manqué, c'est souvent un client qui appelle le suivant.\n\nAvec Veanio, il reçoit un SMS avec votre lien de réservation. La prise de rendez-vous en ligne, pensée pour ${t.who}.`,
    () => "Que se passe-t-il quand vous ne décrochez pas ?\n\nSans rien : le client raccroche. Avec Veanio : il reçoit votre lien par SMS et réserve."] },
  reservation: { label: "Réserver à toute heure", texts: [
    (t) => `22 h, votre journée est finie. Votre client, lui, veut réserver.\n\nVotre page Veanio montre vos vrais créneaux libres, jour et nuit. La prise de rendez-vous en ligne pour ${t.who}.`,
    () => "Trois messages pour trouver un créneau, ou un lien ?\n\nAvec Veanio, votre client voit vos disponibilités, choisit, et le rendez-vous arrive dans votre agenda."] },
  rappel: { label: "Les rendez-vous oubliés", texts: [
    () => "Votre client de 14 h a oublié son rendez-vous.\n\nVeanio confirme chaque réservation et la rappelle la veille. S'il a un empêchement, il reporte ou annule seul, et le créneau se libère.",
    (t) => `Un créneau vide, ça ne se rattrape pas.\n\nVeanio rappelle chaque rendez-vous la veille. Un agenda en ligne fait pour ${t.who}.`] },
  page: { label: "Une page à votre nom", texts: [
    () => "Votre nom, vos couleurs, vos prix. Et aucun concurrent affiché à côté.\n\nVeanio crée votre page de réservation avec vos prestations et vos vrais créneaux libres.",
    (t) => `« Vous avez un site ? » Oui, et on y réserve.\n\nUne page de réservation à votre nom, avec vos prestations et vos prix. Pour ${t.who}, sans rien installer.`] },
  acompte: { label: "L'acompte", texts: [
    () => "Un acompte à la réservation, et le rendez-vous devient sérieux.\n\nAvec Veanio, votre client le règle en ligne. L'argent arrive sur votre compte Stripe, sans commission de notre part."] },
  fidelite: { label: "La fidélité", texts: [
    () => "La carte de fidélité en carton, perdue au fond du sac ?\n\nAvec Veanio, elle est liée à la fiche du client et se remplit au fil des rendez-vous."] },
  coulisses: { label: "Les coulisses", texts: [
    () => "Veanio se construit en France, un détail à la fois.\n\nCette semaine dans les coulisses : ce qu'on améliore, et pourquoi.",
    (t) => `Pourquoi Veanio ? Parce que ${t.who} ne peuvent pas travailler et décrocher en même temps.\n\nOn vous montre comment on le construit, sans filtre.`] },
};
export function suggest(subject: string, trade: string, n: number): string {
  const t = TRADES[trade] ?? TRADES.tous, texts = SUBJECTS[subject].texts;
  return typo(`${texts[n % texts.length](t)}\n\n${ESSAI}\n\n${t.tags} #veanio`);
}

// ------------------------------------------------------------------ relecture
// Règles de bon sens inspirées de instagram-agent-skill (Jake Schincariol, licence MIT) : première ligne, un seul appel à agir, peu de mots-dièse.

export const VISIBLE = 125;   // ce que le fil montre avant « … plus » (à peu près)
export const MAX_CAPTION = 2200;
const GENERIC = ["#viral", "#fyp", "#pourtoi", "#explore", "#explorepage", "#foryou", "#foryoupage", "#trending", "#love", "#like4like", "#reels", "#instagood", "#tendance"];
const ASKS: RegExp[] = [/\bbio\b/i, /\bcommente[zr]?\b/i, /\benregistre[zr]?\b/i, /\babonne[zr]?[- ]/i, /\b(écrivez|envoyez)[- ](nous|moi)\b/i, /\bpartage[zr]? (cette|ce|à)\b/i];

/** Points à corriger. « stop » : la publication serait refusée. */
export function review(caption: string, networks: Net[]): { stop: boolean; text: string }[] {
  const text = caption.trim(), out: { stop: boolean; text: string }[] = [];
  if (!text) return out;
  const tags = text.match(/#[\p{L}\p{N}_]+/gu) ?? [], max = networks.includes("instagram") ? 5 : 30, generic = tags.filter((t) => GENERIC.includes(t.toLowerCase()));
  if (tags.length > max) out.push({ stop: true, text: `${tags.length} mots-dièse : ${max} au maximum${max === 5 ? " sur Instagram" : ""}.` });
  if (/\[[^\]\n]{2,120}\]/.test(text)) out.push({ stop: true, text: "Il reste un passage à compléter entre crochets." });
  if (/^[#@]/.test(text)) out.push({ stop: false, text: "Le texte commence par un # ou un @. Commencez par une phrase qui donne envie." });
  if (/https?:\/\/|\bwww\.|\bveanio\.fr\b/i.test(text)) out.push({ stop: false, text: "On ne peut pas toucher un lien dans le texte. Écrivez plutôt « lien dans la bio »." });
  if (generic.length) out.push({ stop: false, text: `${generic.join(" ")} : trop vague pour vous faire trouver. Préférez un métier ou une ville.` });
  const asks = ASKS.filter((r) => r.test(text)).length;
  if (asks > 1) out.push({ stop: false, text: "Vous demandez plusieurs choses à la fois. Gardez une seule action." });
  return typo(out);
}

// ------------------------------------------------------------------ fichiers

export const MAX_BYTES = 50 * 1024 * 1024;
export const mb = (bytes: number) => `${(bytes / 1_048_576).toFixed(bytes < 10_485_760 ? 1 : 0).replace(".", ",")} Mo`;

/** Photo prête pour Instagram : JPEG, 1440 pixels de large au plus, recadrée au centre entre 4:5 et 1,91:1. Les données cachées (lieu, appareil) disparaissent. */
export async function toJpeg(file: File): Promise<Blob> {
  const img = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => { throw new Error("Cette photo ne s'ouvre pas. Essayez avec un JPEG ou un PNG."); });
  const ratio = Math.min(1.91, Math.max(0.8, img.width / img.height));
  const w = Math.min(img.width, img.height * ratio), h = w / ratio, scale = Math.min(1, 1440 / w);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, 0, 0, canvas.width, canvas.height);
  img.close();
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("Cette photo n'a pas pu être préparée."))), "image/jpeg", 0.9));
}

/** Contrôle une vidéo sans l'envoyer : durée lisible, entre 3 secondes et 15 minutes, 50 Mo au plus. */
export function checkVideo(file: File): Promise<void> {
  return new Promise((ok, no) => {
    if (!["video/mp4", "video/quicktime"].includes(file.type)) { no(new Error("Format accepté : vidéo MP4 ou MOV.")); return; }
    if (file.size > MAX_BYTES) { no(new Error(`Cette vidéo pèse ${mb(file.size)} : 50 Mo au maximum. Raccourcissez-la ou exportez-la en 1080p.`)); return; }
    const v = document.createElement("video"), url = URL.createObjectURL(file);
    const end = (e?: string) => { URL.revokeObjectURL(url); clearTimeout(timer); if (e) no(new Error(e)); else ok(); };
    const timer = setTimeout(() => end(), 6000);   // certains téléphones ne lisent pas la durée : Instagram tranchera
    v.preload = "metadata";
    v.onloadedmetadata = () => end(v.duration < 3 ? "Cette vidéo est trop courte : 3 secondes au minimum." : v.duration > 900 && Number.isFinite(v.duration) ? "Cette vidéo est trop longue : 15 minutes au maximum." : undefined);
    v.onerror = () => end();
    v.src = url;
  });
}

/** Dépose le fichier à l'adresse donnée par le serveur, avec l'avancement (0 à 1). */
export async function upload(url: string, fileId: string, data: Blob, mime: string, progress: (v: number) => void): Promise<void> {
  if (DEMO) {
    const { attach } = await import("./demo/publications");
    for (let i = 1; i <= 8; i++) { await new Promise((r) => setTimeout(r, 90)); progress(i / 8); }
    attach(fileId, URL.createObjectURL(data));
    return;
  }
  await new Promise<void>((ok, no) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("Content-Type", mime);
    x.upload.onprogress = (e) => { if (e.lengthComputable) progress(e.loaded / e.total); };
    x.onload = () => (x.status < 300 ? ok() : no(new Error("L'envoi du fichier a été refusé. Réessayez.")));
    x.onerror = () => no(new Error("L'envoi s'est interrompu. Vérifiez votre réseau et réessayez."));
    x.send(data);
  });
}
