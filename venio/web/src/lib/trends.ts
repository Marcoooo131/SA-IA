// Vidéos qui marchent dans nos métiers (back-office) : types de /api/crm/tendances, et notre version de chaque idée.
// On reprend le ressort de la vidéo (pourquoi elle marche), jamais ses images, sa musique ou ses répliques.
import { TRADES } from "./publications";
import { typo } from "./typo";

export type Trend = {
  id: string; network: "tiktok" | "instagram" | "youtube"; url: string; title: string; author: string | null; trade: string; theme: string;
  views: number | null; likes: number | null; posted_on: string | null; source: "selection" | "youtube" | "equipe"; status: "nouvelle" | "gardee" | "ecartee"; seen_at: string;
};
export type Trends = { ready: boolean; auto?: boolean; items: Trend[] };

type Trade = (typeof TRADES)[string] & { pro: string; place: string };
/** Le professionnel et son lieu, pour écrire le plan de tournage. */
const SETS: Record<string, { pro: string; place: string }> = {
  tous: { pro: "Le pro", place: "sur son lieu de travail" }, coiffure: { pro: "La coiffeuse", place: "au salon" }, ongles: { pro: "La prothésiste ongulaire", place: "à sa table" },
  artisan: { pro: "L'artisan", place: "sur le chantier" }, garage: { pro: "Le garagiste", place: "à l'atelier" }, menage: { pro: "L'aide ménagère", place: "chez un client" },
  garde: { pro: "La baby-sitter", place: "chez les parents" }, animaux: { pro: "Le pet sitter", place: "en promenade" },
};
type Theme = { label: string; why: string; hook: string; shots: (t: Trade) => string[]; text: string };

