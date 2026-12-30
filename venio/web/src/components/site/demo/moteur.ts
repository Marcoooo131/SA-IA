// L'assistant de la démonstration : il répond dans la page, à partir de la journée fictive affichée à l'écran.
// Aucun appel au serveur, aucune IA extérieure, aucun envoi. Il ne connaît que cette journée, et le dit quand on sort du cadre.
import type { Turn } from "@/components/ai/conversation";
import type { Initiative, Task } from "@/components/ai/Pilot";
import type { Play } from "@/content/journees";

export type Rdv = [minute: number, nom: string, quoi: string];
export type Did = { open?: true; rang?: true; recall?: "call" | "wait"; slot?: number; note?: string; fill?: boolean; picked: string[]; wrote?: true; gift?: true; plus?: Rdv[]; bouge?: Record<string, number>; hors?: string[] };
export type Monde = { p: Play; jour: Rdv[]; now: number; step: number; did: Did };
type Effet = (d: Did) => Partial<Did>;
export type Reponse = Omit<Turn, "role"> & { effets?: Record<string, Effet> };

/** Les tâches du jour, au début de la démonstration. */
export const TACHES: Task[] = [{ id: "t1", title: "Commander ce qui manque", due_on: null, due_at: null, urgent: false, done: false }, { id: "t2", title: "Rappeler le comptable", due_on: null, due_at: null, urgent: false, done: false }];

export const h = (m: number) => `${Math.floor(m / 60)}\u00a0h${m % 60 ? `\u00a0${String(m % 60).padStart(2, "0")}` : ""}`;
const simple = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "'").trim();
const liste = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} et ${l[l.length - 1]}`);
const nb = (n: number, mot: string) => `${n === 0 ? "Aucun" : n} ${mot}${n > 1 ? "s" : ""}`;
const AGENDA = "/app/agenda", MESSAGES = "/app/messages", CLIENTS = "/app/clients", APPELS = "/app/appels";
const ESSAIS = ["Fais-moi mon brief", "Qui attend une réponse ?", "Mes créneaux libres"];

/** L'appel de 9 h, tant que personne n'a rappelé ni réservé. */
export const appelOuvert = ({ step, did }: Monde) => (step >= 2 || (step === 1 && !!did.rang)) && !did.recall && did.slot === undefined;
const suite = (w: Monde) => w.jour.filter(([m]) => m >= w.now);
const rang = ([m, nom, quoi]: Rdv) => ({ title: `${h(m)}, ${nom}`, sub: quoi, href: AGENDA });
/** Des heures entières où personne n'est attendu, d'ici la fin de la journée. */
export const libres = ({ jour, now }: Monde, sauf?: string) => Array.from({ length: 21 }, (_, i) => 540 + i * 30).filter((m) => m > now && jour.every(([x, n]) => n === sauf || Math.abs(x - m) >= 60));

/** Ce que Veanio remarque, à cette heure-ci. Mêmes cartes que dans l'espace pro. */
export function idees(w: Monde): Initiative[] {
  const { p, step, did } = w, out: Initiative[] = [], base = { label: "", level: 1, href: null, tel: null, messages: [], action: "ok", alone: false };
  if (appelOuvert(w)) out.push({ ...base, id: "appel", kind: "appel", title: `L'appel de ${h(540)} attend une réponse`, why: "Le SMS avec votre lien est parti. Personne n'a encore réservé.", verb: "Je l'ai rappelé" });
  if (step >= 5 && did.fill === undefined) out.push({ ...base, id: "place", kind: "creneau", title: `${h(p.lost)} s'est libéré. Je le propose à ${p.fill[0]} ?`, why: `${p.fill[2]} ${p.fill[1]}.`, messages: [{ name: p.fill[0], channel: "sms", text: `Bonjour ${p.fill[0]}, une place s'est libérée aujourd'hui à ${h(p.lost)}. Elle vous intéresse ? Répondez ou réservez ici : veanio.fr/votre-nom` }] });
  if (step >= 6 && !did.wrote) out.push({ ...base, id: "retour", kind: "relance", title: "Trois personnes ne sont pas revenues", why: `${p.back.map(([n, s]) => `${n}, ${s}`).join(". ")}.`, messages: p.back.map(([name]) => ({ name, channel: "sms" as const, text: "Bonjour, cela fait un moment ! Si vous voulez revenir, mes créneaux sont ici : veanio.fr/votre-nom" })) });
  if (step >= 7 && !did.gift) out.push({ ...base, id: "carte", kind: "tampon", title: `${p.loyal.name} : il ne manque qu'un tampon`, why: `${p.loyal.line}. À la clé : ${p.loyal.gift.charAt(0).toLowerCase()}${p.loyal.gift.slice(1)}.`, verb: "Ajouter le tampon" });
  return out;
}
/** Ce qui change dans la journée quand on accepte ou refuse une carte. */
export function decider(id: string, oui: boolean, w: Monde): { effet: Partial<Did>; dit: string } {
  const { p } = w;
  if (id === "appel") return { effet: { recall: oui ? "call" : "wait" }, dit: "C'est noté comme rappelé." };
  if (id === "place") return { effet: { fill: oui }, dit: `${p.fill[0]} a dit oui, la place est reprise. Ici, c'est une simulation : aucun SMS n'est parti.` };
  if (id === "retour") return { effet: { picked: oui ? p.back.map(([n]) => n) : [], wrote: true }, dit: "Les trois messages sont prêts. Ici, c'est une simulation : aucun SMS n'est parti." };
  return { effet: { gift: true }, dit: `Tampon ajouté. ${p.loyal.gift} pour ${p.loyal.name}.` };
}

