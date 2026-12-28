// Idées de publications Instagram pour une entreprise : son métier, ses prestations, et notre version des vidéos qui marchent.
// Textes tout prêts, sans service payant et sans rien inventer : ce qui dépend du professionnel reste entre crochets, et la publication
// ne peut pas partir tant qu'un passage n'est pas complété.
import { typo } from "./typo";
import type { Idea, Trend } from "./trends";

export type Facts = { name: string; vertical: string; city: string | null; services: { name: string; price_display: string | null }[]; rating: { average: number; count: number } | null; promo: { name: string; label: string; ends_on: string | null } | null };
export type InstaIdea = Idea & { key: string; care?: string };

type Job = { trade: string; place: string; before: string | null; gesture: string; question: string; mistake: string; tags: string; cta?: string; care?: string };
const FACES = "Une personne reconnaissable ? Demandez son accord avant de publier.";
const KIDS = "Ne montrez ni le visage ni le prénom d'un enfant. Filmez les mains, les objets, la pièce vide.";
/** Un métier par parcours Veanio. « trade » : le nom du métier dans la sélection de vidéos. */
const JOBS: Record<string, Job> = {
  coiffure: { trade: "coiffure", place: "au salon", before: "La même tête, deux heures plus tard.", gesture: "les ciseaux, le peigne, la mèche qui tombe", question: "Tous les combien faut-il venir ?", mistake: "couper sa frange soi-même la veille d'un mariage", tags: "#coiffeur #salondecoiffure", care: FACES },
  ongles: { trade: "ongles", place: "à votre table", before: "Les mêmes mains, une heure plus tard.", gesture: "la lime, la couche de couleur, la finition qui brille", question: "Combien de temps tient une pose ?", mistake: "arracher son vernis semi-permanent", tags: "#prothesisteongulaire #onglerie", care: FACES },
  renovation: { trade: "artisan", place: "sur le chantier", before: "La même pièce, quelques jours plus tard.", gesture: "le niveau qui se stabilise, le dernier coup de pinceau", question: "Combien de temps dure un chantier comme celui-là ?", mistake: "comparer deux devis sans regarder ce qui est compris", tags: "#artisan #renovation", care: "Chez un client, demandez son accord et ne montrez ni l'adresse ni les photos de famille." },
  demenagement: { trade: "artisan", place: "sur un déménagement", before: "Le même salon, à midi et à dix-huit heures.", gesture: "le meuble qu'on emballe, la sangle qu'on serre", question: "Combien de temps à l'avance faut-il réserver ?", mistake: "faire tous ses cartons la veille", tags: "#demenagement #demenageur", care: "Chez un client, demandez son accord et ne montrez ni l'adresse ni les objets de valeur." },
  garage: { trade: "garage", place: "à l'atelier", before: "La pièce usée, et la neuve juste à côté.", gesture: "la clé qui tourne, la pièce neuve qui se met en place", question: "Ce voyant qui s'allume, c'est grave ?", mistake: "attendre que le bruit s'arrête tout seul", tags: "#garageauto #mecanicien", care: "Cachez les plaques d'immatriculation." },
  immobilier: { trade: "tous", place: "en visite", before: "Le même salon, avant et après la préparation de la visite.", gesture: "la clé dans la serrure, les volets qui s'ouvrent", question: "Comment préparer une visite ?", mistake: "visiter un logement sans faire le tour du quartier", tags: "#immobilier #agenceimmobiliere", care: "Demandez l'accord du propriétaire, et ne montrez ni l'adresse ni les photos de famille." },
  menage: { trade: "menage", place: "chez un client", before: "La même cuisine, deux heures plus tard.", gesture: "la vitre avant et après un seul passage", question: "Combien d'heures faut-il prévoir ?", mistake: "mélanger deux produits ménagers", tags: "#menageadomicile #entretien", care: "Chez un client, demandez son accord et ne montrez ni l'adresse ni les photos de famille." },
  garde_enfants: { trade: "garde", place: "à la maison", before: "La table avant l'atelier peinture, puis après.", gesture: "les mains qui préparent un goûter ou une activité", question: "Comment se passe la première garde ?", mistake: "oublier de laisser un deuxième numéro de téléphone", tags: "#babysitter #gardedenfants", care: KIDS },
  creche: { trade: "garde", place: "dans la salle de jeux, avant l'arrivée des enfants", before: "La salle de jeux le matin, puis le soir.", gesture: "les jeux qu'on installe, les petits manteaux accrochés", question: "Comment se passe l'adaptation ?", mistake: "attendre la fin du congé maternité pour chercher une place", tags: "#creche #petiteenfance", cta: "Pour nous rencontrer, le lien est dans la bio.", care: KIDS },
  pet_sitting: { trade: "animaux", place: "en promenade", before: "Avant la promenade. Après la promenade.", gesture: "la laisse qu'on accroche, la gamelle qu'on remplit", question: "Comment se passe la première rencontre ?", mistake: "oublier de parler des petites peurs de son animal", tags: "#petsitter #gardedanimaux", care: "Demandez l'accord du propriétaire, et ne dites pas que sa maison est vide." },
  bien_etre: { trade: "tous", place: "au cabinet", before: null, gesture: "la serviette chaude, la lumière qu'on baisse, les mains", question: "Comment se passe une première séance ?", mistake: "arriver en courant, cinq minutes en retard", tags: "#bienetre #detente", care: "N'annoncez aucun effet sur la santé, et ne filmez jamais une personne en séance sans son accord écrit." },
  coaching: { trade: "tous", place: "en séance", before: null, gesture: "le carnet qui s'ouvre, une question notée à la main", question: "Comment se passe la première séance ?", mistake: "vouloir tout changer la même semaine", tags: "#coaching #accompagnement", care: "Ne racontez jamais la séance d'une personne, même sans son nom, sans son accord." },
  sport: { trade: "tous", place: "à la salle ou dehors", before: null, gesture: "le pied qui se place, la main qui corrige une posture", question: "Par où commencer quand on reprend ?", mistake: "se donner à fond dès le premier jour", tags: "#coachsportif #remiseenforme", care: FACES },
  generique: { trade: "tous", place: "sur votre lieu de travail", before: "Avant. Et après.", gesture: "vos mains et vos outils", question: "Comment se passe un premier rendez-vous ?", mistake: "attendre le dernier moment pour réserver", tags: "#independant #artisanat", care: FACES },
};
export const jobOf = (vertical: string): Job => JOBS[vertical] ?? JOBS.generique;