export const THEMES: Record<string, Theme> = {
  retard: { label: "Le client en retard", why: "Tout le monde a vécu la scène, et on attend la réaction du pro.", hook: "« J'ai 40 minutes de retard, mais je suis là ! »",
    shots: (t) => [`${t.pro} est ${t.place} avec le client suivant. La porte s'ouvre : un client arrive, très détendu, un café à la main.`, "« On commence ? » Le pro tourne lentement son téléphone : l'agenda est plein jusqu'à 18 h.", "« Je veux parler au responsable. » Le pro sort du cadre, enlève son tablier et revient : « Bonjour, c'est moi. »", "Dernier plan : le rappel reçu la veille, encore affiché sur le téléphone du client."],
    text: "Il avait pourtant reçu le rappel la veille.\n\nVeanio confirme chaque rendez-vous et le rappelle la veille. En cas d'empêchement, le client reporte tout seul." },
  fermeture: { label: "Cinq minutes avant la fermeture", why: "La tension monte dès la première seconde : on sait que ça va mal finir.", hook: "18 h 55. La porte s'ouvre.",
    shots: (t) => [`${t.pro} range ses affaires ${t.place}, déjà en manteau. L'horloge en gros plan.`, "Un client entre : « C'est rapide, j'en ai pour deux petites heures. »", "Silence. Regard vers la caméra. On entend l'horloge.", "Le pro montre un QR code : le client réserve demain, 9 h. La lumière s'éteint."],
    text: "18 h 55, la phrase que personne ne veut entendre.\n\nAvec votre page Veanio, vos clients réservent un vrai créneau, même quand vous êtes fermé." },
  personnage: { label: "Un personnage qui revient", why: "Un personnage fort donne envie de voir l'épisode suivant.", hook: "Voici Gérard. Trois carnets, aucun rendez-vous au bon endroit.",
    shots: (t) => [`Gérard se présente face caméra ${t.place}, un crayon sur l'oreille : « Mon système est infaillible. »`, "Le téléphone sonne. Il cherche le bon carnet, puis le bon stylo, puis ses lunettes.", "Deux clients arrivent à la même heure. Gérard : « L'un de vous est en avance. »", "Son apprentie pose un téléphone devant lui, l'agenda ouvert. Gérard : « Et ça tient sur quel carnet ? »"],
    text: "Gérard a trois carnets et beaucoup de confiance en lui.\n\nVeanio range vos rendez-vous dans un seul agenda. Vous connaissez sûrement un Gérard." },
  reponse: { label: "Et si on répondait comme les clients ?", why: "Inverser les rôles surprend et fait rire sans attaquer personne.", hook: "Si je répondais à mes clients comme ils me répondent",
    shots: (t) => [`${t.pro} décroche ${t.place} : « Allô ? » Cinq secondes de silence. « Je vous rappelle. »`, "« Vous êtes disponible quand ? » Réponse : « En semaine. Ou pas. »", "« Combien ça coûte ? » Le message reste en vu, le téléphone retourne dans la poche.", "Retour au calme : un appel manqué, et le SMS avec le lien de réservation part tout seul."],
    text: "Heureusement, on ne fait pas ça.\n\nVous ne pouvez pas décrocher ? Veanio envoie un SMS avec votre lien de réservation, et votre client choisit son créneau." },
  creneau: { label: "Le créneau impossible", why: "Le dialogue tourne en rond : on reste pour voir qui va craquer.", hook: "« Samedi 10 h ? — Complet. — Alors samedi 10 h. »",
    shots: (t) => [`La même personne joue les deux rôles : ${t.pro.toLowerCase()} ${t.place}, et le client au téléphone.`, "« J'ai mardi 14 h, ou jeudi 9 h. — Parfait. Samedi 10 h, donc. »", "Le pro propose tout : midi, le soir, Noël. Le client : « Et samedi, vers 10 h ? »", "Le client ouvre le lien de réservation, voit les vrais créneaux libres : « Ah, mardi 14 h, très bien. »"],
    text: "Certaines conversations peuvent durer trois jours.\n\nSur votre page Veanio, le client ne voit que vos créneaux libres. Il choisit, c'est réservé." },
  expert: { label: "Le client et son cousin expert", why: "Le faux expert fait réagir : les pros se reconnaissent et commentent.", hook: "Il est venu avec son cousin. Son cousin s'y connaît.",
    shots: (t) => [`${t.pro} travaille ${t.place}. Le client arrive, suivi du cousin, les bras croisés.`, "Le cousin inspecte tout, hoche la tête, touche un outil à l'envers : « Moi, j'aurais pas fait comme ça. »", "Le pro lui tend l'outil : « Allez-y. » Long silence. Le cousin regarde ses chaussures.", "Le cousin, vexé : « Et vos rendez-vous, vous les notez où ? » Le pro montre son agenda, tout rempli. « … Pas mal. »"],
    text: "On a tous un cousin qui s'y connaît.\n\nVotre métier, c'est vous. Les appels manqués, les rendez-vous et les rappels, c'est Veanio." },
  blague: { label: "La blague du vendredi", why: "Très courte et facile à envoyer à un collègue : c'est ce qui la fait circuler.", hook: "La blague du vendredi",
    shots: (t) => [`${t.pro} face caméra ${t.place}, très sérieux, plan fixe. Quinze secondes en tout.`, "« Un client m'a dit : je vous rappelle dans cinq minutes. »", "Pause. Regard vers la montre.", "« C'était en mars. »"],
    text: "Il rappelle bientôt, c'est sûr.\n\nUne blague de métier tous les vendredis. Le reste de la semaine, Veanio s'occupe de ceux qui rappellent vraiment." },
  absurde: { label: "Le service absurde", why: "On présente une idée ridicule avec un grand sérieux.", hook: "Nouveau : la réservation par télépathie",
    shots: (t) => [`${t.pro} ${t.place}, ton de publicité haut de gamme : « Chez nous, plus besoin d'appeler. Pensez-y très fort. »`, "Un client ferme les yeux et se concentre. Le pro note : « Mardi… ou un sandwich. »", "Trois clients arrivent en même temps, tous sûrs d'avoir réservé.", "Texte à l'écran : « Ou alors, un lien. » Le client réserve en trois touches."],
    text: "On a testé la télépathie. Résultats mitigés.\n\nUn lien, vos vrais créneaux, et le rendez-vous arrive dans votre agenda. C'est Veanio." },
  limite: { label: "Le jour où j'ai dit non", why: "Une histoire vraie et une prise de position : chacun donne son avis.", hook: "Le jour où j'ai refusé un client",
    shots: (t) => [`Un vrai pro raconte, face caméra, ${t.place}. Demandez-lui une histoire vécue et son accord ; aucun nom de client.`, "Il plante la scène en une phrase : ce que le client a dit ou fait.", "Il explique sa limite, calmement : « À partir de là, j'ai dit non. »", "Il se tourne vers la caméra : « Vous auriez fait quoi ? »"],
    text: "Dire non à un client, vous l'avez déjà fait ?\n\nOn donne la parole aux pros qui travaillent sur rendez-vous." },
  lapin: { label: "Le client qui ne vient pas", why: "C'est le problème numéro un du métier : les pros partagent leur solution.", hook: "14 h : personne. 14 h 20 : toujours personne.",
    shots: (t) => [`${t.pro} attend ${t.place}, tout est en place. Horloge : 14 h.`, "Montage rapide pour passer le temps : un balai recoiffé, les carreaux comptés, une plante saluée. L'horloge avance.", "15 h. Un message arrive : « Ah c'était aujourd'hui ? »", "Même scène avec Veanio : le rappel part la veille, le client prévient, et quelqu'un d'autre prend le créneau."],
    text: "Une heure vide, ça ne se rattrape pas.\n\nVeanio rappelle chaque rendez-vous la veille, et vous pouvez demander un acompte à la réservation." },
  autre: { label: "Le format à reprendre", why: "Regardez les trois premières secondes : c'est là que la vidéo gagne son public.", hook: "Vous ne pouvez pas décrocher. Et après ?",
    shots: (t) => [`Reprenez la construction de la vidéo ${t.place} : même rythme, même nombre de plans, avec votre propre situation.`, `${t.scene}. Le pro regarde ses mains, puis le téléphone, puis la caméra.`, "Le téléphone s'arrête. Un SMS part tout seul, avec le lien de réservation.", "Le rendez-vous apparaît dans l'agenda. Le pro n'a pas bougé."],
    text: "Vos mains sont prises, pas votre agenda.\n\nVeanio répond par SMS aux appels manqués, avec votre lien de réservation." },
};

