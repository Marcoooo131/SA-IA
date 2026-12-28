// Pages légales — version « palier 0 » (micro-entreprise, offre unique), rédigée le 24/11/2026 à partir du
// fonctionnement réel du produit (mise à jour le 07/12/2026 : page de réservation, annuaire, demandes SAV) et des modèles officiels (clauses de sous-traitance de la Commission européenne,
// guides de la CNIL). Relecture par un avocat prévue au palier 2 (voir plateforme-rdv/09).
// Règle : rien n'est inventé. Ce qui dépend de l'entreprise (identité, adresses, numéros) reste entre crochets
// « [À compléter : …] » et est surligné à l'écran tant qu'il n'est pas renseigné.
export type LegalDoc = { slug: string; title: string; version: string; sections: { title: string; paragraphs: string[] }[] };

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const TBD = (what: string) => `[À compléter : ${what}]`;
const BRAND = "Veanio";   // nom commercial provisoire (décision D1 en cours : « Vecall » envisagé)
const VERSION = "8 décembre 2026";
const PROVIDER = `Marc-Antoine Briand, entrepreneur individuel (EI), exerçant sous le nom commercial ${BRAND}`;
const CONTACT = "veniopro.contact@gmail.com";

export const LEGAL_DOCS: LegalDoc[] = [
  {
    slug: "mentions-legales", title: "Mentions légales", version: VERSION,
    sections: [
      { title: "Éditeur", paragraphs: [
        `Le site et le service ${BRAND} sont édités par ${PROVIDER}.`,
        "Adresse : 6 allée du Clos Tord, 35310 Mordelles (France). SIREN : 933 176 141 — SIRET : 933 176 141 00010. Immatriculation : Registre national des entreprises (RNE).",
        "TVA non applicable, art. 293 B du CGI (franchise en base de TVA).",
        `Directeur de la publication : Marc-Antoine Briand. Contact : ${CONTACT}.` ] },
      { title: "Hébergement", paragraphs: [
        "Site internet et application : Render Services, Inc., 525 Brannan Street, Suite 300, San Francisco, CA 94107 (États-Unis) ; serveurs situés à Francfort (Allemagne).",
        "Version de démonstration statique : Netlify, Inc., 101 2nd Street, Suite 575, San Francisco, CA 94105 (États-Unis).",
        "Base de données et fichiers : Supabase Pte. Ltd., 65 Chulia Street #38-02/03, OCBC Centre, Singapour 049513 ; serveurs situés à Paris (France)." ] },
      { title: "Propriété intellectuelle", paragraphs: [
        `Les textes, éléments graphiques, vidéos, le logo et le logiciel ${BRAND} sont protégés par le droit d'auteur. Toute reproduction ou réutilisation sans autorisation écrite est interdite.`,
        "Les noms, logos, photos et descriptions affichés sur les pages de réservation et dans l'annuaire appartiennent aux entreprises qui les publient, sous leur responsabilité." ] },
      { title: "Signaler un contenu", paragraphs: [
        `Pour signaler un contenu illicite publié sur une page de réservation ou dans l'annuaire, écrivez à ${CONTACT} en indiquant l'adresse de la page, le contenu en cause et la raison du signalement. Le signalement est examiné rapidement et le contenu manifestement illicite est retiré.` ] },
    ],
  },
  {
    slug: "cgv", title: "Conditions générales de vente", version: "28 décembre 2026",
    sections: [
      { title: "1. Objet et champ d'application", paragraphs: [
        `Les présentes conditions générales de vente (les « CGV ») régissent la souscription et l'utilisation du service en ligne ${BRAND} (le « Service »), fourni par ${PROVIDER} (le « Prestataire »).`,
        "Le Service est réservé aux professionnels (artisans, entreprises, indépendants) agissant dans le cadre de leur activité (le « Client »). Il n'est pas proposé aux consommateurs.",
        "Les CGV, les conditions générales d'utilisation et le contrat de sous-traitance des données forment ensemble le contrat entre le Client et le Prestataire. Ils prévalent sur tout autre document du Client." ] },
      { title: "2. Description du Service", paragraphs: [
        "Le Service permet au Client de publier une page de réservation en ligne, de poser à ses prospects des questions adaptées à son métier, de leur proposer des créneaux disponibles, d'envoyer par email les confirmations et rappels de rendez-vous, et de consulter les demandes reçues dans un espace sécurisé.",
        "La récupération des appels manqués envoie un SMS après un appel non décroché, avec ou sans lien de réservation selon le message choisi par le Client. Elle fonctionne soit avec l'application Android Veanio installée sur le téléphone du Client (SMS envoyés depuis son numéro, avec son forfait), soit par le renvoi de ses appels sans réponse vers un numéro Veanio.",
        "Le numéro Veanio est inclus dans l'abonnement payant (il n'est pas proposé pendant l'essai gratuit). Il est attribué depuis l'espace du Client, ou par le Prestataire, dans la limite des numéros disponibles ; à défaut, il est attribué dans les meilleurs délais, en principe sous 24 heures ouvrées. Le numéro reste la propriété du Prestataire, qui le met à disposition du Client pendant la durée de son abonnement et peut le réattribuer après la fin du contrat. Le Client active lui-même le renvoi d'appel auprès de son opérateur, à l'aide des codes indiqués dans son espace, et peut le désactiver à tout moment.",
        "Seules les fonctions décrites sur la page Tarifs à la date de la souscription sont dues. Les fonctions annoncées comme « à venir » ne font pas partie de l'offre." ] },
      { title: "3. Inscription et acceptation", paragraphs: [
        "La création d'un espace vaut acceptation des CGV, des conditions générales d'utilisation et du contrat de sous-traitance, matérialisée par une case à cocher. La date et la version acceptées sont enregistrées.",
        "Le Client garantit l'exactitude des informations fournies et les tient à jour." ] },
      { title: "4. Essai gratuit", paragraphs: [
        "Toute nouvelle inscription bénéficie d'un essai gratuit de 14 jours, sans carte bancaire et sans engagement.",
        "À la fin de l'essai sans abonnement, l'espace du Client n'est plus accessible que pour souscrire, exporter ses données ou demander leur suppression (article 15) ; la page de réservation n'accepte plus de nouvelles demandes et aucun SMS n'est envoyé. Les rendez-vous déjà confirmés sont maintenus et les données sont conservées. L'accès complet revient dès le paiement de l'abonnement." ] },
      { title: "5. Prix", paragraphs: [
        "Le prix de l'abonnement et des packs de crédits SMS est celui affiché sur la page Tarifs et rappelé lors du paiement. Il est exprimé en euros, toutes taxes comprises (TVA non applicable, article 293 B du CGI), par entreprise, avec une facturation mensuelle ou annuelle au choix du Client.",
        "Le Prestataire bénéficie de la franchise en base de TVA : ses factures portent la mention « TVA non applicable, art. 293 B du CGI ». S'il cesse d'en bénéficier, le prix affiché reste inchangé et s'entend toutes taxes comprises, TVA incluse.",
        "Le Prestataire peut modifier ses prix. Le Client en est informé par email au moins 30 jours avant leur application, qui ne prend effet qu'au renouvellement suivant ; il peut résilier avant cette date sans frais." ] },
      { title: "6. Paiement et factures", paragraphs: [
        "Le paiement se fait par carte bancaire, d'avance pour chaque période, par l'intermédiaire du prestataire de paiement Stripe. Le Prestataire n'a jamais accès aux numéros de carte.",
        "En cas d'abonnement pendant l'essai, la carte est enregistrée et le premier prélèvement a lieu à la fin de l'essai.",
        "Les factures sont disponibles à tout moment dans l'espace « Abonnement » du Client." ] },
      { title: "7. Durée, renouvellement et résiliation", paragraphs: [
        "L'abonnement est conclu pour la période choisie (un mois ou un an) et se renouvelle automatiquement pour une période identique.",
        "Le Client peut résilier à tout moment depuis son espace. La résiliation prend effet à la fin de la période en cours, déjà payée, qui n'est pas remboursée, y compris pour un abonnement annuel. Aucun frais de résiliation n'est appliqué.",
        "Le Prestataire peut résilier le contrat en cas de manquement grave du Client, après une mise en demeure restée sans effet pendant 15 jours, ou sans délai en cas d'usage illicite du Service (notamment l'envoi de messages non sollicités)." ] },
      { title: "8. Retard ou défaut de paiement", paragraphs: [
        "En cas d'échec de paiement, de nouvelles tentatives sont faites automatiquement et le Client est invité à mettre à jour sa carte. L'accès est maintenu 14 jours ; au-delà, la page de réservation n'accepte plus de nouvelles demandes, les rendez-vous déjà confirmés étant maintenus.",
        "Conformément à l'article L. 441-10 du Code de commerce, toute somme non payée à l'échéance entraîne de plein droit des pénalités de retard au taux de trois fois le taux d'intérêt légal, ainsi qu'une indemnité forfaitaire pour frais de recouvrement de 40 €." ] },
      { title: "9. Crédits SMS", paragraphs: [
        "Un crédit correspond à un SMS de 160 caractères standards. Les crédits inclus dans l'abonnement sont renouvelés chaque mois et ne se reportent pas d'un mois sur l'autre.",
        "Les crédits achetés en packs n'expirent pas tant que le compte du Client est ouvert. Ils ne sont ni remboursables ni transférables. Un crédit n'est pas consommé si le SMS n'est pas parti.",
        "Lorsque les crédits sont épuisés, aucun SMS n'est envoyé et aucun dépassement n'est facturé ; les appels manqués restent enregistrés. Des plafonds de sécurité (par numéro et par jour) protègent le Client contre les envois répétés." ] },
      { title: "10. Obligations du Client", paragraphs: [
        "Le Client utilise le Service conformément à la loi et aux conditions générales d'utilisation. Il est seul responsable des informations qu'il publie, des prestations qu'il propose et de la relation avec ses propres clients.",
        "Pour les données de ses prospects et clients, le Client est responsable de traitement au sens du RGPD : il les informe de l'utilisation de leurs données et respecte leurs droits, avec l'aide du Prestataire (contrat de sous-traitance).",
        "S'il active les acomptes, le Client ouvre un compte auprès de Stripe, accepte ses conditions, et reçoit les acomptes directement sur ce compte, frais Stripe déduits (1,5 % + 0,25 € par acompte, sous réserve des tarifs de Stripe). Il fixe le montant et le délai d'annulation, informe ses clients des conditions de l'acompte et reste responsable de leur conformité au Code de la consommation.",
        "Le Client n'utilise pas les SMS du Service pour de la prospection commerciale ou des messages publicitaires, respecte les demandes d'opposition (STOP) et n'importe pas de numéros dans le Service sans base légale.",
        "Le Client garde ses identifiants confidentiels et signale sans délai toute utilisation non autorisée de son compte." ] },
      { title: "11. Disponibilité et assistance", paragraphs: [
        "Le Prestataire met en œuvre les moyens raisonnables pour que le Service soit accessible en continu, sans garantir une disponibilité ininterrompue. Des interruptions peuvent avoir lieu pour maintenance, si possible en dehors des heures ouvrées, ou en cas de panne d'un prestataire technique (hébergement, opérateurs de téléphonie et de SMS, emails).",
        `L'assistance est assurée par email (${CONTACT}), les jours ouvrés, en principe sous deux jours ouvrés.`,
        "La remise d'un SMS ou d'un email dépend des opérateurs : le Prestataire ne garantit ni sa réception ni son délai de réception." ] },
      { title: "12. Données personnelles", paragraphs: [
        "Le traitement des données des comptes clients est décrit dans la politique de confidentialité. Le traitement des données des prospects et clients du Client, réalisé pour son compte, est encadré par le contrat de sous-traitance des données, qui fait partie du contrat." ] },
      { title: "13. Responsabilité", paragraphs: [
        "Le Prestataire est tenu d'une obligation de moyens. Sa responsabilité ne peut être engagée que pour un dommage direct prouvé qui lui est imputable.",
        "Il ne répond pas des dommages indirects, notamment perte de chiffre d'affaires, de chantier, de clientèle ou de données dont le Client devait conserver une copie, ni des conséquences d'une information erronée fournie par le Client ou ses prospects.",
        "Sauf faute lourde ou intentionnelle, la responsabilité totale du Prestataire est limitée aux sommes payées par le Client au titre du Service au cours des 12 mois précédant le fait générateur." ] },
      { title: "14. Propriété intellectuelle", paragraphs: [
        "Le Service, son logiciel et ses contenus restent la propriété du Prestataire. Le Client bénéficie d'un droit d'utilisation personnel et non exclusif pendant la durée de son abonnement.",
        "Le Client reste propriétaire des données et contenus qu'il saisit ou que ses prospects transmettent (réponses, photos). Il autorise le Prestataire à les traiter dans la seule mesure nécessaire au Service." ] },
      { title: "15. Fin du contrat et réversibilité", paragraphs: [
        "À la fin du contrat, ou à tout moment sur demande, le Client peut obtenir une copie de ses données (demandes, contacts, rendez-vous) dans un format standard réutilisable, dans un délai de 30 jours.",
        "Sauf obligation légale de conservation, les données du Client sont supprimées au plus tard 3 mois après la fin du contrat, ou dans les 30 jours suivant une demande de suppression. Les copies de sauvegarde sont effacées selon leur cycle de rotation." ] },
      { title: "16. Contrats conclus hors établissement", paragraphs: [
        "Lorsque l'abonnement est conclu hors établissement (par exemple à l'issue d'une présentation sur un chantier) avec un professionnel employant cinq salariés au plus, et que l'objet du contrat n'entre pas dans le champ de son activité principale, celui-ci bénéficie des protections prévues par l'article L. 221-3 du Code de la consommation, dont un délai de rétractation de 14 jours." ] },
      { title: "17. Modification des CGV", paragraphs: [
        "Le Prestataire peut faire évoluer les CGV. La nouvelle version est communiquée par email au moins 30 jours avant son entrée en vigueur ; le Client qui la refuse peut résilier sans frais avant cette date." ] },
      { title: "18. Droit applicable et litiges", paragraphs: [
        "Les CGV sont soumises au droit français. En cas de différend, les parties recherchent d'abord une solution amiable. À défaut, le litige est porté devant les juridictions compétentes selon les règles de droit commun." ] },
    ],
  },
  {
    slug: "cgu", title: "Conditions générales d'utilisation", version: VERSION,
    sections: [
      { title: "1. Objet", paragraphs: [
        `Les présentes conditions encadrent l'utilisation du Service ${BRAND} : l'espace des entreprises clientes et les pages de réservation mises à la disposition de leurs prospects.` ] },
      { title: "2. Espace entreprise", paragraphs: [
        "L'accès est réservé aux personnes disposant d'un compte, protégé par un mot de passe d'au moins 10 caractères. En cas d'oubli, un lien de réinitialisation à usage unique, valable 30 minutes, est envoyé par email ; son utilisation ferme toutes les sessions ouvertes.",
        "Chaque utilisateur est responsable de la confidentialité de ses identifiants et des actions réalisées depuis son compte." ] },
      { title: "3. Usage acceptable", paragraphs: [
        "Il est interdit d'utiliser le Service pour envoyer des messages non sollicités ou publicitaires, publier des contenus illicites, trompeurs ou portant atteinte aux droits de tiers, tenter d'accéder aux données d'une autre entreprise, ou perturber le fonctionnement du Service.",
        "Le Prestataire peut suspendre sans délai un compte en cas d'usage manifestement illicite ou dangereux pour le Service ou pour des tiers, puis en informe le Client." ] },
      { title: "4. Pages de réservation (prospects)", paragraphs: [
        "Les prospects réservent sans créer de compte. Les informations qu'ils saisissent (coordonnées, réponses, photos) sont transmises à la seule entreprise concernée, qui en est responsable ; elles ne sont ni revendues ni partagées avec d'autres entreprises.",
        "Chaque réservation donne lieu à un lien personnel permettant de reporter ou d'annuler le rendez-vous dans le délai fixé par l'entreprise. Ce lien ne doit pas être partagé.",
        "Les photos envoyées sont ré-encodées pour supprimer leurs métadonnées, dont la position GPS." ] },
      { title: "5. SMS après appel manqué", paragraphs: [
        "Si l'entreprise renvoie ses appels non répondus vers un numéro Veanio, l'appelant entend un court message vocal l'informant qu'il va recevoir un SMS ; l'appel n'est pas enregistré.",
        "Lorsque la fonction est activée par l'entreprise, la personne dont l'appel n'a pas abouti peut recevoir un SMS unique contenant le lien de réservation de l'entreprise. Des règles limitent les envois : jamais vers un numéro masqué ou fixe, jamais la nuit, au plus un SMS pour des appels rapprochés et trois par numéro sur 30 jours. Une demande d'opposition (STOP) met fin aux envois vers ce numéro.",
        "Rappel de rendez-vous : si l'entreprise l'a activé, le client qui a laissé son numéro reçoit un SMS la veille de son rendez-vous. Ce message concerne uniquement le rendez-vous pris, sans contenu publicitaire. Il est annoncé avant la réservation et peut être arrêté à tout moment depuis le lien de gestion du rendez-vous." ] },
      { title: "5 bis. Acomptes", paragraphs: [
        "Une entreprise peut demander un acompte pour confirmer un rendez-vous. Son montant est affiché avant le paiement, qui se fait par carte sur la page sécurisée de Stripe ; le rendez-vous n'est confirmé qu'une fois l'acompte payé. Les sommes sont versées directement à l'entreprise, qui en est seule bénéficiaire : Veanio n'est pas partie au contrat de prestation.",
        "L'acompte est déduit du prix de la prestation. Il est remboursé intégralement et automatiquement si le client annule depuis son lien de gestion avant le délai d'annulation fixé par l'entreprise, ou si l'entreprise annule le rendez-vous. Il reste acquis à l'entreprise en cas d'annulation plus tardive ou d'absence, sauf geste commercial de sa part. Si le créneau n'est plus disponible au moment du paiement, l'acompte est remboursé.",
        "L'entreprise reste responsable des conditions de son acompte vis-à-vis de ses clients, notamment au regard du Code de la consommation." ] },
      { title: "5 ter. Avis clients", paragraphs: [
        "Après un rendez-vous réservé via Veanio et non annulé, le client reçoit par e-mail un lien personnel pour noter l'entreprise de 1 à 5 étoiles, avec un commentaire facultatif. Un seul avis par rendez-vous : les avis sont donc vérifiés, c'est-à-dire laissés par des personnes ayant réellement pris rendez-vous. Aucune contrepartie n'est proposée en échange d'un avis.",
        "Les avis sont publiés sans contrôle préalable, avec le prénom et l'initiale du nom de leur auteur, la prestation, la date du rendez-vous et celle de l'avis, du plus récent au plus ancien. La note moyenne porte sur tous les avis publiés. L'entreprise peut répondre publiquement, mais ne peut ni modifier ni supprimer un avis.",
        "Un avis peut être signalé par l'entreprise ou par toute personne à " + CONTACT + ". L'équipe Veanio retire un avis injurieux, diffamatoire, discriminatoire, sans rapport avec la prestation, contenant des données personnelles ou manifestement faux ; elle en informe son auteur sur demande. Les avis sont conservés tant que la page de l'entreprise est en ligne." ] },
      { title: "6. Page de réservation de l'entreprise", paragraphs: [
        "Chaque entreprise cliente dispose d'une page publique (adresse /r/…) qu'elle personnalise : nom, logo, photo, description, prestations, prix, horaires, coordonnées. Elle est seule responsable de ces contenus, de leur exactitude (notamment des prix affichés, exprimés toutes taxes comprises pour les particuliers) et du respect des droits des tiers (droit à l'image, droit d'auteur, marques).",
        "Une adresse et un QR code permettent de partager la page. Tant que l'entreprise n'a pas choisi d'apparaître dans l'annuaire, sa page n'est pas proposée aux moteurs de recherche." ] },
      { title: "7. Annuaire des professionnels", paragraphs: [
        "L'inscription à l'annuaire est facultative, gratuite et réversible à tout moment depuis « Ma page ». Une entreprise inscrite y apparaît avec son nom, son métier, sa ville et son code postal, son logo et sa photo, sa phrase d'accroche, le nombre de prestations, le prix le plus bas (si elle affiche ses prix) et son prochain créneau libre. Sa page devient alors visible des moteurs de recherche.",
        "Critères de classement (article L111-7 du Code de la consommation) : les résultats sont filtrés selon le métier, le lieu, le nom et la disponibilité demandés par le visiteur, puis classés par proximité (même code postal d'abord, puis codes postaux les plus proches dans le même département), puis en faisant passer les fiches complètes (avec logo) avant les autres, puis par ancienneté d'inscription. Aucun classement n'est payant ni influencé par une rémunération, un lien capitalistique ou contractuel particulier : toutes les entreprises clientes sont traitées de la même façon.",
        "Depuis la page d'une entreprise inscrite, le visiteur qui ne trouve pas de créneau peut afficher d'autres professionnels du même métier à proximité. Cette fonction est désactivée par défaut : elle n'apparaît que sur les pages des entreprises inscrites à l'annuaire qui l'ont expressément activée dans « Ma page », et peut être retirée à tout moment.",
        "Veanio n'intervient pas dans la relation entre le particulier et le professionnel : le contrat de prestation est conclu directement entre eux. Veanio ne vérifie pas les qualifications des professionnels, qui restent responsables de leurs prestations." ] },
      { title: "8. Demandes, réclamations et SAV", paragraphs: [
        "Depuis la page d'une entreprise, un visiteur peut lui adresser une question, une réclamation ou une demande de service après-vente. Le message est transmis à la seule entreprise concernée, qui y répond directement ; Veanio ne traite pas ces demandes pour son compte.",
        "Un visiteur qui a perdu son lien de gestion peut le demander de nouveau en indiquant son adresse email : le lien est envoyé uniquement à l'adresse enregistrée lors de la réservation, et la réponse affichée est la même que l'adresse soit connue ou non." ] },
      { title: "9. Disponibilité", paragraphs: [
        "Les conditions de disponibilité et d'assistance sont celles des conditions générales de vente (article 11)." ] },
    ],
  },
  {
    slug: "confidentialite", title: "Politique de confidentialité", version: "28 décembre 2026",
    sections: [
      { title: "1. Qui est responsable de vos données", paragraphs: [
        `Pour les comptes des entreprises clientes (identité, email, facturation, utilisation du Service), le responsable du traitement est ${PROVIDER}. Contact : ${CONTACT}.`,
        "Pour les données des prospects et clients qui réservent un rendez-vous ou dont l'appel a été manqué, le responsable du traitement est l'entreprise concernée. Le Prestataire agit alors comme sous-traitant, uniquement sur ses instructions (voir le contrat de sous-traitance). Pour exercer vos droits sur ces données, adressez-vous en priorité à cette entreprise." ] },
      { title: "2. Données traitées, finalités et bases légales", paragraphs: [
        "Comptes clients : nom, email, mot de passe chiffré (jamais lisible), entreprise, abonnement, et réponse facultative à la question « Comment avez-vous connu Veanio ? » (mesure de nos canaux, intérêt légitime). Finalités : fournir le Service, facturer, assister, sécuriser, améliorer la mise en route (combien de comptes ont vérifié leurs horaires ou reçu une première réservation, en totaux). Pendant l'essai, quelques emails de conseil et l'annonce de sa fin sont envoyés ; chaque conseil contient un lien pour ne plus en recevoir. Si vous demandez le SMS d'essai, votre numéro sert à cet envoi seulement : Veanio n'en garde qu'une empreinte illisible pendant 30 jours, pour éviter les abus. Base légale : exécution du contrat ; intérêt légitime pour les conseils et les totaux ; obligations légales pour la facturation.",
        "Prospects (pour le compte des entreprises) : prénom, nom, téléphone, email, adresse du rendez-vous, réponses au questionnaire, photos facultatives, créneau choisi ; pour un appel manqué : numéro appelant, date, durée de sonnerie, SMS envoyé, ouverture du lien. Pour la garde d'enfants et les crèches : nombre et âge des enfants, renseignés par le parent. Liste d'attente : prénom, e-mail, téléphone facultatif et disponibilités, conservés 60 jours au plus ou jusqu'à désinscription (lien dans chaque e-mail). Aucune donnée de santé n'est demandée : les champs libres ne doivent pas servir à transmettre des informations médicales. Finalités : organiser le rendez-vous demandé, le confirmer et le rappeler, permettre à l'entreprise de le préparer.",
        "Application Android, réponse automatique aux appels manqués (facultative, activée par le professionnel sur son téléphone, après acceptation) : l'application lit le journal d'appels du téléphone pour y repérer les appels manqués, et seulement ceux-là sont transmis à Veanio (numéro, date, durée de sonnerie, et si le numéro figure dans le répertoire). Les autres appels, le contenu du répertoire et les SMS ne quittent jamais le téléphone ; l'application n'écoute aucune conversation et ne lit aucun SMS. Le professionnel peut tout arrêter à tout moment dans l'application, ou en retirant les autorisations dans les réglages du téléphone.",
        "Demandes, réclamations et SAV envoyées depuis une page (pour le compte de l'entreprise) : type de demande, nom, email et/ou téléphone, message. Finalité : permettre à l'entreprise d'y répondre. Base légale (pour l'entreprise) : mesures précontractuelles ou exécution du contrat, ou intérêt légitime à traiter les réclamations.",
        "Employés des entreprises clientes (pour le compte de l'entreprise, qui est leur employeur) : nom, poste, e-mail d'accès, téléphone, type et dates de contrat, horaires, congés et absences (type, dates, durée), heures supplémentaires, note interne facultative ; portrait et présentation si l'entreprise choisit de les publier sur sa page, avec l'accord de la personne. Finalités : répartir les rendez-vous, suivre les congés et le temps de travail. Base légale (pour l'entreprise) : exécution du contrat de travail et obligations de l'employeur. Aucun motif médical, numéro de sécurité sociale ni salaire n'est demandé : ces informations ne doivent pas être saisies dans les champs libres. Le type d'absence n'est visible que du responsable et de l'employé concerné. Si l'entreprise l'active, le prénom et le poste de l'employé sont proposés aux clients dans le formulaire de réservation. L'entreprise informe elle-même ses employés de ce suivi.",
        "Demandes de rendez-vous et candidatures de vendeurs indépendants envoyées depuis le site (Veanio responsable) : nom, entreprise, métier, ville, email, téléphone, disponibilités, message ou expérience, statut professionnel. Finalités : organiser un rendez-vous commercial ; étudier une candidature et, le cas échéant, conclure un contrat d'apporteur. Base légale : mesures précontractuelles prises à votre demande. Les demandes de rendez-vous sont enregistrées dans l'outil de suivi de l'équipe Veanio et lui sont envoyées par email (messagerie Google Gmail) ; les candidatures sont seulement envoyées par email.",
        "Coordonnées laissées pendant la démonstration, et suivi des inscriptions (Veanio responsable) : nom, téléphone ou email, métier, site d'origine de la visite, démonstration terminée ou non, notes et dates d'échange de l'équipe. La démonstration s'utilise sans rien laisser : dans ce cas, personne n'est identifié. Finalités : vous recontacter pour présenter le Service, et vous aider à démarrer après une inscription. Base légale : votre consentement pour la démonstration, que vous pouvez retirer à tout moment en nous écrivant ; mesures précontractuelles et exécution du contrat pour l'inscription. Ces informations sont visibles de la seule équipe Veanio.",
        "Entreprises contactées par Veanio pour présenter le Service (Veanio responsable) : nom, SIRET, métier, adresse, nom du dirigeant, site internet et adresse mail professionnelle, avec la page où elle est publiée ; messages envoyés et réponses reçues. Sources : base publique SIRENE, liste des entreprises RGE de l'ADEME, OpenStreetMap et site internet de l'entreprise. Chaque message est relu par une personne avant son envoi et indique d'où vient l'adresse. Base légale : intérêt légitime à proposer un service en rapport avec l'activité de l'entreprise. Vous pouvez vous opposer à tout moment, sans donner de raison : répondez STOP, ouvrez le lien présent dans chaque message ou écrivez-nous. Vos coordonnées et les messages sont alors effacés ; il ne reste que le SIRET, le nom et l'empreinte illisible de l'adresse, pour ne plus vous écrire. Les messages passent par la messagerie Google Gmail de l'équipe.",
        "Annuaire et pages publiques (Veanio responsable) : informations professionnelles que l'entreprise choisit de publier (nom, métier, ville, code postal, logo, photo, description, prestations, prix, prochain créneau). Finalité : permettre aux particuliers de trouver un professionnel et de réserver. Base légale : exécution du contrat et choix de l'entreprise (inscription facultative, retrait à tout moment). Si l'entreprise est une personne physique (entrepreneur individuel), seules les informations qu'elle a elle-même saisies sont publiées.",
        "Sécurité et prévention des abus (Veanio responsable) : adresse IP et compte visé, conservés uniquement en mémoire pendant quelques minutes à une heure pour limiter les tentatives répétées (connexion, formulaires) ; journaux techniques de l'hébergeur, conservés pour une courte durée. Base légale : intérêt légitime à protéger le Service et ses utilisateurs.",
        "Fréquentation du site veanio.fr (Veanio responsable) : nombre de visites, de pages vues, de démonstrations, d'étapes d'inscription et d'inscriptions par jour, avec le nom du site d'origine (Instagram, Google…). Ce sont de simples compteurs : aucun cookie déposé pour cela, aucune adresse IP ni identifiant enregistrés. Si vous êtes connecté, votre session sert seulement à ne pas compter les passages de l'équipe Veanio ; ceux des robots ne le sont pas non plus. Base légale : intérêt légitime à savoir si le site est utile.",
        "Agendas extérieurs (facultatif, à l'initiative de l'entreprise) : si l'entreprise relie un agenda Google, Apple ou Outlook, Veanio garde l'adresse secrète de cet agenda, chiffrée, et uniquement les horaires occupés. Les titres, lieux et invités ne sont jamais enregistrés. L'entreprise peut aussi créer une adresse secrète pour afficher ses rendez-vous Veanio dans son agenda habituel ; elle la désactive quand elle veut.",
        "Messages d'une entreprise à ses clients (pour le compte de l'entreprise) : réponses, notes internes et, lorsque l'entreprise envoie des offres, date d'envoi, motif (accord donné ou client déjà venu) et choix de la personne. Chaque offre contient un lien pour ne plus en recevoir, pris en compte immédiatement. Base légale (pour l'entreprise) : consentement, ou intérêt légitime à proposer des services similaires à ses propres clients.",
        "Fiches clients (pour le compte de l'entreprise) : photos et documents que l'équipe ajoute (résultat d'une prestation, devis signé). Ils sont visibles par l'équipe seulement et effacés avec la fiche. L'entreprise informe ses clients avant d'y ranger une photo où ils sont reconnaissables.",
        "Assistant : les questions courantes sont traitées sur les serveurs de Veanio, sans prestataire extérieur. La question et sa réponse sont gardées 30 jours, visibles par leur auteur seulement, qui peut les effacer à tout moment.",
        "Assistant avec intelligence artificielle (facultatif, désactivé par défaut, activé par le propriétaire de l'espace) : la question posée, les prénoms des clients concernés, l'initiale de leur nom, les prestations et les horaires nécessaires à la réponse sont transmis à un fournisseur d'intelligence artificielle, Anthropic (États-Unis). Les numéros de téléphone, les adresses e-mail et les notes privées ne le sont pas, sauf si la personne les écrit elle-même dans sa question. L'assistant prépare des actions ; aucune n'est exécutée sans la confirmation d'une personne. Les questions et les réponses sont effacées de Veanio après 30 jours.",
        "Incidents techniques (Veanio responsable) : endroit du code et type d'erreur, sans donnée personnelle, pour corriger les pannes.",
        "Statistiques : uniquement agrégées par entreprise (nombre de demandes, taux de conversion). Aucune donnée n'est revendue, utilisée à des fins publicitaires, ni utilisée pour entraîner un modèle d'intelligence artificielle." ] },
      { title: "3. Destinataires et sous-traitants", paragraphs: [
        "Les données ne sont accessibles qu'à l'entreprise concernée et, si nécessaire, au Prestataire pour assurer le Service ou l'assistance.",
        "Sous-traitants techniques : Supabase (base de données et fichiers, serveurs à Paris), Render (application, serveurs à Francfort), Netlify (site internet), Brevo (emails et SMS, France), Stripe (paiements des abonnements et, pour le compte des entreprises qui l'activent, des acomptes de rendez-vous : le numéro de carte est saisi chez Stripe et n'est jamais transmis à Veanio ni à l'entreprise), Twilio (réception des appels renvoyés vers les numéros Veanio : numéro de l'appelant, numéro appelé, date et durée ; aucun enregistrement de la conversation).",
        "Fiche Google (facultatif, à l'initiative de l'entreprise) : si l'entreprise connecte son compte Google pour publier son lien de réservation, Veanio reçoit une autorisation d'accès à ses fiches d'établissement, conservée chiffrée. Elle sert uniquement à afficher la liste de ses fiches et à y ajouter, modifier ou retirer ce lien. Aucune autre donnée du compte Google n'est lue ni conservée, rien n'est vendu, partagé ou utilisé pour la publicité ou l'entraînement d'une intelligence artificielle. L'utilisation des informations reçues des API Google respecte les règles relatives aux données utilisateur des services API Google, y compris les exigences d'utilisation limitée. L'entreprise peut déconnecter son compte à tout moment (Ma page › Partager) : l'autorisation est alors révoquée et supprimée.",
        "Instagram (facultatif, à l'initiative de l'entreprise) : l'entreprise prépare dans Veanio des textes, des photos et des vidéos. Si elle relie son compte Instagram professionnel, Veanio reçoit de Meta une autorisation d'accès, conservée chiffrée, ainsi que le nom du compte, le nombre d'abonnés, ses publications et leurs statistiques (vues, comptes touchés, mentions J'aime, commentaires en nombre, partages, enregistrements). Ces informations servent uniquement à publier ce que l'entreprise a validé et à lui montrer ses résultats. Veanio ne lit ni les messages privés, ni la liste des abonnés, ni le texte des commentaires. Rien n'est vendu, partagé ou utilisé pour la publicité ou l'entraînement d'une intelligence artificielle. Les fichiers publiés sont effacés de Veanio deux jours après leur mise en ligne, et ceux d'un brouillon oublié après deux mois. L'entreprise peut déconnecter son compte à tout moment (rubrique Instagram › Déconnecter), ou retirer Veanio dans les réglages d'Instagram : l'autorisation et les statistiques sont alors effacées immédiatement. Une demande d'effacement envoyée depuis Instagram ou Facebook est traitée de la même façon, sans délai. Si l'entreprise relie Muse, l'assistant de Meta, celui-ci lit dans Veanio le texte, les photos et les vidéos des publications qu'elle a validées, et rien d'autre ; ce que Meta en fait ensuite relève de ses propres conditions. Cet accès se retire à tout moment (rubrique Instagram › Retirer l'accès). L'entreprise demande l'accord des personnes reconnaissables avant de publier leur image.",
        "Render, Netlify, Stripe et Twilio ont leur siège aux États-Unis, Supabase à Singapour ; la messagerie de l'équipe commerciale est Google Gmail (États-Unis). Les données des entreprises et de leurs prospects sont stockées dans l'Union européenne (Paris et Francfort). Tout accès ou transfert hors de l'Union européenne est encadré par le Data Privacy Framework UE–États-Unis lorsque la société y est certifiée et, à défaut ou en complément, par les clauses contractuelles types de la Commission européenne prévues dans les accords de traitement des données de ces prestataires." ] },
      { title: "4. Durées de conservation", paragraphs: [
        "Comptes clients, avec les demandes envoyées à Veanio depuis l'espace : pendant le contrat, puis 3 ans (prescription). Factures : 10 ans (obligation comptable), chez le prestataire de paiement.",
        "Demandes de rendez-vous commercial, coordonnées laissées pendant la démonstration, et entreprises contactées par Veanio : 3 ans après le dernier échange. Candidatures de vendeurs non retenues : 2 ans au plus, sauf demande de suppression plus tôt.",
        "Données des prospects : selon les instructions de l'entreprise, et au plus 3 ans après le dernier contact. Demandes, réclamations et SAV : 3 ans après leur envoi, puis effacement automatique (l'entreprise peut les supprimer plus tôt). Journaux d'appels et de SMS : 12 mois. Absences et heures des employés : 5 ans au plus, puis effacement automatique (l'entreprise peut effacer plus tôt les données d'une personne partie). Fiche d'annuaire : jusqu'au retrait de l'inscription ou la fin du contrat. Espaces de démonstration : supprimés automatiquement sous 2 heures.",
        "Jetons de connexion et de réinitialisation : quelques minutes à 30 jours selon leur usage. Copies de sauvegarde, lorsqu'il en existe : effacées selon leur cycle de rotation." ] },
      { title: "5. Sécurité", paragraphs: [
        "Connexions chiffrées (HTTPS, HSTS), mots de passe chiffrés avec l'algorithme Argon2, cloisonnement strict des données de chaque entreprise au niveau de la base de données, accès aux fichiers réservé à l'entreprise concernée et affichés dans un contexte isolé, suppression des métadonnées des photos, limitation des tentatives par adresse et par compte, refus des requêtes envoyées depuis un autre site (protection CSRF), politique de sécurité du contenu (CSP). Un test d'intrusion interne est réalisé à chaque évolution importante." ] },
      { title: "6. Vos droits", paragraphs: [
        `Vous disposez d'un droit d'accès, de rectification, d'effacement, de limitation, d'opposition et de portabilité. Écrivez à ${CONTACT} ; une réponse vous est apportée dans un délai d'un mois.`,
        "Vous pouvez introduire une réclamation auprès de la CNIL (www.cnil.fr)." ] },
    ],
  },
  {
    slug: "sous-traitance", title: "Contrat de sous-traitance des données", version: VERSION,
    sections: [
      { title: "1. Objet", paragraphs: [
        "Le présent contrat, annexé aux CGV, définit les conditions dans lesquelles le Prestataire (le « Sous-traitant ») traite des données personnelles pour le compte du Client (le « Responsable du traitement »), conformément à l'article 28 du règlement (UE) 2016/679 (RGPD). Il s'inspire des clauses contractuelles types adoptées par la Commission européenne (décision 2021/915)." ] },
      { title: "2. Description du traitement", paragraphs: [
        "Nature et finalité : hébergement et fonctionnement du Service de prise de rendez-vous et de récupération des appels manqués (collecte des demandes, proposition de créneaux, notifications, report et annulation, renvoi du lien de gestion, SMS après appel manqué, réception des questions, réclamations et demandes de SAV, statistiques).",
        "Personnes concernées : prospects et clients du Responsable du traitement, personnes l'ayant appelé ou lui ayant écrit depuis sa page. Données : identité, coordonnées, adresse, réponses aux questions, photos, numéro de téléphone, informations sur les rendez-vous, appels et messages.",
        "Durée : celle du contrat, puis jusqu'à la suppression ou la restitution des données (article 8)." ] },
      { title: "3. Instructions", paragraphs: [
        "Le Sous-traitant ne traite les données que sur instruction documentée du Responsable du traitement : le contrat, la configuration de son espace et ses demandes écrites. Il l'informe s'il estime qu'une instruction est contraire à la réglementation." ] },
      { title: "4. Confidentialité et sécurité", paragraphs: [
        "Les personnes autorisées à traiter les données sont soumises à une obligation de confidentialité.",
        "Le Sous-traitant met en œuvre les mesures de l'article 32 du RGPD, notamment : chiffrement des communications, mots de passe chiffrés (Argon2), cloisonnement des données de chaque client au niveau de la base de données, accès aux fichiers restreint, suppression des métadonnées des photos." ] },
      { title: "5. Sous-traitants ultérieurs", paragraphs: [
        "Le Responsable du traitement autorise le recours aux sous-traitants ultérieurs listés dans la politique de confidentialité. Le Sous-traitant l'informe par email de tout ajout ou remplacement au moins 30 jours à l'avance ; le Responsable du traitement peut s'y opposer et, à défaut d'accord, résilier sans frais.",
        "Le Sous-traitant impose à ses sous-traitants ultérieurs des obligations équivalentes et reste responsable de leur exécution." ] },
      { title: "6. Assistance", paragraphs: [
        "Le Sous-traitant aide le Responsable du traitement à répondre aux demandes d'exercice des droits des personnes, transmet sans délai toute demande reçue directement, et l'assiste pour la sécurité, les analyses d'impact et la consultation de la CNIL le cas échéant." ] },
      { title: "7. Violations de données", paragraphs: [
        "Le Sous-traitant notifie au Responsable du traitement toute violation de données personnelles dans les meilleurs délais, et au plus tard 48 heures après en avoir pris connaissance, avec les informations disponibles (nature, données et personnes concernées, conséquences probables, mesures prises), afin de lui permettre de respecter son propre délai de notification à la CNIL." ] },
      { title: "8. Fin du traitement", paragraphs: [
        "À la fin du contrat, le Sous-traitant restitue les données sur demande dans un format standard sous 30 jours, puis les supprime au plus tard 3 mois après la fin du contrat, sauf obligation légale de conservation. Les copies de sauvegarde sont effacées selon leur cycle de rotation." ] },
      { title: "9. Contrôle", paragraphs: [
        "Le Sous-traitant met à disposition les informations nécessaires pour démontrer le respect de ses obligations. Un audit peut être réalisé, aux frais du Responsable du traitement, avec un préavis de 30 jours, sans accès aux données des autres clients." ] },
      { title: "10. Obligations du Responsable du traitement", paragraphs: [
        "Le Responsable du traitement fournit des instructions licites, informe les personnes concernées de l'utilisation de leurs données (notamment de l'envoi d'un SMS après un appel manqué), dispose d'une base légale pour chaque traitement et respecte les oppositions." ] },
    ],
  },
  {
    slug: "cookies", title: "Cookies", version: VERSION,
    sections: [
      { title: "Ce que nous déposons", paragraphs: [
        "Un seul cookie, strictement nécessaire : le cookie de session de l'espace entreprise (« venio_session »), déposé à la connexion pour vous garder connecté. Il ne sert à aucun suivi.",
        "L'annuaire, les pages de réservation et le site ne déposent aucun cookie. Les vidéos de présentation sont hébergées par nos soins (aucun lecteur tiers de type YouTube).",
        "Sur les pages de réservation, la progression du parcours est conservée dans le stockage local de votre navigateur pour vous permettre de reprendre plus tard ; elle n'est pas transmise à des tiers." ] },
      { title: "Ce que nous ne déposons pas", paragraphs: [
        "Aucun cookie publicitaire, aucun outil de mesure d'audience déposant des cookies : la fréquentation du site est comptée par nos soins, avec de simples totaux par jour. C'est pourquoi aucun bandeau de consentement n'est affiché. Si cela change, ce bandeau sera ajouté avant tout dépôt." ] },
    ],
  },
];