function heure(q: string): number | null {
  if (/\bmidi\b/.test(q)) return 720;
  const m = q.match(/\b(\d{1,2})\s*(?:h|:|heures?)\s*(\d{2})?/);
  if (!m) return null;
  let H = Number(m[1]); if (H < 8 && /apres-midi|soir|aprem/.test(q)) H += 12;
  return H > 23 ? null : H * 60 + Number(m[2] ?? 0);
}

export function repondre(phrase: string, w: Monde): Reponse {
  const q = simple(phrase), { p, jour, now, did } = w, reste = suite(w), prochain = reste[0], cartes = idees(w), id = `d${Date.now()}`;
  const connus = [...jour.map(([, n]) => n), p.caller, p.fill[0], ...p.back.map(([n]) => n)];
  const vise = [...new Set(connus)].filter((n) => q.includes(simple(n))).sort((a, b) => b.length - a.length)[0], rdv = vise && jour.find(([, n]) => n === vise), t = heure(q);
  const carte = (summary: string, effet?: Effet): Pick<Reponse, "actions" | "effets"> => ({ actions: [{ id, summary, state: "pending", href: AGENDA }], effets: effet && { [id]: effet } });

  const jourDit = q.match(/\b(demain|lundi|mercredi|jeudi|vendredi|samedi)\b/)?.[1];
  if (jourDit && t !== null && /\b(mets|met|ajoute|place|reserve|cale|prends)\b/.test(q)) {
    const nom = vise ?? phrase.match(/(?:mets|met|ajoute|place|réserve|reserve|cale|prends)\s+(?:moi\s+)?(\p{L}[\p{L}-]+)/iu)?.[1] ?? "Nora", propre = nom.charAt(0).toUpperCase() + nom.slice(1);
    return { text: `${propre}, ${jourDit} à ${h(t)}. Je l'ajoute ? Ici, l'écran ne montre que la journée d'aujourd'hui.`, ...carte(`Rendez-vous : ${propre}, ${p.stops[0][2]}, ${jourDit} à ${h(t)}`) };
  }
  if (/\bdemain\b|\b(lundi|mercredi|jeudi|vendredi|samedi|dimanche)\b|semaine prochaine/.test(q)) return { text: `Dans cette démonstration, je n'ai que la journée d'aujourd'hui. Dans votre espace, j'ai tout votre agenda.${t !== null ? ` Essayez à ${h(t)} aujourd'hui.` : ""}`, suggestions: ["Mes créneaux libres", "Fais-moi mon brief"] };

  if (/retard/.test(q)) {
    const qui = vise ?? prochain?.[1];
    if (!qui) return { text: "Il n'y a plus personne à prévenir aujourd'hui.", suggestions: ESSAIS };
    const min = q.match(/(\d{1,2})\s*min/)?.[1] ?? "10";
    return { text: `Je préviens ${qui} ?`, ...carte(`SMS à ${qui}\nBonjour ${qui}, j'ai environ ${min} minutes de retard. Merci de votre patience, à tout de suite.`) };
  }
  if (/\b(annule|supprime|enleve)/.test(q)) {
    if (!rdv) return { text: "Quel rendez-vous faut-il annuler ?", rows: reste.map(rang), suggestions: reste.slice(0, 2).map(([, n]) => `Annule ${n}`) };
    return { text: `J'annule le rendez-vous de ${vise} ?`, ...carte(`Annuler : ${rdv[1]}, ${rdv[2]}, aujourd'hui à ${h(rdv[0])}`, (d) => ({ hors: [...(d.hors ?? []), vise!] })) };
  }
  const deplace = /\b(decale|deplace|avance|repousse|reporte)/.test(q), ajoute = /\b(mets|met|ajoute|place|reserve|cale|note un rendez-vous|prends)\b/.test(q);
  if (deplace || (ajoute && rdv)) {
    if (!rdv) return { text: "Qui faut-il déplacer ?", rows: reste.map(rang) };
    const l = libres(w, vise);
    if (t === null) return { text: `À quelle heure voulez-vous ${vise} ?`, suggestions: l.filter((_, i) => i % 2 === 0).slice(0, 3).map((m) => `Décale ${vise} à ${h(m)}`) };
    const pris = jour.find(([m, n]) => n !== vise && Math.abs(m - t) < 45);
    if (pris) return { text: `${h(t)} est déjà pris par ${pris[1]}. Je vous propose une autre heure ?`, suggestions: l.filter((_, i) => i % 2 === 0).slice(0, 3).map((m) => `Décale ${vise} à ${h(m)}`) };
    return { text: `${vise}, ${rdv[2]} : je passe de ${h(rdv[0])} à ${h(t)} ?`, ...carte(`Déplacer : ${vise}, ${rdv[2]}, aujourd'hui de ${h(rdv[0])} à ${h(t)}`, (d) => ({ bouge: { ...d.bouge, [vise!]: t } })) };
  }
  if (ajoute) {
    const nom = vise ?? phrase.match(/(?:mets|met|ajoute|place|réserve|reserve|cale|prends)\s+(?:moi\s+)?((?:M\.|Mme|M)?\s?\p{L}[\p{L}-]+)/iu)?.[1]?.trim(), propre = nom && !/^(un|une|le|la|les|moi|rendez)$/i.test(nom) ? nom.charAt(0).toUpperCase() + nom.slice(1) : null, l = libres(w);
    if (!propre) return { text: "Pour qui, et à quelle heure ?", suggestions: l.slice(0, 2).map((m) => `Mets Nora à ${h(m)}`) };
    if (t === null) return { text: `À quelle heure voulez-vous ${propre} ?`, suggestions: l.filter((_, i) => i % 2 === 0).slice(0, 3).map((m) => `Mets ${propre} à ${h(m)}`) };
    const pris = jour.find(([m]) => Math.abs(m - t) < 45);
    if (pris || t < now) return { text: pris ? `${h(t)} est déjà pris par ${pris[1]}.` : `Il est déjà ${h(now)}.`, suggestions: l.filter((_, i) => i % 2 === 0).slice(0, 3).map((m) => `Mets ${propre} à ${h(m)}`) };
    const quoi = p.stops[0][2];
    return { text: `${propre}, ${quoi}, à ${h(t)}. Je l'ajoute ?`, ...carte(`Rendez-vous : ${propre}, ${quoi}, aujourd'hui à ${h(t)}`, (d) => ({ plus: [...(d.plus ?? []), [t, propre, quoi]] })) };
  }
  if (/libre|creneau|trou|dispo|place/.test(q)) { const l = libres(w); return l.length ? { text: `Il vous reste ${nb(l.length, "départ")} possible${l.length > 1 ? "s" : ""} aujourd'hui, sans gêner personne.`, rows: l.filter((_, i) => i % Math.ceil(l.length / 4) === 0).slice(0, 4).map((m) => ({ title: h(m), sub: "Libre", href: AGENDA })), suggestions: l.slice(0, 1).map((m) => `Mets Nora à ${h(m)}`) } : { text: "La journée est pleine, ou terminée.", suggestions: ESSAIS.slice(0, 2) }; }
  if (/organise|optimise|ma journee ideale/.test(q)) {
    if (!reste.length) return { text: "La journée est terminée. Rien à organiser.", suggestions: ESSAIS.slice(0, 2) };
    const l = libres(w);
    return { text: `Voici votre journée dans l'ordre.${l.length ? ` J'y vois du temps libre autour de ${h(l[Math.floor(l.length / 2)])}.` : ""}${cartes.length ? ` Commencez par ceci : ${cartes[0].title.charAt(0).toLowerCase()}${cartes[0].title.slice(1)}` : ""}`, rows: reste.map(rang), suggestions: ["As-tu des idées ?", "Mes créneaux libres"] };
  }
  if (/pas revenu|perdu|relance|inactif|revien/.test(q)) return { text: "Trois personnes ne sont pas revenues depuis un moment.", rows: p.back.map(([n, s]) => ({ title: n, sub: s.charAt(0).toUpperCase() + s.slice(1), href: CLIENTS })), ...(did.wrote ? { suggestions: ESSAIS.slice(0, 2) } : carte(`SMS à ${liste(p.back.map(([n]) => n))}\nBonjour, cela fait un moment ! Si vous voulez revenir, mes créneaux sont ici : veanio.fr/votre-nom`, () => ({ picked: p.back.map(([n]) => n), wrote: true }))) };
  if (/attend|repon|appel|manque|telephone|message/.test(q)) return appelOuvert(w) ? { text: `Un appel de ${h(540)} est resté sans réponse. J'ai envoyé votre lien par SMS.`, rows: [{ title: `Appel manqué à ${h(540)}`, sub: "SMS envoyé, lien pas encore ouvert", href: APPELS }], suggestions: ["Mes créneaux libres"] }
    : { text: did.slot !== undefined ? `Personne n'attend. L'appel de ${h(540)} est devenu un rendez-vous : ${p.caller}, à ${h(did.slot)}.` : "Personne n'attend de réponse.", rows: did.slot !== undefined ? [{ title: `${p.caller}, ${h(did.slot)}`, sub: p.need, href: MESSAGES }] : undefined, suggestions: ["As-tu des idées ?"] };
  if (/idee|propos|remarqu|conseil/.test(q)) return cartes.length ? { text: `J'ai ${cartes.length > 1 ? `${cartes.length} propositions` : "une proposition"} pour vous. Vous décidez, sur la droite ou en revenant à l'écran principal.`, rows: cartes.map((c) => ({ title: c.title, sub: c.why, href: null })) } : { text: "Rien à signaler pour l'instant. Avancez dans la journée : je vous préviens dès que je vois quelque chose.", suggestions: ESSAIS };
  if (vise) { const infos = vise === p.caller ? p.qa.map(([a, b]) => ({ title: b, sub: a, href: CLIENTS })) : []; return { text: rdv ? `${vise} vient aujourd'hui à ${h(rdv[0])} : ${rdv[2]}.${vise === p.caller && did.note ? ` Votre note : ${did.note.charAt(0).toLowerCase()}${did.note.slice(1)}.` : ""}` : `${vise} n'a pas de rendez-vous aujourd'hui.`, rows: infos.length ? infos : undefined, suggestions: rdv && rdv[0] > now ? [`Dis à ${vise} que j'ai 10 minutes de retard`, `Annule ${vise}`] : ESSAIS.slice(0, 2) }; }
  if (/brief|bonjour|salut|resume|bilan|point|journee|rendez-vous|aujourd|agenda|programme|prochain/.test(q)) return {
    text: `Il est ${h(now)}. ${jour.length} rendez-vous aujourd'hui${prochain ? `, le prochain à ${h(prochain[0])} avec ${prochain[1]}` : ", tous passés"}. ${appelOuvert(w) ? "Un appel manqué attend encore." : "Personne n'attend de réponse."}${cartes.length ? ` J'ai ${cartes.length > 1 ? `${cartes.length} propositions` : "une proposition"} pour vous.` : ""}`,
    rows: (reste.length ? reste : jour).map(rang), suggestions: cartes.length ? ["As-tu des idées ?", "Mes créneaux libres"] : ["Mes créneaux libres"] };
  if (/merci|super|parfait|top\b/.test(q)) return { text: "Avec plaisir. Je reste là.", suggestions: ESSAIS };
  return { text: `Dans cette démonstration, je ne connais que la journée de ${p.pro}. Essayez par exemple :`, suggestions: [...ESSAIS, ...(prochain ? [`Dis à ${prochain[1]} que j'ai 10 minutes de retard`] : [])] };
}

/** Chez le pet sitter, le nom est celui de l'animal : c'est sa famille qui écrit et réserve. */
export const client = (p: Play, nom: string) => (p.id === "pet-sitting" ? `La famille de ${nom}` : nom);

/** Ce que Veanio dit à chaque moment, avant et après le geste, et ce qu'il peut faire à la place du visiteur. */
export function guide(w: Monde): { dit: string; faire?: Partial<Did>; bouton?: string } {
  const { p, did, step, jour } = w, a = (avant: string, fait: unknown, apres: string, faire: Partial<Did>, bouton = "Faites-le pour moi") => (fait ? { dit: apres } : { dit: avant, faire, bouton });
  switch (step) {
    case 0: return a(`Bonjour ${p.pro}, je suis Veanio. Je vous accompagne toute la journée. On ouvre votre agenda ?`, did.open, `${jour.length} rendez-vous, le premier à ${h(jour[0]?.[0] ?? 540)} avec ${jour[0]?.[1] ?? p.stops[0][1]}. Travaillez tranquille, je garde un œil sur le reste.`, { open: true }, "Oui, ouvrez-le");
    case 1: return a("Vous avez les mains prises. Laissez sonner, je m'en occupe.", did.rang, "J'ai envoyé votre lien de réservation par SMS. Je le fais après chaque appel manqué.", { rang: true }, "Occupez-vous-en");
    case 2: return a("La personne a reçu le SMS. Vous pouvez la rappeler, ou me laisser surveiller.", did.recall, did.recall === "call" ? "C'est noté comme rappelé. Je l'enlève de votre liste." : "Je surveille. Si elle réserve, vous le verrez tout de suite.", { recall: "wait" }, "Surveillez pour moi");
    case 3: return a(`Passons de l'autre côté. ${client(p, p.caller)} ouvre votre lien et ne voit que vos heures libres.`, did.slot !== undefined, `C'est dans votre agenda, à ${h(did.slot ?? 0)}. Personne d'autre ne peut prendre cette heure.`, { slot: p.slots[1] }, `Prendre ${h(p.slots[1])}`);
    case 4: return a("J'ai rempli sa fiche avec ses réponses. Une note pour la prochaine fois ?", did.note, "C'est noté. Demandez-moi son nom quand vous voulez, je vous la relis.", { note: p.notes[0] }, `Notez « ${p.notes[0]} »`);
    case 5: return a(`${client(p, p.stops.find(([m]) => m === p.lost)![1])} annule. J'ai déjà quelqu'un pour cette place.`, did.fill !== undefined, did.fill ? `${p.fill[0]} prend la place. Rien n'est parti sans votre accord.` : "D'accord, je n'envoie rien. L'heure reste ouverte sur votre page.", { fill: true }, `Proposez à ${p.fill[0]}`);
    case 6: return a("Trois personnes ne sont pas revenues. Je prépare un mot pour chacune ?", did.wrote, "C'est prêt. Vous relisez, vous changez si vous voulez, puis vous envoyez.", { picked: p.back.map(([n]) => n), wrote: true }, "Préparez les trois");
    case 7: return a(`${p.loyal.name} vient souvent : il ne manque qu'un tampon à sa carte.`, did.gift, "Carte pleine, récompense débloquée. Je compte les passages pour vous.", { gift: true }, "Ajoutez le tampon");
    default: return { dit: "Voilà votre journée. Touchez-moi si vous voulez me poser une question dessus." };
  }
}