const BIO = "Pour réserver, le lien est dans la bio.";
const flat = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
/** Deux mots-dièse de métier et la ville : c'est elle qui amène des clients proches. */
const tagsOf = (f: Facts) => [jobOf(f.vertical).tags, f.city && flat(f.city) ? `#${flat(f.city)}` : ""].filter(Boolean).join(" ");
const day = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });

/** Idées du métier et de l'espace de l'entreprise. « n » fait tourner les prestations d'une semaine à l'autre. */
export function ownIdeas(f: Facts, n = 0): InstaIdea[] {
  const j = jobOf(f.vertical), cta = j.cta ?? BIO, tags = tagsOf(f), s = f.services.length ? f.services[n % f.services.length] : null;
  const out: (Omit<InstaIdea, "caption"> & { text: string } | null)[] = [
    f.promo ? { key: "promo", label: `Votre promotion : ${f.promo.name}`, why: "Une offre avec une date de fin donne une raison de réserver maintenant.", hook: `${f.promo.name} : ${f.promo.label}`,
      shots: [`Une belle photo du résultat, prise ${j.place}.`, "Écrivez l'offre en gros sur l'image, en cinq mots au plus.", f.promo.ends_on ? "Ajoutez la date de fin en dessous." : "Ajoutez votre ville en dessous."],
      text: `${f.promo.name} : ${f.promo.label}${f.promo.ends_on ? `, jusqu'au ${day(f.promo.ends_on)}` : ""}.\n\n${cta}` } : null,
    j.before ? { key: "avant_apres", label: "Avant, après", why: "On compare malgré soi, et on regarde jusqu'au bout pour voir le résultat.", hook: "Avant. Et après.",
      shots: [`Avant de commencer, filmez trois secondes ${j.place}, sans bouger.`, "À la fin, reprenez la même place, le même cadre et la même lumière.", "Montrez le résultat en premier pendant une seconde, puis l'avant, puis l'après."], text: `${j.before}\n\n${cta}` } : null,
    { key: "geste", label: "Le geste qu'on ne voit jamais", why: "Les gros plans et les vrais bruits du métier se regardent en boucle.", hook: "Montez le son.",
      shots: [`Filmez en très gros plan : ${j.gesture}.`, "Trois plans de deux secondes, téléphone posé ou bien tenu.", "Gardez le vrai bruit, sans musique.", "Terminez par le résultat, vu de plus loin."], text: `Le détail qu'on ne remarque jamais quand on est client.\n\n${cta}` },
    { key: "question", label: "La question qu'on vous pose", why: "Vos clients se la posent aussi : ils gardent la vidéo ou l'envoient à quelqu'un.", hook: `« ${j.question} »`,
      shots: [`Face caméra ${j.place}, posez la question comme un client.`, "Répondez en une phrase, tout de suite.", "Donnez un exemple vécu, sans citer personne."], text: `« ${j.question} »\n\nMa réponse : [votre réponse en une phrase].\n\nUne autre question ? Posez-la en commentaire.` },
    { key: "erreur", label: "L'erreur à éviter", why: "On regarde pour vérifier qu'on ne la fait pas.", hook: "L'erreur que je vois toutes les semaines",
      shots: ["Dites l'erreur dès la première seconde, sans vous moquer.", `Montrez-la ${j.place}, ou avec un objet.`, "Montrez ce qu'il faut faire à la place."], text: `L'erreur que je vois souvent : ${j.mistake}.\n\nÀ la place : [votre conseil en une phrase].\n\nEnregistrez cette vidéo pour vous en souvenir.` },
    s ? { key: "prestation", label: `Votre prestation : ${s.name}`, why: "Savoir comment ça se passe et combien ça coûte rassure avant de réserver.", hook: `${s.name}, comment ça se passe ?`,
      shots: ["L'arrivée : la porte, l'accueil, l'endroit où l'on s'installe.", `Trois moments de la prestation, ${j.place}.`, "Le résultat, puis votre sourire."], text: `${s.name}, comment ça se passe ?\n\n[Racontez les étapes en une ou deux phrases].${s.price_display ? `\n\nTarif : ${s.price_display}.` : ""}\n\n${cta}` } : null,
    { key: "journee", label: "Une journée avec vous", why: "On aime voir l'envers du décor, et on se souvient de la personne.", hook: "Une journée avec moi, en vingt secondes",
      shots: ["Le matin : le café, la lumière qu'on allume.", `Cinq plans très courts ${j.place}, à des heures différentes.`, "Écrivez l'heure sur chaque plan.", "Le soir : on range, on ferme."], text: `Une journée comme les autres.\n\nLe moment que je préfère : [lequel, et pourquoi].\n\n${cta}` },
    { key: "presentation", label: "Qui s'occupe de vous", why: "On réserve plus facilement chez quelqu'un dont on connaît le visage.", hook: "On ne s'est pas encore présentés",
      shots: [`Regardez la caméra, ${j.place}, avec une bonne lumière devant vous.`, "Dites votre prénom, votre métier et votre ville.", "Racontez en une phrase pourquoi vous l'avez choisi."], text: `Bonjour, moi c'est [votre prénom], de ${f.name}${f.city ? ` à ${f.city}` : ""}.\n\nCe métier, je l'ai choisi parce que [votre raison].\n\n${cta}` },
    f.rating && f.rating.count >= 3 && f.rating.average >= 4 ? { key: "avis", label: "Merci pour vos avis", why: "Des avis vérifiés rassurent plus que n'importe quel argument.", hook: `${f.rating.average.toLocaleString("fr-FR")} sur 5`,
      shots: ["Une photo de vous ou de l'équipe, souriants.", "Écrivez la note en grand sur l'image.", "N'affichez pas le nom d'un client sans son accord."], text: `${f.rating.average.toLocaleString("fr-FR")} sur 5, avec ${f.rating.count} avis laissés après un vrai rendez-vous.\n\nMerci à vous.\n\n${cta}` } : null,
    { key: "place", label: "Une place s'est libérée", why: "À publier seulement quand c'est vrai : l'annonce est courte, et elle remplit l'agenda.", hook: "Une place vient de se libérer",
      shots: [`Une photo de la place vide, ${j.place}.`, "Écrivez le jour et l'heure en grand.", "Supprimez la publication quand la place est prise."], text: `Une place vient de se libérer : [jour et heure].\n\nPour la prendre, le lien est dans la bio.` },
  ];
  return out.flatMap((i) => (i ? [typo({ key: i.key, label: i.label, why: i.why, hook: i.hook, shots: i.shots, caption: `${i.text}\n\n${tags}`, care: j.care })] : []));
}

// Notre version de chaque vidéo repérée (voir trends.ts), cette fois pour les clients de l'entreprise : on sourit avec eux, jamais contre eux.
const VERSIONS: Record<string, { label: string; why: string; hook: string; shots: (j: Job) => string[]; text: string; cta?: string | null }> = {
  retard: { label: "« Je suis à deux minutes ! »", why: "Tout le monde a déjà dit cette phrase.", hook: "« J'arrive, je suis à deux minutes ! »",
    shots: (j) => [`Tout est prêt ${j.place}. L'horloge marque l'heure du rendez-vous.`, "Le téléphone sonne : « Je suis à deux minutes ! » Vous souriez.", "Montage rapide : vous rangez, vous arrosez la plante, vous rangez encore. L'horloge avance.", "La porte s'ouvre : « Vous voyez, deux minutes. »"], text: "Les deux minutes les plus longues de la journée.\n\nUn empêchement ? Prévenez-nous, on trouve un autre créneau." },
  fermeture: { label: "Cinq minutes avant la fermeture", why: "La scène se comprend en une seconde, et on veut voir la fin.", hook: "18 h 55. La porte s'ouvre.",
    shots: (j) => [`Vous rangez ${j.place}, déjà en manteau.`, "Quelqu'un entre : « C'est rapide, promis. »", "Regard vers la caméra. Silence. On entend l'horloge.", "Vous retirez votre manteau en souriant : « Allez, entrez. »"], text: "On a tous quelqu'un qu'on n'arrive pas à laisser dehors.\n\nPour être sûr d'avoir votre place, réservez à l'avance : le lien est dans la bio.", cta: null },
  personnage: { label: "Un personnage qui revient", why: "Un personnage attachant donne envie de voir l'épisode suivant.", hook: "Voici Monique. Elle vient « juste pour un renseignement ».",
    shots: (j) => [`Vous jouez les deux rôles ${j.place} : vous, et Monique avec un foulard.`, "Monique demande un renseignement, puis raconte ses vacances.", "L'horloge tourne. Elle en est à son neveu.", "Elle repart ravie : « Je reviens demain, j'ai oublié ma question. »"], text: "On a tous une Monique, et on l'adore.\n\nC'est qui, la vôtre ? Dites-le en commentaire.", cta: null },
  reponse: { label: "Et si on répondait comme vous ?", why: "Inverser les rôles surprend, sans attaquer personne.", hook: "Si je répondais au téléphone comme mes clients",
    shots: (j) => [`Vous décrochez ${j.place} : « Allô ? » Cinq secondes de silence. « Je vous rappelle. »`, "« Vous êtes disponible quand ? » Réponse : « En semaine. Ou pas. »", "Un message arrive. Vous le lisez, vous reposez le téléphone.", "Vous éclatez de rire, face caméra."], text: "On vous taquine parce qu'on vous aime bien." },
  creneau: { label: "Le créneau impossible", why: "Le dialogue tourne en rond : on reste pour voir qui va craquer.", hook: "« Samedi 10 h ? — Complet. — Alors samedi 10 h. »",
    shots: (j) => [`Vous jouez les deux rôles ${j.place} : le client au téléphone, et vous.`, "« J'ai mardi 14 h, ou jeudi 9 h. — Parfait. Samedi 10 h, donc. »", "Vous proposez midi, le soir, Noël. « Et samedi, vers 10 h ? »", "Le client ouvre votre page et choisit un créneau libre : « Ah, mardi 14 h, très bien. »"], text: "Certaines conversations peuvent durer trois jours.\n\nNos créneaux libres sont affichés jour et nuit : le lien est dans la bio.", cta: null },
  expert: { label: "Le cousin qui s'y connaît", why: "Tout le monde a ce cousin, et on l'envoie à quelqu'un.", hook: "Il est venu avec son cousin. Son cousin s'y connaît.",
    shots: (j) => [`Vous travaillez ${j.place}. Le client arrive, suivi du cousin, les bras croisés.`, "Le cousin hoche la tête : « Moi, j'aurais pas fait comme ça. »", "Vous lui tendez l'outil : « Allez-y. » Long silence.", "Le cousin regarde le résultat : « … Pas mal. »"], text: "On a tous un cousin qui s'y connaît.\n\nEnvoyez cette vidéo au vôtre.", cta: null },
  blague: { label: "La blague du vendredi", why: "Très courte et facile à envoyer : c'est ce qui la fait circuler.", hook: "La blague du vendredi",
    shots: (j) => [`Face caméra ${j.place}, très sérieux, sans bouger. Quinze secondes en tout.`, "« Un client m'a dit : je vous rappelle dans cinq minutes. »", "Pause. Vous regardez votre montre.", "« C'était en mars. »"], text: "Il rappelle bientôt, c'est sûr.\n\nUne blague tous les vendredis : abonnez-vous pour la prochaine.", cta: null },
  absurde: { label: "Le service absurde", why: "Une idée ridicule présentée avec un grand sérieux.", hook: "Nouveau : la prestation par télépathie",
    shots: (j) => [`${j.place[0].toUpperCase()}${j.place.slice(1)}, ton de publicité haut de gamme : « Chez nous, plus besoin de venir. Pensez-y très fort. »`, "Vous fermez les yeux, une main vers la caméra. Très long silence.", "Le client regarde dans un miroir ou autour de lui : rien n'a changé.", "« C'est subtil. »"], text: "On a testé la télépathie. Résultats mitigés.\n\nOn continue à l'ancienne : vous venez, on s'occupe du reste." },
  limite: { label: "Ce que je refuse de faire", why: "Une prise de position honnête : chacun donne son avis.", hook: "Ce que je refuse de faire, même si on insiste",
    shots: (j) => [`Face caméra ${j.place}, calmement.`, "Dites la demande, sans citer personne.", "Expliquez pourquoi vous dites non : c'est pour protéger le client.", "Dites ce que vous proposez à la place."], text: "Bien faire son métier, c'est parfois dire non.\n\nCe que je refuse : [la demande]. Ce que je propose à la place : [votre solution].\n\nVous auriez fait quoi ?", cta: null },
  lapin: { label: "Le rendez-vous oublié", why: "La scène est drôle, et le message passe tout seul.", hook: "14 h : personne. 14 h 20 : toujours personne.",
    shots: (j) => [`Vous attendez ${j.place}, tout est en place. Horloge : 14 h.`, "Montage rapide : un balai recoiffé, les carreaux comptés, une plante saluée.", "15 h. Un message arrive : « Ah, c'était aujourd'hui ? »", "Vous souriez, et vous proposez un autre jour."], text: "Un rendez-vous oublié, ça arrive.\n\nUn petit message suffit : la place fera plaisir à quelqu'un d'autre." },
  autre: { label: "Le format à reprendre", why: "Regardez les trois premières secondes : c'est là que la vidéo gagne son public.", hook: "Vous n'imaginez pas ce qu'on me demande",
    shots: (j) => [`Reprenez la construction de la vidéo ${j.place} : même rythme, même nombre de plans.`, "Remplacez la situation par une scène de votre quotidien.", "Finissez sur un regard ou un silence."], text: "[Racontez la scène en une phrase]." },
};
export function version(t: Trend, f: Facts): InstaIdea {
  const v = VERSIONS[t.theme] ?? VERSIONS.autre, j = jobOf(f.vertical), cta = v.cta === null ? "" : `\n\n${j.cta ?? BIO}`;
  return typo({ key: `video-${t.theme}`, label: v.label, why: v.why, hook: v.hook, shots: v.shots(j), caption: `${v.text}${cta}\n\n${tagsOf(f)}`, care: FACES });
}
/** Les vidéos de son métier d'abord, puis les autres : le format compte plus que le métier. */
export const forJob = (l: Trend[], vertical: string) => { const t = jobOf(vertical).trade; return [...l.filter((x) => x.trade === t), ...l.filter((x) => x.trade !== t)]; };

/** Le plan de tournage gardé avec le brouillon. */
export const brief = (i: InstaIdea, url?: string) => [`Accroche : ${i.hook}`, i.shots.map((s, k) => `${k + 1}. ${s}`).join("\n"), i.care ?? "", url ? `Vidéo de départ : ${url}` : ""].filter(Boolean).join("\n\n");

const HOURS: Record<string, [number, number]> = { "le matin": [9, 0], "le midi": [12, 15], "l'après-midi": [16, 0], "le soir": [18, 30] };
/** Trois publications sur les six prochains jours, à l'heure qui marche le mieux pour ce compte (le soir, tant qu'on ne sait pas). */
export function week(ideas: InstaIdea[], used: string[], slot: string | undefined, from = new Date()): { idea: InstaIdea; at: Date }[] {
  const first = (s: string) => s.trim().split("\n")[0], seen = new Set(used.map(first)), pool = ideas.filter((i) => i.key !== "place");
  const fresh = pool.filter((i) => !seen.has(first(i.caption))), turn = Math.floor(from.getTime() / 604_800_000);
  const lead = fresh.filter((i) => i.key === "promo"), rest = fresh.filter((i) => i.key !== "promo");
  const list = [...lead, ...rest.slice((turn * 3) % Math.max(1, rest.length)), ...rest.slice(0, (turn * 3) % Math.max(1, rest.length))].slice(0, 3);
  const [h, m] = HOURS[slot ?? "le soir"] ?? HOURS["le soir"];
  return list.map((idea, k) => { const at = new Date(from); at.setDate(at.getDate() + 1 + k * 2); at.setHours(h, m, 0, 0); return { idea, at }; });
}