export type Idea = { label: string; why: string; hook: string; shots: string[]; caption: string };
/** Notre version, dans le métier choisi. */
export function idea(theme: string, trade: string): Idea {
  const h = THEMES[theme] ?? THEMES.autre, key = TRADES[trade] ? trade : "tous", t = { ...TRADES[key], ...SETS[key] };
  return typo({ label: h.label, why: h.why, hook: h.hook, shots: h.shots(t), caption: `${h.text}\n\nCommentez « Veanio » et on vous envoie le lien.\n\n${t.tags} #veanio` });
}

const MARK = "\n\nTEXTE\n";
/** Ce qu'on garde dans le calendrier : le plan de tournage, puis le texte de la publication. */
export const notes = (i: Idea, url: string) => `Accroche : ${i.hook}\n\n${i.shots.map((s, k) => `${k + 1}. ${s}`).join("\n")}\n\nInspiration : ${url}${MARK}${i.caption}`;
/** Le texte seul, quand la note vient d'une idée. */
export const captionOf = (note: string) => note.split(MARK)[1] ?? note;

/** Recherches à ouvrir sur TikTok, qui ne donne pas accès à ses vidéos autrement. */
export const HUNTS: [string, string][] = [["Client en retard", "client en retard salon"], ["Lapin", "cliente annule dernière minute"], ["Artisans", "artisan client humour"], ["Garage", "garagiste client humour"], ["Ongles", "prothésiste ongulaire cliente"]];
export const hunt = (words: string) => `https://www.tiktok.com/search/video?q=${encodeURIComponent(words)}`;
export const count = (v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1).replace(".", ",").replace(",0", "")} M` : v >= 10_000 ? `${Math.round(v / 1000)} k` : v.toLocaleString("fr-FR"));
