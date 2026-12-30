// Page « Assistant » du site. Chaque phrase citée a été essayée telle quelle sur le serveur : ne rien ajouter ici sans la vérifier.
// Les personnes et les montants sont fictifs.
export type Demo = { ask: string; auto?: boolean; uses: number[]; say: string; kind: string; title: string; lines: [string, string][]; ok?: string; done?: string };

/** Les modules autour du cerveau, dans l'ordre d'une horloge. `uses` renvoie à ces rangs. */
export const NODES = ["Agenda", "Clients", "Messages", "Appels", "Avis", "Stock", "Fidélité", "Équipe"] as const;
/** La page du site qui présente chaque fonction, dans le même ordre. */
export const NODE_LINKS = ["/logiciel-prise-de-rendez-vous", "/logiciel-gestion-clients", "/fonctionnalites#messages", "/sms-appel-manque", "/fonctionnalites#avis", "/fonctionnalites#stock", "/carte-de-fidelite-digitale", "/logiciel-planning-equipe"] as const;

export const DEMOS: Demo[] = [
  { ask: "Fais-moi mon brief", uses: [0, 2], say: "3 rendez-vous aujourd'hui, le premier à 9 h avec Inès. Une personne attend votre réponse.", kind: "Votre journée", title: "Mardi", lines: [["09:00", "Inès, coupe"], ["11:30", "Hugo, coupe"], ["14:30", "Manon, couleur"]] },
  { ask: "Mets Manon jeudi à 14 h", uses: [0, 1], say: "Voici ce que je propose. Rien n'est réservé tant que vous ne confirmez pas.", kind: "Rendez-vous", title: "Manon, jeudi à 14 h", lines: [["Prestation", "Coupe"], ["Durée", "40 minutes"]], ok: "Confirmer", done: "C'est réservé." },
  { ask: "Dis à Manon que j'ai dix minutes de retard", uses: [1, 2], say: "Relisez, puis confirmez.", kind: "Message à Manon", title: "« J'ai dix minutes de retard. »", lines: [], ok: "Envoyer", done: "Message envoyé." },
  { ask: "Passe la coupe à 35 €, puis ferme vendredi après-midi", uses: [0, 7], say: "Mission prête : 2 étapes, faites dans l'ordre après votre accord.", kind: "Mission", title: "Deux choses à la suite", lines: [["1", "La coupe passe de 30 € à 35 €"], ["2", "Agenda fermé vendredi après-midi"]], ok: "Valider la mission", done: "2 étapes faites sur 2." },
  { ask: "Un client annule, vous n'avez rien demandé", auto: true, uses: [0, 1, 2], say: "Créneau libéré vendredi à 10 h : 2 clients pourraient le prendre.", kind: "Il a remarqué", title: "Proposer la place à Rita et Hugo ?", lines: [["Rita", "pas revenue depuis 2 mois"], ["Hugo", "déjà venu pour cette prestation"]], ok: "Envoyer", done: "Message envoyé à Rita et Hugo." },
];

export const SAYS: [string, string[]][] = [
  ["Votre agenda", ["Mes créneaux libres", "Décale le rendez-vous de Manon à vendredi 10 h", "Organise ma journée"]],
  ["Vos clients", ["Qui n'est pas revenu depuis deux mois ?", "Ajoute une cliente : Zoé Martin, 06 12 34 56 78", "Qui attend une réponse ?"]],
  ["Votre activité", ["Passe la coupe à 35 €", "Ferme le 14 juillet", "Qui est absent cette semaine ?"]],
  ["Ce qu'il retient", ["Rappelle-moi demain de commander du shampoing", "Retiens que le fournisseur passe le mardi", "Quand un client annule, préviens-moi"]],
];

export const NOTICES: [string, string][] = [
  ["Un créneau se libère", "Il cherche qui pourrait le reprendre et prépare le message."],
  ["Quelqu'un attend depuis 24 heures", "Il prépare une réponse, avec votre lien de réservation."],
  ["Un bon client n'est pas revenu", "Une fois par jour au plus, il vous propose un mot pour lui."],
  ["Un avis n'a pas de réponse", "Il en rédige une. Vous la relisez avant qu'elle soit publique."],
  ["Une journée trop chargée", "Plus de 5 heures sans pause : il vous le signale avant."],
  ["Un client sans rappel demain", "Il ne recevra ni e-mail ni SMS : vous savez qui appeler."],
];

export const LEVELS: [string, string][] = [
  ["Signale", "Il vous dit ce qu'il a vu, rien de plus."],
  ["Prépare", "Le texte est prêt, vous l'envoyez vous-même."],
  ["Demande", "Il attend votre « oui », puis il le fait."],
  ["Fait seul", "Pour ce que vous avez autorisé, entre 8 h et 20 h."],
];

export const QUESTIONS: [string, string][] = [
  ["Faut-il payer en plus ?", "Non. L'assistant est compris dans l'abonnement à 39 € par mois, et dans l'essai gratuit de 14 jours."],
  ["Est-ce une intelligence artificielle ?", "Les demandes courantes (rendez-vous, clients, prix, horaires, messages) sont comprises par les règles de Veanio, sans IA et sans rien envoyer ailleurs. Pour les questions libres, vous pouvez en plus autoriser un modèle d'IA. Il est coupé tant que vous ne l'avez pas accepté."],
  ["Peut-il faire quelque chose sans moi ?", "Seulement ce que vous avez autorisé, sujet par sujet. Il ne paie, ne rembourse et ne débite jamais. Tout ce qu'il fait est noté dans un journal, et vous pouvez le mettre en pause d'un geste."],
  ["Où puis-je lui parler ?", "Dans l'application Android et dans les navigateurs qui savent écouter, comme Chrome ou Safari. Partout ailleurs, vous lui écrivez, et il répond pareil."],
  ["Garde-t-il ma voix ?", "Non. Votre voix est transformée en texte par votre téléphone ou votre navigateur (Google ou Apple). Veanio reçoit seulement le texte et ne garde aucun enregistrement."],
  ["Répond-il au téléphone à ma place ?", "Non, il ne parle pas à vos clients. Quand vous manquez un appel, votre client reçoit un SMS avec votre lien de réservation."],
];
