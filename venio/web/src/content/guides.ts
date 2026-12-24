import { typo } from "@/lib/typo";
// Guides de la page Ressources. Conseils pratiques, sans chiffre de marché ni statistique invérifiable.
export type Guide = {
  slug: string; title: string; summary: string; minutes: number;
  seo?: string;                    // balise <title> si le titre de l'article est trop long (≤ 53 caractères)
  published: string; updated: string;
  pages: [string, string][];       // pages Veanio liées au sujet : [adresse, texte du lien]
  related: string[];               // autres guides à lire ensuite
  sections: { title: string; paragraphs: string[]; list?: string[] }[];
};

export const GUIDES: Guide[] = typo([
  {
    slug: "reduire-les-appels-manques",
    title: "Réduire les appels manqués quand on travaille sur le terrain",
    summary: "Renvoi d'appel, message d'accueil, rappel rapide : les réglages qui évitent de perdre un prospect pendant un chantier ou une intervention.",
    minutes: 5,
    seo: "Appels manqués : comment perdre moins de clients",
    published: "2026-11-18", updated: "2026-11-18",
    pages: [["sms-appel-manque", "Le SMS automatique après un appel manqué"], ["logiciel-rendez-vous-artisan", "Veanio pour les artisans"], ["logiciel-rendez-vous-plombier", "Veanio pour les plombiers"], ["logiciel-rendez-vous-electricien", "Veanio pour les électriciens"]],
    related: ["codes-renvoi-appel-non-reponse", "message-repondeur-professionnel"],
    sections: [
      { title: "Comprendre pourquoi on manque des appels", paragraphs: [
        "Sur un chantier, au volant ou en rendez-vous, décrocher n'est pas toujours possible ni prudent. Le problème n'est pas l'appel manqué lui-même, mais ce qui se passe ensuite : un prospect qui tombe sur une messagerie appelle souvent le concurrent suivant.",
        "L'objectif est donc double : donner une réponse immédiate à l'appelant, et vous permettre de traiter la demande au moment où vous êtes disponible." ] },
      { title: "Les réglages à faire sur votre ligne", paragraphs: ["La plupart des opérateurs permettent un renvoi conditionnel, activé uniquement quand vous ne décrochez pas :"],
        list: ["Renvoi sur non-réponse : l'appel est transféré après quelques sonneries.", "Renvoi sur occupation : quand vous êtes déjà en ligne.", "Renvoi si injoignable : téléphone éteint ou sans réseau."] },
      { title: "Un message d'accueil qui oriente", paragraphs: [
        "Si l'appel aboutit sur une messagerie, dites clairement ce qui va se passer : « vous allez recevoir un SMS pour décrire votre besoin et réserver un créneau », plutôt que « laissez un message ». Un prospect préfère une action simple à un message vocal qu'il n'est pas sûr de voir traité." ] },
      { title: "Rappeler vite, et seulement quand c'est utile", paragraphs: [
        "Gardez un créneau dans la journée pour rappeler les appels sans demande associée. Pour les autres, la demande écrite (besoin, photos, adresse) vous permet de rappeler en sachant déjà de quoi il s'agit, ou de ne pas rappeler du tout si le rendez-vous est déjà pris." ] },
      { title: "Mesurer", paragraphs: [
        "Comptez sur un mois les appels manqués, les demandes obtenues et les rendez-vous qui en découlent. C'est le seul moyen de savoir si vos réglages fonctionnent : Veanio affiche ces chiffres pour la récupération des appels manqués." ] },
    ],
  },
  {
    slug: "preparer-une-visite-technique",
    title: "Préparer une visite technique avant de se déplacer",
    summary: "Les informations à demander avant de vous déplacer chez un client, pour arriver préparé et éviter les visites inutiles.",
    minutes: 4,
    published: "2026-11-18", updated: "2026-11-18",
    pages: [["logiciel-rendez-vous-artisan", "Veanio pour les artisans"], ["logiciel-rendez-vous-menuisier", "Veanio pour les menuisiers"], ["logiciel-rendez-vous-cuisiniste", "Veanio pour les cuisinistes"], ["logiciel-rendez-vous-demenageur", "Veanio pour les déménageurs"], ["logiciel-rendez-vous-electricien", "Veanio pour les électriciens"], ["logiciel-rendez-vous-plombier", "Veanio pour les plombiers"]],
    related: ["organiser-son-agenda-creneaux-durees", "reduire-les-absences-aux-rendez-vous"],
    sections: [
      { title: "Ce qu'il faut savoir avant de partir", paragraphs: ["Chaque déplacement coûte du temps. Avant une visite, quelques informations suffisent souvent à préparer le bon matériel, le bon interlocuteur, ou à se rendre compte qu'un appel suffit :"],
        list: ["La nature précise des travaux ou du besoin.", "Les dimensions ou la surface approximative.", "Le type de logement et son ancienneté (utile notamment pour la TVA applicable aux travaux).", "Le délai souhaité, et si le client se renseigne seulement.", "Des photos de l'existant.", "L'adresse exacte et les conditions d'accès."] },
      { title: "Poser les questions sans décourager", paragraphs: [
        "Un long formulaire fait fuir. Posez une question à la fois, proposez des choix plutôt que du texte libre, et rendez les questions sensibles facultatives (budget, photos). Expliquez pourquoi vous demandez : « cela nous aide à préparer votre devis »." ] },
      { title: "Orienter vers le bon rendez-vous", paragraphs: [
        "Toutes les demandes ne méritent pas une visite. Un client qui « se renseigne » sera mieux servi par un appel court ; un projet complet, photos à l'appui, justifie un déplacement. Prévoyez ces règles dans votre parcours plutôt que de trier à la main." ] },
    ],
  },
  {
    slug: "reduire-les-absences-aux-rendez-vous",
    title: "Réduire les absences aux rendez-vous",
    summary: "Confirmation immédiate, rappel la veille, report facile : ce qui aide réellement un client à venir, ou à prévenir.",
    minutes: 4,
    published: "2026-11-18", updated: "2026-11-18",
    pages: [["logiciel-prise-de-rendez-vous", "Le logiciel de prise de rendez-vous"], ["logiciel-gestion-clients", "La gestion de clients"], ["logiciel-rendez-vous-coiffeur", "Veanio pour les coiffeurs"], ["logiciel-rendez-vous-prothesiste-ongulaire", "Veanio pour les prothésistes ongulaires"], ["logiciel-rendez-vous-garage", "Veanio pour les garages"], ["logiciel-reservation-creche", "Veanio pour les crèches"]],
    related: ["organiser-son-agenda-creneaux-durees", "sms-clients-ce-que-dit-la-loi"],
    sections: [
      { title: "Confirmer tout de suite, par écrit", paragraphs: [
        "Une confirmation reçue dans la minute, avec la date, l'heure, l'adresse et un fichier à ajouter à l'agenda, ancre le rendez-vous. Un client qui n'a rien reçu doute de sa réservation." ] },
      { title: "Rappeler au bon moment", paragraphs: [
        "Un rappel la veille laisse le temps de s'organiser, ou de prévenir. Envoyez-le par email, et par SMS uniquement si le client l'a accepté." ] },
      { title: "Rendre le report plus simple que l'oubli", paragraphs: [
        "Un client empêché qui doit appeler pour décaler a de bonnes chances de ne rien faire. Un lien pour reporter ou annuler en deux clics transforme une absence en créneau libéré, que quelqu'un d'autre pourra réserver. Fixez un délai minimum (par exemple 24 heures) pour garder la maîtrise de votre planning." ] },
      { title: "Suivre le taux d'absence", paragraphs: [
        "Marquez les rendez-vous « absent » dans votre agenda : sur quelques mois, vous verrez si vos rappels fonctionnent, et pour quelles prestations." ] },
    ],
  },
  {
    slug: "codes-renvoi-appel-non-reponse",
    title: "Renvoi d'appel sur non-réponse : les codes à taper sur votre mobile",
    summary: "Les codes standard pour renvoyer vos appels quand vous ne décrochez pas, êtes occupé ou injoignable, et comment les annuler.",
    minutes: 4,
    seo: "Codes de renvoi d'appel sur non-réponse (mobile)",
    published: "2026-12-08", updated: "2026-12-08",
    pages: [["sms-appel-manque", "Le SMS automatique après un appel manqué"]],
    related: ["message-repondeur-professionnel", "reduire-les-appels-manques"],
    sections: [
      { title: "Trois renvois conditionnels", paragraphs: [
        "Le renvoi conditionnel ne transfère l'appel que dans une situation précise. Vos clients appellent toujours votre numéro habituel ; si vous décrochez, rien ne change.",
        "Sur la plupart des mobiles et des opérateurs français, ces codes se tapent comme un numéro, puis on appuie sur la touche d'appel :" ],
        list: ["Sur non-réponse : **61*numéro#", "Si occupé : **67*numéro#", "Si injoignable (éteint, sans réseau) : **62*numéro#", "Les trois à la fois : **004*numéro#"] },
      { title: "Choisir le délai avant le renvoi", paragraphs: [
        "Pour le renvoi sur non-réponse, on peut souvent préciser le nombre de secondes avant le transfert : **61*numéro**20# renvoie après 20 secondes. Les valeurs acceptées vont en général de 5 à 30 secondes, par pas de 5.",
        "Trop court, vous n'avez pas le temps de décrocher ; trop long, l'appelant raccroche. Une vingtaine de secondes est un bon point de départ." ] },
      { title: "Vérifier et annuler", paragraphs: ["Pour savoir si un renvoi est actif, ou l'annuler :"],
        list: ["Vérifier le renvoi sur non-réponse : *#61#", "Annuler le renvoi sur non-réponse : ##61#", "Annuler tous les renvois : ##002#"] },
      { title: "Bon à savoir", paragraphs: [
        "Certains opérateurs facturent les appels renvoyés vers un numéro extérieur, et certaines offres ne permettent pas tous les renvois : vérifiez votre forfait. Les réglages du téléphone (menu Téléphone, puis Renvoi d'appel) font la même chose que ces codes.",
        "Avec Veanio, le numéro vers lequel renvoyer vos appels est indiqué dans les réglages des appels manqués de votre espace." ] },
    ],
  },
  {
    slug: "message-repondeur-professionnel",
    title: "Message de répondeur professionnel : exemples pour artisans et salons",
    summary: "Ce qu'un bon message d'annonce doit dire, et des exemples à reprendre pour un artisan, un salon de coiffure ou une prothésiste ongulaire.",
    minutes: 4,
    seo: "Message de répondeur professionnel : 3 exemples",
    published: "2026-12-08", updated: "2026-12-08",
    pages: [["sms-appel-manque", "Le SMS automatique après un appel manqué"], ["logiciel-rendez-vous-garage", "Veanio pour les garages"]],
    related: ["codes-renvoi-appel-non-reponse", "reduire-les-appels-manques"],
    sections: [
      { title: "Ce que le message doit dire", paragraphs: ["Un appelant qui tombe sur votre messagerie veut savoir trois choses, en moins de quinze secondes :"],
        list: ["Qu'il a appelé la bonne entreprise.", "Pourquoi vous ne répondez pas (sur un chantier, avec un client), sans vous excuser trop longtemps.", "Ce qu'il doit faire maintenant, et ce qui va se passer ensuite."] },
      { title: "Exemple pour un artisan", paragraphs: [
        "« Bonjour, vous êtes bien chez Martin Rénovation. Je suis sur un chantier et ne peux pas décrocher. Vous allez recevoir un SMS avec un lien pour décrire votre projet et choisir un rendez-vous. Pour une urgence, laissez votre nom et votre numéro, je vous rappelle dans la journée. »" ] },
      { title: "Exemple pour un salon de coiffure", paragraphs: [
        "« Bonjour, Salon Clara, nous sommes avec une cliente. Pour prendre rendez-vous, ouvrez le lien que vous allez recevoir par SMS : vous verrez nos créneaux libres et nos prix. À très vite ! »" ] },
      { title: "Exemple pour une prothésiste ongulaire", paragraphs: [
        "« Bonjour, c'est Léa, je suis en pleine pose. Vous recevez un SMS avec mon lien de réservation : choisissez votre prestation et votre créneau, vous pouvez même joindre une photo d'inspiration. Merci ! »" ] },
      { title: "Les erreurs à éviter", paragraphs: [],
        list: ["Un message de plus de 20 secondes : l'appelant raccroche avant la fin.", "« Laissez un message » sans dire quand vous rappellerez.", "Annoncer un SMS qui n'arrive pas : testez en appelant votre propre ligne.", "Un fond sonore de chantier ou de salon : enregistrez au calme."] },
    ],
  },
  {
    slug: "fiche-google-lien-de-reservation",
    title: "Fiche Google : ajouter un lien de réservation, étape par étape",
    summary: "Où coller votre lien de prise de rendez-vous sur votre fiche d'établissement Google, que faire si l'option n'apparaît pas, et comment bien remplir le reste.",
    minutes: 6,
    seo: "Ajouter un lien de réservation sur sa fiche Google",
    published: "2026-12-08", updated: "2026-12-24",
    pages: [["logiciel-prise-de-rendez-vous", "Le logiciel de prise de rendez-vous"], ["logiciel-rendez-vous-coiffeur", "Veanio pour les coiffeurs"], ["logiciel-rendez-vous-barbier", "Veanio pour les barbiers"], ["logiciel-rendez-vous-agence-immobiliere", "Veanio pour les agences immobilières"], ["logiciel-reservation-menage-domicile", "Veanio pour le ménage à domicile"]],
    related: ["obtenir-des-avis-clients", "lien-de-reservation-instagram-facebook"],
    sections: [
      { title: "Pourquoi c'est la première chose à faire", paragraphs: [
        "Quand un client tape le nom de votre commerce ou « coiffeur près de chez moi », Google affiche d'abord des fiches d'établissement sur la carte, avant les sites. Si un lien de réservation y figure, il peut prendre rendez-vous sans appeler, même quand vous êtes occupé ou fermé." ] },
      { title: "Ajouter le lien de réservation", paragraphs: ["Depuis le compte Google qui gère votre fiche :"],
        list: ["Ouvrez votre fiche d'établissement : recherchez le nom de votre entreprise une fois connecté, ou passez par business.google.com.", "Choisissez « Réservations ». Dans Google Maps : « Modifier le profil », puis « Réservations ».", "Touchez « Ajouter un lien » et collez votre lien. Dans Veanio, le bouton « Ajouter à ma fiche Google » (Ma page → Partager) le copie et ouvre Google pour vous.", "Enregistrez. Si d'autres liens sont déjà présents, choisissez « Définir un lien préféré » pour mettre le vôtre en avant.", "Ouvrez votre fiche depuis un autre téléphone et faites une réservation d'essai."] },
      { title: "Si l'option « Réservations » n'apparaît pas", paragraphs: [
        "Google ne la propose que pour certaines catégories d'établissement. Vérifiez d'abord que votre catégorie principale correspond bien à votre métier.",
        "À défaut, mettez votre lien de réservation dans le champ « Site web » si vous n'avez pas de site : votre page Veanio présente vos prestations, vos horaires et votre adresse. Reprenez-le aussi dans vos posts Google." ] },
      { title: "Les informations à compléter", paragraphs: ["Une fiche à moitié vide inspire peu confiance. Prenez dix minutes pour vérifier :"],
        list: ["Le nom exact de l'entreprise, sans mots-clés ajoutés : Google peut suspendre une fiche pour cela.", "La catégorie principale la plus précise possible : « Plombier » plutôt que « Entrepreneur ».", "Les horaires, y compris les jours fériés et les fermetures exceptionnelles.", "La zone d'intervention si vous vous déplacez chez les clients.", "Des photos récentes : devanture, réalisations, équipe.", "Vos prestations, avec un prix si vous le souhaitez."] },
      { title: "Les avis", paragraphs: [
        "Les avis comptent beaucoup dans le classement local. Demandez-en simplement après un rendez-vous réussi, et répondez à chacun, y compris aux avis négatifs, calmement et sans détail personnel sur le client.",
        "N'achetez jamais d'avis et n'en rédigez pas vous-même : c'est interdit et Google les supprime." ] },
    ],
  },
  {
    slug: "lien-de-reservation-instagram-facebook",
    title: "Mettre son lien de réservation sur Instagram, Facebook et WhatsApp",
    summary: "Où placer votre lien de prise de rendez-vous sur les réseaux sociaux pour que vos clients réservent sans vous écrire.",
    minutes: 3,
    seo: "Lien de réservation sur Instagram et Facebook",
    published: "2026-12-08", updated: "2026-12-08",
    pages: [["logiciel-rendez-vous-prothesiste-ongulaire", "Veanio pour les prothésistes ongulaires"], ["logiciel-rendez-vous-barbier", "Veanio pour les barbiers"], ["logiciel-reservation-baby-sitter", "Veanio pour les baby-sitters"], ["logiciel-reservation-pet-sitting", "Veanio pour les pet sitters"]],
    related: ["fiche-google-lien-de-reservation", "obtenir-des-avis-clients"],
    sections: [
      { title: "Instagram", paragraphs: ["Instagram est souvent la vitrine principale des salons et des prothésistes ongulaires. Votre lien peut y apparaître à plusieurs endroits :"],
        list: ["Dans la bio : modifiez votre profil, rubrique « Liens », et collez votre lien Veanio.", "Avec le bouton d'action d'un compte professionnel (« Réserver ») si votre compte le propose.", "Dans vos stories, avec l'autocollant « Lien », par exemple quand des créneaux se libèrent.", "En réponse automatique aux messages : « Pour réserver, c'est ici » suivi du lien."] },
      { title: "Facebook", paragraphs: [
        "Sur une page professionnelle, le bouton principal peut renvoyer vers votre lien (« Réserver » ou « En savoir plus »). Épinglez aussi une publication qui présente vos prestations avec le lien." ] },
      { title: "WhatsApp et SMS", paragraphs: [
        "Avec WhatsApp Business, ajoutez le lien dans votre profil et dans le message d'absence. Pour les clients qui vous écrivent par SMS, gardez une réponse type prête à copier." ] },
      { title: "Un QR code pour le comptoir et le camion", paragraphs: [
        "Veanio génère un QR code de votre page : imprimez-le sur vos cartes de visite, votre vitrine, votre devis ou le véhicule. Le client le scanne et réserve sans chercher votre numéro." ] },
    ],
  },
  {
    slug: "organiser-son-agenda-creneaux-durees",
    title: "Organiser son agenda : durées, battements et temps de trajet",
    summary: "Comment régler la durée des prestations, les pauses et les déplacements pour proposer en ligne des créneaux qui tiennent vraiment.",
    minutes: 4,
    seo: "Organiser son agenda : durées, battements, trajets",
    published: "2026-12-08", updated: "2026-12-08",
    pages: [["logiciel-planning-equipe", "Le planning d'équipe"], ["logiciel-prise-de-rendez-vous", "Le logiciel de prise de rendez-vous"], ["logiciel-reservation-menage-domicile", "Veanio pour le ménage à domicile"], ["logiciel-rendez-vous-demenageur", "Veanio pour les déménageurs"], ["logiciel-reservation-pet-sitting", "Veanio pour les pet sitters"]],
    related: ["reduire-les-absences-aux-rendez-vous", "preparer-une-visite-technique"],
    sections: [
      { title: "Partir de la durée réelle", paragraphs: [
        "Chronométrez vos prestations sur une semaine. Une couleur qui « prend une heure » en prend souvent davantage avec l'installation et l'encaissement. Une durée juste évite les retards en cascade." ] },
      { title: "Prévoir un battement", paragraphs: [
        "Un battement de 5 à 15 minutes après chaque rendez-vous absorbe les petits retards, le nettoyage ou une note à prendre. Pour les interventions à domicile, il doit inclure le trajet vers le client suivant." ] },
      { title: "Limiter les créneaux proposés", paragraphs: ["Proposer tout votre agenda n'est pas toujours une bonne idée. Quelques règles simples :"],
        list: ["Un délai minimum avant un rendez-vous (par exemple 2 heures ou la veille), pour ne pas être surpris.", "Un horizon maximum (par exemple 6 semaines), pour garder de la souplesse.", "Des plages réservées à certaines prestations longues, le matin par exemple.", "Vos congés et absences saisis à l'avance."] },
      { title: "Revoir ses réglages chaque trimestre", paragraphs: [
        "Regardez quelles prestations débordent, quels créneaux restent vides et quand les clients réservent. Ajustez les durées et les horaires : un agenda bien réglé se remplit mieux qu'un agenda trop ouvert." ] },
    ],
  },
  {
    slug: "sms-clients-ce-que-dit-la-loi",
    title: "Envoyer des SMS à ses clients : ce que dit la loi",
    summary: "Confirmation, rappel, promotion : quels SMS vous pouvez envoyer, avec quel accord du client, et les précautions à prendre.",
    minutes: 5,
    seo: "SMS aux clients : ce que dit la loi en France",
    published: "2026-12-08", updated: "2026-12-08",
    pages: [["carte-de-fidelite-digitale", "La carte de fidélité digitale"], ["sms-appel-manque", "Le SMS automatique après un appel manqué"], ["logiciel-gestion-clients", "La gestion de clients"]],
    related: ["reduire-les-absences-aux-rendez-vous", "obtenir-des-avis-clients"],
    sections: [
      { title: "SMS de service et SMS de prospection", paragraphs: [
        "La règle n'est pas la même selon le contenu du message. Un SMS lié à un rendez-vous que le client a lui-même demandé (confirmation, rappel, report) est un message de service. Un SMS qui fait la promotion de vos offres est de la prospection commerciale, encadrée plus strictement.",
        "Ce guide donne des repères généraux ; il ne remplace pas un conseil juridique adapté à votre situation." ] },
      { title: "La prospection par SMS", paragraphs: ["Pour un particulier, la prospection par SMS suppose en principe son accord préalable (article L34-5 du Code des postes et des communications électroniques). Une exception existe pour vos propres clients, pour des produits ou services analogues, s'ils ont pu s'y opposer simplement. Dans tous les cas :"],
        list: ["Identifiez clairement votre entreprise dans le message.", "Donnez un moyen simple et gratuit de ne plus recevoir de SMS (par exemple « STOP »).", "Tenez à jour la liste des personnes qui se sont opposées.", "Évitez les envois le soir, la nuit, le dimanche et les jours fériés."] },
      { title: "Le SMS après un appel manqué", paragraphs: [
        "Répondre par SMS à une personne qui vient de vous appeler, pour lui proposer de décrire son besoin ou de réserver, reste une réponse à sa démarche. Gardez ce message court, factuel et sans promotion, et envoyez-le seulement pendant vos horaires." ] },
      { title: "Les données personnelles", paragraphs: [
        "Les numéros de vos clients sont des données personnelles : ne les gardez que le temps nécessaire, ne les partagez pas, et informez vos clients de leur utilisation. Veanio supprime ou exporte ces données à votre demande, et ne les utilise jamais pour son propre compte." ] },
    ],
  },
  {
    slug: "obtenir-des-avis-clients",
    title: "Obtenir plus d'avis clients, sans les forcer",
    summary: "Le bon moment pour demander un avis, le message à envoyer et les règles à respecter : une méthode simple pour les indépendants.",
    minutes: 4,
    published: "2026-12-11", updated: "2026-12-11",
    pages: [["carte-de-fidelite-digitale", "La carte de fidélité digitale"], ["logiciel-gestion-clients", "La gestion de clients"], ["logiciel-rendez-vous-coiffeur", "Veanio pour les coiffeurs"], ["logiciel-rendez-vous-agence-immobiliere", "Veanio pour les agences immobilières"]],
    related: ["fiche-google-lien-de-reservation", "reduire-les-absences-aux-rendez-vous"],
    sections: [
      { title: "Demander au bon moment", paragraphs: [
        "Le meilleur moment, c'est juste après la prestation, quand le client est encore satisfait. Une demande envoyée le jour même obtient bien plus de réponses qu'une relance une semaine plus tard. Dans Veanio, marquer le rendez-vous « Terminé » envoie automatiquement la demande d'avis." ] },
      { title: "Un message court et personnel", paragraphs: [
        "« Merci d'être venue aujourd'hui ! Si vous avez deux minutes, votre avis aide beaucoup un petit salon comme le nôtre. » Une phrase, un lien, pas de formulaire long." ] },
      { title: "Les règles à respecter", paragraphs: ["En France, les avis en ligne sont encadrés :"],
        list: ["Ne rémunérez pas un avis et ne l'échangez pas contre une réduction.", "Ne rédigez pas d'avis vous-même et ne les faites pas écrire par vos proches.", "Ne filtrez pas les avis négatifs : publiez-les et répondez-y.", "Indiquez comment les avis sont collectés et vérifiés (Veanio ne permet de noter qu'après un rendez-vous réel)."] },
      { title: "Répondre à chaque avis", paragraphs: [
        "Remerciez les avis positifs en une phrase. Pour un avis négatif, restez factuel, proposez une solution et invitez le client à vous contacter. Les futurs clients lisent surtout vos réponses aux critiques." ] },
    ],
  },
]);
