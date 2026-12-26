import type { Metadata } from "next";
import { Code, GuideChapters, GuideToc, Key, type GuideChapter } from "@/components/site/Guide";
import { PageHero } from "@/components/site/SiteChrome";

export const metadata: Metadata = {
  title: "Guide d'utilisation de Veanio, écran par écran",
  description: "Le guide illustré de Veanio : chaque écran, chaque bouton, de la création du compte au premier rendez-vous, aux avis et aux acomptes.",
};

const CHAPTERS: GuideChapter[] = [
  { id: "compte", title: "Créer votre compte", intro: "Deux minutes, sans carte bancaire. L'essai gratuit dure 14 jours.", steps: [
    { title: "Choisissez votre métier", img: "c01-metier", text: <><p>Allez sur <strong>veanio.fr</strong> puis touchez <Key>Essai gratuit</Key> en haut à droite.</p><p>Touchez la carte qui correspond à votre activité (coiffure, ongles, artisan, ménage…) : l&apos;étape suivante s&apos;ouvre toute seule. Veanio prépare alors vos prestations, vos horaires et les questions posées aux clients pour ce métier.</p></>,
      tip: "Votre métier n'est pas dans la liste ? Choisissez « Autre activité » : tout est modifiable ensuite." },
    { title: "Remplissez les deux étapes suivantes", img: "c01-inscription", text: <><p>Saisissez le <strong>nom de votre entreprise</strong> (celui que verront vos clients), votre nom, votre email professionnel et un mot de passe de <strong>10 caractères minimum</strong>.</p><p>Cochez l&apos;acceptation des conditions puis touchez <Key>Créer mon espace</Key>. Vous arrivez directement sur votre tableau de bord.</p></> },
  ] },
  { id: "tableau", title: "L'accueil", steps: [
    { title: "Repérez le menu et votre lien", img: "c02-tableau", text: <><p>Sur ordinateur, le menu est à gauche. Sur téléphone, vos rubriques principales sont en bas de l&apos;écran et <Key>Menu</Key> ouvre toutes les autres.</p><p>Le fil montre votre journée : chaque anneau est un rendez-vous, le point orange avance avec l&apos;heure. <Key>Mon lien</Key> copie l&apos;adresse de votre page : c&apos;est ce lien que vous partagez à vos clients.</p></>,
      tip: "Sur téléphone, installez l'application Veanio (chapitre 18) : le tableau de bord s'ouvre en un geste." },
    { title: "Un accueil à votre goût", img: "c33-accueil", mobile: true, text: <p>Tout en bas de l&apos;accueil, <Key>Personnaliser mon accueil</Key> : choisissez jusqu&apos;à six raccourcis, les quatre chiffres qui comptent pour vous et les blocs à cacher. Chaque personne de l&apos;équipe a le sien, le même sur tous ses appareils.</p> },
  ] },
  { id: "ma-page", title: "Votre vitrine « Ma page » en 4 étapes", intro: "Ma page est un assistant : suivez les 4 étapes dans l'ordre, l'aperçu à droite se met à jour en direct.", steps: [
    { title: "Étape 1 : votre vitrine", img: "c03-ma-page", text: <><p>Touchez <Key>Ma page</Key> dans le menu. Vérifiez le <strong>nom affiché</strong>, écrivez une <strong>accroche</strong> (ex. « Coiffure femme et homme à Rennes »), ajoutez votre logo.</p><p>Touchez <Key>Enregistrer et continuer</Key>.</p></> },
    { title: "Le studio : une page qui vous ressemble", img: "c27-studio", text: <><p>Touchez <Key>Ouvrir le studio</Key>. À gauche les réglages, à droite votre page en direct. Choisissez un <strong>modèle</strong>, vos <strong>couleurs</strong> (ou celles de votre photo), la <strong>police</strong> et les <strong>animations</strong>.</p><p>En panne d&apos;idée ? <Key>Surprenez-moi</Key> propose une composition complète. <Key>Annuler</Key> revient en arrière, et rien n&apos;est en ligne avant <Key>Enregistrer</Key>.</p></> },
    { title: "Vos photos dans le studio", img: "c27-photos", mobile: true, text: <p>Onglet <Key>Photos</Key> : la couverture, le lieu, vos réalisations, les avant/après et les portraits de l&apos;équipe. Touchez une photo pour choisir l&apos;endroit qui doit toujours rester visible. Des idées de prises de vue vous sont proposées pour votre métier.</p> },
    { title: "Étape 2 : infos pratiques", img: "c03-ma-page-infos", text: <p>Adresse, ville, code postal, téléphone et horaires affichés. Ces informations apparaissent sur votre page et dans l&apos;annuaire Veanio (recherche par métier et par ville). Puis <Key>Enregistrer et continuer</Key>.</p> },
    { title: "Étape 3 : prestations et prix", img: "c03-ma-page-prestations", text: <p>Pour chaque prestation : durée, prix (ou « à partir de »), et la case pour la rendre réservable en ligne. Décochez ce que vous ne voulez pas proposer en ligne.</p> },
    { title: "Étape 4 : partager", img: "c03-ma-page-partager", text: <><p>Votre lien, un <strong>QR code</strong> à imprimer, des messages tout prêts à copier (Instagram, Facebook, WhatsApp, Google) et l&apos;<strong>affiche A4</strong> à poser en boutique.</p><p>Touchez <Key>Copier</Key> à côté de chaque message puis collez-le dans l&apos;application voulue.</p></>,
      tip: "Pour Google, touchez « Ajouter à ma fiche Google » : le lien est copié et les étapes s'affichent." },
  ] },
  { id: "reglages", title: "Les réglages : horaires, prestations, absences", intro: <p>Tout se trouve dans <Key>Paramètres</Key>, dans le menu. Les onglets en haut de la page changent de rubrique.</p>, steps: [
    { title: "Onglet Page publique : apparence", img: "c04-page-publique", text: <p>Logo, présentation, points forts. Cochez <strong>Afficher les prix</strong> si vous voulez que vos tarifs soient visibles. La couverture, les couleurs, la police et les photos se règlent dans le <Key>studio</Key>.</p> },
    { title: "Onglet Page publique : rappels et annulation", img: "c04-page-publique-bas", text: <><p>Plus bas : l&apos;email qui reçoit les nouvelles demandes, le <strong>délai minimum pour annuler en ligne</strong> (ex. 24 h), les jours fériés et le <strong>rappel par SMS la veille</strong> du rendez-vous.</p><p>Touchez <Key>Enregistrer</Key> en bas de la page.</p></>,
      tip: "Le SMS de rappel la veille réduit fortement les rendez-vous oubliés." },
    { title: "Onglet Horaires", img: "c05-horaires", text: <><p>Pour chaque jour, indiquez vos plages de rendez-vous. Touchez <Key>Ajouter une plage</Key> pour couper la journée (ex. 9 h – 12 h puis 14 h – 19 h). Un jour sans plage = fermé.</p><p>Finissez par <Key>Enregistrer les horaires</Key>.</p></> },
    { title: "Ouvrir un jour exceptionnel", img: "c33-exceptionnel", mobile: true, text: <p>Onglet <Key>Horaires</Key>, carte <strong>Horaires exceptionnels</strong>, bouton <Key>Ajouter</Key> : un dimanche avant Noël, une soirée, une demi-journée. Pour ce jour-là, ces heures remplacent vos horaires habituels, même si c&apos;est férié. La corbeille rétablit les horaires habituels.</p> },
    { title: "Onglet Prestations", img: "c06-prestations", text: <><p>Pour ajouter une prestation : saisissez le <strong>nom</strong>, la <strong>durée</strong> et le <strong>prix</strong>, puis <Key>Ajouter</Key>.</p><p>Pour chaque prestation existante : activez/désactivez, cochez « prix à partir de », ajoutez une description, puis <Key>Enregistrer</Key>.</p></> },
    { title: "Onglet Absences", img: "c07-absences", text: <p>Pour fermer toute l&apos;entreprise (vacances, travaux) : choisissez la date et l&apos;heure de <strong>début</strong> et de <strong>fin</strong>, un motif (visible de vous seul), puis <Key>Bloquer</Key>. Aucun client ne pourra réserver sur cette période. Pour l&apos;absence d&apos;une seule personne, utilisez <Key>Employés</Key>.</p> },
  ] },
  { id: "parcours", title: "Le parcours de réservation", steps: [
    { title: "Relisez les questions posées au client", img: "c08-parcours", text: <><p>Menu <Key>Parcours</Key> : le message d&apos;accueil puis chaque question que le client voit avant de choisir son créneau (longueur de cheveux, première visite, photo…).</p><p>Modifiez un texte, rendez une réponse obligatoire ou non, puis touchez <Key>Publier</Key>. <Key>Enregistrer le brouillon</Key> garde vos modifications sans les mettre en ligne.</p></> },
  ] },
  { id: "client", title: "Ce que vit votre client", intro: "Voici, écran par écran, ce que voit la personne qui ouvre votre lien sur son téléphone. Faites le test vous-même avec « Voir ma page » en bas du menu.", steps: [
    { title: "Votre page s'ouvre", img: "c09-page-client", mobile: true, text: <p>Votre nom, votre <strong>note moyenne</strong> (avis vérifiés) et la liste de vos prestations avec durée et prix. Le client touche la prestation voulue.</p> },
    { title: "Il répond à vos questions", img: "c10-questions", mobile: true, text: <p>Une question par écran, en un geste. Les réponses arrivent dans la fiche de la demande : vous savez tout avant le rendez-vous.</p> },
    { title: "Il choisit le jour et l'heure", img: "c10-creneau", mobile: true, text: <><p>Seuls vos créneaux réellement libres sont proposés (horaires, absences, rendez-vous existants et temps de préparation déduits).</p><p>Aucun créneau ne lui va ? Il peut s&apos;inscrire sur la <strong>liste d&apos;attente</strong> : il sera prévenu si une place se libère.</p></> },
    { title: "Il laisse ses coordonnées", img: "c11-coordonnees", mobile: true, text: <p>Prénom, nom, email et téléphone, puis <Key>Vérifier ma demande</Key>.</p> },
    { title: "Il vérifie et confirme", img: "c11-verifier", mobile: true, text: <p>Un récapitulatif complet. Il touche <Key>Confirmer le rendez-vous</Key>. Si vous avez activé l&apos;acompte, il paie à cette étape par carte.</p> },
    { title: "C'est réservé", img: "c11-confirme", mobile: true, text: <p>Le client reçoit sa confirmation par email (et SMS), peut ajouter le rendez-vous à son agenda, le déplacer ou l&apos;annuler lui-même dans le délai que vous avez fixé.</p> },
  ] },
  { id: "rendez-vous", title: "Gérer vos demandes et votre agenda", steps: [
    { title: "La demande arrive", img: "c21-tableau-demande", text: <p>Vous recevez un email (et une notification sur votre téléphone si vous l&apos;avez activée). Le tableau de bord affiche les nouvelles demandes et vos prochains rendez-vous.</p> },
    { title: "Menu Demandes", img: "c21-demandes", text: <p>Toutes les demandes, avec des filtres (<strong>Nouvelles, À traiter, À recontacter, Terminées…</strong>) et une recherche par nom, email ou téléphone. Touchez une ligne pour l&apos;ouvrir.</p> },
    { title: "La fiche de la demande", img: "c21-dossier", text: <><p>Les réponses du client, ses coordonnées (touchez le numéro pour appeler), vos notes internes et le rendez-vous.</p><p>Après le rendez-vous, touchez <Key>Terminé</Key> : le client reçoit automatiquement un email pour vous laisser un avis. <Key>Absent</Key> s&apos;il n&apos;est pas venu (l&apos;acompte éventuel est conservé).</p></> },
    { title: "L'agenda", img: "c12-agenda", text: <><p>Menu <Key>Agenda</Key> : affichez le jour, la semaine, le mois ou une simple liste. Vous voyez combien de rendez-vous sont prévus, le montant attendu et à quel point vous êtes rempli.</p><p>Touchez un rendez-vous pour ouvrir sa fiche : historique du client, notes, appel, SMS, <Key>Terminé</Key>, <Key>Absent</Key>, <Key>Déplacer</Key>.</p></>,
      tip: "Sur ordinateur, glissez un rendez-vous pour le déplacer et tirez son bord bas pour l'allonger." },
    { title: "Ajouter un rendez-vous pris au téléphone", img: "c12-ajouter", mobile: true, text: <p>Touchez <Key>+</Key> (ou un vide dans la grille), tapez le nom du client, choisissez la prestation et un créneau libre. Vous pouvez répéter le rendez-vous, ou choisir <Key>Bloquer du temps</Key> pour une pause ou des congés.</p> },
  ] },
  { id: "employes", title: "Vos employés : prestations, congés et heures", intro: <p>Menu <Key>Employés</Key>. Ajoutez une personne avec le bouton <Key>Employé</Key> : elle reçoit une invitation si vous indiquez son email.</p>, steps: [
    { title: "L'équipe et les demandes à valider", img: "c26-employes", text: <p>Qui travaille aujourd&apos;hui, combien de congés il reste à chacun, et tout en haut les demandes à accepter ou refuser. Touchez une personne pour ouvrir sa fiche.</p> },
    { title: "Prestations et agenda de chacun", img: "c26-fiche", text: <><p>Cochez les prestations que la personne sait faire : elle ne reçoit que celles-là. Choisissez aussi ce qu&apos;elle voit : <strong>son agenda</strong> ou <strong>l&apos;agenda commun</strong> de toute l&apos;équipe.</p><p>Les autres onglets règlent ses horaires, ses congés, ses heures et son contrat.</p></> },
    { title: "Congés et absences", img: "c26-planning", text: <><p>Touchez une case du planning pour noter un congé, un arrêt ou une formation. L&apos;agenda de la personne se bloque aussitôt, et Veanio liste les rendez-vous à déplacer.</p><p>Vos employés peuvent aussi faire leur demande depuis leur accès : vous acceptez ou refusez, ils sont prévenus par email.</p></>,
      tip: "Onglet Heures du mois : heures prévues, absences et heures supplémentaires, avec un fichier à envoyer à votre comptable." },
    { title: "Laisser le client choisir la personne", img: "c26-choix", mobile: true, text: <p>Onglet <Key>Réglages</Key> : choisissez <strong>Laisser le choix</strong> ou <strong>Choix obligatoire</strong>. Vos clients voient alors les prénoms de l&apos;équipe juste avant les horaires. Une personne peut rester masquée depuis sa fiche.</p> },
  ] },
  { id: "appels", title: "Appels manqués : le SMS automatique", intro: "Quand vous ne pouvez pas décrocher, votre client reçoit un SMS à votre nom avec votre lien de réservation. Il réserve seul au lieu d'appeler un concurrent.", steps: [
    { title: "Sur Android : tout se fait dans l'application", text: <><p>Installez l&apos;application depuis <strong>veanio.fr/application</strong>, puis ouvrez <Key>Menu</Key> et <Key>Réponse automatique aux appels manqués</Key>. Touchez l&apos;interrupteur et acceptez les autorisations.</p><p>Le SMS part de votre propre numéro, avec votre forfait, même quand l&apos;application est fermée. Essayez avec <Key>Tester le SMS</Key>.</p></>,
      tip: "Les deux étapes suivantes concernent seulement les iPhone et les lignes fixes." },
    { title: "Sur iPhone ou ligne fixe : activez le module", img: "c13-appels-reglages", text: <><p><Key>Paramètres</Key> → onglet <Key>Appels manqués</Key> : activez l&apos;envoi, réglez vos horaires d&apos;envoi, le texte du SMS et les numéros à exclure (famille, fournisseurs).</p><p>Votre conseiller vous attribue un <strong>numéro Veanio</strong> : il apparaît dans <strong>Lignes suivies</strong>.</p></> },
    { title: "Sur iPhone ou ligne fixe : renvoyez vos appels", text: <><p>Sur votre portable, composez comme un numéro de téléphone (remplacez NUMÉRO par votre numéro Veanio, sans espaces) :</p>
      <ul className="list-disc space-y-1 pl-5"><li>Activer, après 20 secondes de sonnerie : <Code>**61*NUMÉRO**20#</Code> puis appel</li><li>Vérifier : <Code>*#61#</Code></li><li>Désactiver : <Code>##61#</Code></li></ul>
      <p>Ces codes fonctionnent chez Orange, SFR, Bouygues Telecom et Free. Ligne fixe ou box : réglage « renvoi sur non-réponse » dans l&apos;espace client de l&apos;opérateur.</p></> },
    { title: "Suivez les appels", img: "c14-appels", text: <p>Menu <Key>Appels manqués</Key> : chaque appel, le SMS envoyé, et les clients qui ont demandé à être rappelés. La ligne de test permet d&apos;essayer sans envoyer de SMS.</p> },
  ] },
  { id: "clients", title: "Fiches clients et liste d'attente", steps: [
    { title: "Fiches clients", img: "c16-clients", text: <><p>Menu <Key>Clients</Key> : une fiche par personne, créée toute seule. Les boutons du haut trient vos clients : à rappeler, fidèles, pas revenus depuis 3 mois, absents…</p><p>Touchez un client pour voir tout ce qui s&apos;est passé avec lui : rendez-vous, appels, SMS, e-mails, messages et avis. <Key>Corriger</Key> change son nom, son numéro ou son e-mail ; les rappels déjà prévus suivent. Votre <strong>note privée</strong> n&apos;est jamais visible par le client.</p><p>Si deux fiches se ressemblent, Veanio vous demande si c&apos;est la même personne. <Key>Oui, réunir</Key> les rassemble, et vous pouvez toujours annuler depuis la fiche.</p></> },
    { title: "Photos, documents et filtres", text: <p>Dans une fiche, <Key>Ajouter</Key> range des photos ou des PDF (un avant/après, un devis signé), visibles par votre équipe seulement. En haut de la liste, le menu <strong>Toutes les prestations</strong> montre uniquement les clients d&apos;une prestation.</p> },
    { title: "Liste d'attente", img: "c17-attente", text: <p>Onglet <Key>Liste d&apos;attente</Key> : les clients qui attendent une place, avec leur préférence (« le samedi matin »). Dès qu&apos;un rendez-vous est annulé, ils sont prévenus automatiquement. Touchez la corbeille pour retirer une inscription.</p> },
  ] },
  { id: "messages", title: "Messages : tout ce qui attend une réponse", steps: [
    { title: "La boîte unique", img: "c29-messages", text: <><p>Menu <Key>Messages</Key> : les appels manqués et les messages envoyés depuis votre page. <strong>À traiter</strong> montre ce qui attend, <strong>Pour moi</strong> ce qu&apos;on vous a confié.</p><p>Touchez une ligne : vous voyez l&apos;échange, vous répondez, vous appelez ou vous laissez une note à l&apos;équipe. <strong>Responsable</strong> confie la conversation à un collègue, <strong>Étape</strong> dit où elle en est.</p></> },
    { title: "Vos modèles de messages", img: "c29-modeles", text: <p>Onglet <Key>Modèles de messages</Key> : modifiez les textes envoyés à vos clients (confirmation, rappel, avis…) et gardez vos réponses habituelles. Le prénom, la date et le lien se remplissent tout seuls.</p> },
  ] },
  { id: "assistant", title: "L'assistant", intro: "Compris dans l'abonnement. Il répond à partir de votre agenda et de vos fiches, et ne fait rien sans votre accord.", steps: [
    { title: "Posez une question ou donnez une consigne", img: "c30-assistant", mobile: true, text: <><p>Touchez l&apos;étoile en haut de n&apos;importe quel écran, ou <Key>Assistant</Key> dans le menu. Choisissez une question toute prête ou écrivez simplement : « Mes rendez-vous de demain », « Mets Nora jeudi à 14h », « Écris à Paul : j&apos;ai dix minutes de retard ».</p><p>Pour un rendez-vous ou un message, il affiche ce qu&apos;il va faire. Touchez <Key>Confirmer</Key> ou <Key>Non merci</Key>.</p></>, tip: "Ouvrez-le depuis une fiche client : il sait de qui vous parlez, inutile de redonner le nom." },
    { title: "Retrouvez vos demandes", text: <p><Key>Historique</Key> garde vos demandes et ses réponses pendant 30 jours. Vous seul les voyez, et <Key>Tout effacer</Key> les supprime.</p> },
  ] },
  { id: "campagnes", title: "Campagnes", intro: "Vous pouvez déjà voir vos groupes et préparer vos textes. L'envoi n'est pas encore ouvert.", steps: [
    { title: "Choisissez un groupe, relisez, choisissez la date", img: "c31-campagnes", text: <><p>Menu <Key>Campagnes</Key> : clients pas revenus, venus une seule fois, fidèles… Touchez un groupe, choisissez e-mail ou SMS et corrigez le texte. L&apos;aperçu montre le vrai message, le nombre de destinataires et le coût.</p><p><Key>Choisir la date</Key> prévoit le départ jusqu&apos;à 60 jours à l&apos;avance. Les clients qui n&apos;ont pas donné leur accord ou qui ont dit stop sont écartés tout seuls.</p></> },
  ] },
  { id: "etablissements", title: "Plusieurs établissements", steps: [
    { title: "Ajoutez un lieu et passez de l'un à l'autre", img: "c32-lieux", text: <p>Menu <Key>Établissements</Key>, puis <Key>Ajouter un lieu</Key>. Chaque lieu a sa page, son équipe, ses clients et son propre abonnement. Touchez un lieu pour y entrer, sans vous reconnecter.</p> },
  ] },
  { id: "promotions", title: "Faire une promotion", intro: "Vous réglez l'offre une fois, votre page et le formulaire suivent tout seuls.", steps: [
    { title: "Créez l'offre", img: "c28-promotion", mobile: true, text: <><p>Menu <Key>Promotions</Key>, puis <Key>Nouvelle promotion</Key>. Donnez un nom, choisissez un pourcentage, un montant en moins ou un prix spécial, cochez les prestations et indiquez la date de fin.</p><p>Le prix remisé s&apos;affiche à côté de chaque prestation avant d&apos;enregistrer.</p></> },
    { title: "Ce que voit votre client", img: "c28-promotion-client", mobile: true, text: <p>L&apos;ancien prix est barré, le nouveau est affiché sur votre page, dans le formulaire et dans ses e-mails. Le prix promis au moment de réserver ne change plus, même si la promotion se termine avant le rendez-vous.</p>,
      tip: "Une seule promotion s'applique par prestation : la plus avantageuse pour le client. Pour l'arrêter plus tôt, mettez-la en pause." },
  ] },
  { id: "avis", title: "Les avis vérifiés", steps: [
    { title: "Lisez et répondez", img: "c18-avis", text: <><p>Après chaque rendez-vous marqué <strong>Terminé</strong>, le client reçoit un email pour vous noter. Seuls de vrais clients peuvent laisser un avis.</p><p>Menu <Key>Avis</Key> : touchez <Key>Répondre</Key>, écrivez votre réponse (publique), puis <Key>Publier</Key>. Un avis abusif ? <Key>Signaler</Key> : l&apos;équipe Veanio l&apos;examine.</p></>,
      tip: "Votre note moyenne s'affiche sur votre page et dans l'annuaire : répondre à chaque avis donne confiance." },
  ] },
  { id: "acomptes", title: "Les acomptes en ligne", intro: "Facultatif. L'argent arrive directement sur votre compte bancaire, via Stripe. Veanio ne prend aucune commission.", steps: [
    { title: "Reliez Stripe puis réglez l'acompte", img: "c19-acomptes", text: <><p><Key>Paramètres</Key> → onglet <Key>Acomptes</Key>. La première fois, touchez <Key>Relier mon compte Stripe</Key> : Stripe vous demande votre identité et votre IBAN (5 minutes), puis vous ramène sur Veanio.</p>
      <p>Ensuite : cochez <strong>Demander un acompte</strong>, choisissez un <strong>pourcentage</strong> du prix ou un <strong>montant fixe</strong>, puis <Key>Enregistrer</Key>.</p>
      <p>Annulation dans les délais : remboursement automatique. Annulation tardive ou absence : l&apos;acompte vous reste. <Key>Mes versements Stripe</Key> ouvre vos paiements.</p></> },
  ] },
  { id: "notifications", title: "Notifications et application", steps: [
    { title: "Notifications sur votre téléphone", img: "c20-compte", text: <p><Key>Mon profil</Key> → <strong>Notifications sur ce téléphone</strong> : activez-les pour être prévenu à chaque nouveau rendez-vous. Vous gérez aussi ici votre nom, votre mot de passe, vos appareils connectés et les animations.</p> },
    { title: "Installez l'application Android", img: "c25-application", mobile: true, text: <><p>Sur votre téléphone, ouvrez <strong>veanio.fr/application</strong> et touchez <Key>Télécharger l&apos;application</Key>.</p><p>Ouvrez le fichier <strong>veanio.apk</strong> téléchargé. Si Android le demande, autorisez « installer des applications inconnues » pour votre navigateur, puis <Key>Installer</Key>. Connectez-vous avec votre email et votre mot de passe.</p></> },
  ] },
  { id: "suivi", title: "Envois, abonnement et aide", steps: [
    { title: "Historique des envois", img: "c22-envois", text: <p>Menu <Key>Envois</Key> : chaque email et SMS envoyé à vos clients (confirmations, rappels, appels manqués, demandes d&apos;avis) avec son statut. Le 1<sup>er</sup> de chaque mois, vous recevez aussi un bilan par email.</p> },
    { title: "Votre abonnement", img: "c23-abonnement", text: <p>Touchez le nom de votre entreprise en bas du menu, puis <Key>Abonnement</Key> : passez à l&apos;abonnement avant la fin de l&apos;essai, modifiez votre carte, et accédez à l&apos;espace sécurisé Stripe (factures, carte, résiliation). 39 € par mois (TVA non applicable), 100 SMS inclus, sans engagement.</p> },
    { title: "Besoin d'aide ?", img: "c24-aide", text: <p>Le lien <Key>Guide et aide</Key> du menu du compte ouvre ce guide à tout moment. Une question ? Écrivez-nous depuis la page <strong>Contact</strong> ou à veniopro.contact@gmail.com.</p> },
    { title: "Écrivez à Veanio", img: "c28-contact", mobile: true, text: <p>Menu <Key>Contacter Veanio</Key> : une question, un problème, une idée. Vous suivez l&apos;échange au même endroit et vous recevez un e-mail à chaque réponse.</p> },
  ] },
];

export default function GuidePage() {
  return (
    <>
      <PageHero eyebrow="Guide complet" title="Veanio, écran par écran."
        intro="Chaque étape avec une capture : les zones entourées en rouge et numérotées sont celles où toucher. Touchez une image pour l'agrandir." />
      <div className="mx-auto max-w-6xl px-5 pb-24">
        <GuideToc chapters={CHAPTERS} />
        <div className="mt-16"><GuideChapters chapters={CHAPTERS} /></div>
      </div>
    </>
  );
}
