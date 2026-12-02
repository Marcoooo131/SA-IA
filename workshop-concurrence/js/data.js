/* ==========================================================================
   Workshop « Sector Alarm face à la concurrence » – contenu
   --------------------------------------------------------------------------
   Sources :
   - Concurrents : 4 captures fournies (assets/capture-*.png), complétées
     par des recherches web le 02/12/2026 (sites des marques, partenaires
     distributeurs, comparateurs). Verisure : recherches web uniquement.
   - Sector Alarm : site officiel sectoralarm.fr, consulté le 19/11/2026.
   Statuts du tableau : "ok" inclus (vert), "opt" option ou sous conditions
   (orange), "no" non inclus (rouge), "na" information non disponible (gris),
   "info" donnée neutre (prix, engagement).
   Pour compléter une case Sector Alarm : remplacer ["na", "Non précisé"]
   par le statut et le texte confirmés en interne.
   ========================================================================== */
window.WORKSHOP = {
  title: 'Sector Alarm face à la concurrence',
  sourcesDate: '19/11/2026',
  webDate: '02/12/2026',

  /* ---------- Slide 1 ---------- */
  intro: {
    title: 'SECTOR ALARM VS LA CONCURRENCE',
    kicker: 'Workshop Movers · 20 à 30 minutes',
    hook: 'Un client ne compare pas toujours deux entreprises. Il compare deux promesses de sécurité.',
    actors: [
      { name: 'Sector Alarm', tag: 'Notre offre', main: true },
      { name: 'Verisure', tag: 'Leader du marché' },
      { name: 'Homiris', tag: 'Confort · Sérénité' },
      { name: 'Nexecur', tag: 'Initiale · Intégrale' },
      { name: 'IMA Protect', tag: 'À la carte · Tout inclus' },
      { name: 'Orange', tag: 'Maison Protégée · 40 €' }
    ],
    question: 'Selon vous, quels sont les trois critères que les clients regardent en priorité lorsqu\'ils comparent deux sociétés de télésurveillance ?',
    hints: [
      'Le prix mensuel… et ce qu\'il comprend vraiment',
      'Ce qui se passe quand l\'alarme se déclenche (qui traite l\'alerte, en combien de temps)',
      'L\'intervention sur place et la mise en sécurité',
      'Le matériel et l\'installation',
      'L\'engagement et la confiance dans l\'entreprise'
    ]
  },

  /* ---------- Slide 2 : tableau ---------- */
  columns: [
    { name: 'Sector Alarm', sub: ['Essentiel / Sérénité'], main: true },
    { name: 'Verisure', sub: ['Sur devis'] },
    { name: 'Homiris', sub: ['Confort', 'Sérénité'] },
    { name: 'Nexecur', sub: ['Initiale', 'Intégrale'] },
    { name: 'IMA Protect', sub: ['À la carte', 'Tout inclus'] },
    { name: 'Orange', sub: ['Maison Protégée'] }
  ],
  /* Une ligne = libellé + une liste de cellules par colonne (une par formule).
     Ordre des colonnes : Sector Alarm, Verisure, Homiris, Nexecur, IMA Protect, Orange.
     key: true = écart majeur, mis en avant avec le bouton « Faire ressortir les écarts ». */
  rows: [
    { label: 'Prix mensuel', key: true, cells: [
      [['info', 'dès 37,90 € / 43,90 €']],
      [['info', 'dès 29,90 € appt / 39,90 € maison']],
      [['info', 'dès 19,50 €'], ['info', 'dès 29,50 €']],
      [['info', 'dès 21,90 €'], ['info', 'dès 32,90 €']],
      [['info', 'Sur devis'], ['info', 'dès 37,99 €']],
      [['info', '40 €']]
    ] },
    { label: 'Engagement', cells: [
      [['info', '12 mois minimum']],
      [['info', 'Souvent 36 mois']],
      [['info', '12 mois'], ['info', '12 mois']],
      [['info', '12 mois'], ['info', '12 mois']],
      [['info', '12 mois'], ['na', 'Non précisé']],
      [['info', '12 mois']]
    ] },
    { label: 'Matériel', key: true, cells: [
      [['opt', 'Frais en sus*']],
      [['opt', 'Frais d\'install. dès 299 € HT']],
      [['ok', 'Mis à dispo.'], ['ok', 'Mis à dispo.']],
      [['ok', 'Mis à dispo.'], ['ok', 'Mis à dispo.']],
      [['opt', 'Selon formule'], ['ok', 'En location']],
      [['ok', 'Mis à dispo.']]
    ] },
    { label: 'Détecteurs mouvement avec images', cells: [
      [['opt', 'Selon pack']],
      [['opt', 'Selon pack']],
      [['na', 'Non précisé'], ['na', 'Non précisé']],
      [['na', 'Non précisé'], ['na', 'Non précisé']],
      [['ok', 'Inclus'], ['ok', 'Inclus']],
      [['ok', 'Inclus']]
    ] },
    { label: 'Détecteurs d\'ouverture', cells: [
      [['opt', 'Selon pack']],
      [['opt', 'Selon pack']],
      [['na', 'Non précisé'], ['na', 'Non précisé']],
      [['na', 'Non précisé'], ['na', 'Non précisé']],
      [['ok', 'Inclus'], ['ok', 'Inclus']],
      [['ok', 'Inclus']]
    ] },
    { label: 'Détecteur de fumée', cells: [
      [['opt', 'Selon pack']],
      [['na', 'Non précisé']],
      [['opt', 'Option'], ['ok', 'Inclus']],
      [['na', 'Non précisé'], ['ok', 'Inclus']],
      [['opt', 'Option'], ['ok', 'Inclus']],
      [['opt', 'Option (dès 2,50 €/mois)']]
    ] },
    { label: 'Application mobile', cells: [
      [['ok', 'Incluse']],
      [['ok', 'Incluse']],
      [['na', 'Non précisé'], ['na', 'Non précisé']],
      [['ok', 'Incluse'], ['ok', 'Incluse']],
      [['ok', 'Incluse'], ['ok', 'Incluse']],
      [['ok', 'Incluse']]
    ] },
    { label: 'Installation professionnelle', cells: [
      [['ok', 'Incluse']],
      [['opt', 'Payante (promos)']],
      [['ok', 'Incluse'], ['ok', 'Incluse']],
      [['opt', '149 € (souvent offerts)'], ['opt', '149 € (souvent offerts)']],
      [['opt', '99 € mise en service'], ['opt', '99 € mise en service']],
      [['ok', 'Incluse']]
    ] },
    { label: 'Télésurveillance 24h/24 et 7j/7', key: true, cells: [
      [['ok', 'Incluse']],
      [['ok', 'Incluse']],
      [['ok', 'Incluse'], ['ok', 'Incluse']],
      [['opt', 'Option / relais'], ['ok', 'Incluse']],
      [['opt', 'Périodes choisies'], ['ok', 'Incluse']],
      [['ok', 'Incluse']]
    ] },
    { label: 'Traitement des alertes', key: true, cells: [
      [['ok', 'Opérateur < 20 s**']],
      [['ok', 'Annoncé < 10 s***']],
      [['opt', 'Analyse : option'], ['ok', 'Analyse incluse']],
      [['opt', 'Après 90 s si indispo.'], ['ok', 'À chaque alerte']],
      [['na', 'Non précisé'], ['na', 'Non précisé']],
      [['ok', 'Annoncé en 20 s']]
    ] },
    { label: 'Vérification audio et vidéo', cells: [
      [['opt', 'Photo + audio selon config.']],
      [['opt', 'Photos du détecteur']],
      [['na', 'Non précisé'], ['na', 'Non précisé']],
      [['opt', 'Selon service'], ['ok', 'Incluse']],
      [['na', 'Non précisé'], ['na', 'Non précisé']],
      [['opt', 'Photos du détecteur']]
    ] },
    { label: 'Téléinterpellation', cells: [
      [['na', 'Non précisé']],
      [['na', 'Non précisé']],
      [['na', 'Non précisé'], ['na', 'Non précisé']],
      [['na', 'Non précisé'], ['na', 'Non précisé']],
      [['opt', 'Selon formule'], ['ok', 'Incluse']],
      [['na', 'Non précisé']]
    ] },
    { label: 'Intervention d\'un agent', key: true, cells: [
      [['opt', 'Si incident confirmé']],
      [['na', 'Non précisé']],
      [['opt', 'Payante à la demande'], ['ok', 'Si nécessaire']],
      [['na', 'Non précisé'], ['opt', 'Forces de l\'ordre en priorité']],
      [['opt', 'Option'], ['opt', 'Selon nécessité']],
      [['opt', 'Selon conditions']]
    ] },
    { label: 'Gardiennage', key: true, cells: [
      [['na', 'Non précisé']],
      [['na', 'Non précisé']],
      [['no', 'Non inclus'], ['ok', 'Inclus']],
      [['na', 'Non précisé'], ['na', 'Non précisé']],
      [['opt', 'Option'], ['opt', 'Selon nécessité']],
      [['opt', 'Jusqu\'à 15 h']]
    ] },
    { label: 'Dispositif anti-intrusion actif', cells: [
      [['na', 'Non précisé']],
      [['opt', 'Brouillard (ZeroVision) en option']],
      [['na', 'Non précisé'], ['na', 'Non précisé']],
      [['na', 'Non précisé'], ['na', 'Non précisé']],
      [['na', 'Non précisé'], ['na', 'Non précisé']],
      [['na', 'Non précisé']]
    ] },
    { label: 'Maintenance', cells: [
      [['ok', 'Durée du contrat']],
      [['na', 'Non précisé']],
      [['ok', 'Incluse'], ['ok', 'Incluse']],
      [['na', 'Non précisé'], ['na', 'Non précisé']],
      [['opt', 'Selon formule'], ['ok', 'Incluse']],
      [['ok', 'Incluse']]
    ] },
    { label: 'Changement des piles', cells: [
      [['na', 'Non précisé']],
      [['na', 'Non précisé']],
      [['ok', 'Inclus'], ['ok', 'Inclus']],
      [['na', 'Non précisé'], ['na', 'Non précisé']],
      [['na', 'Non précisé'], ['na', 'Non précisé']],
      [['ok', 'Inclus']]
    ] }
  ],
  tableNotes: [
    '* Sector Alarm : frais de mise à disposition du matériel en plus de l\'abonnement (Essentiel dès 799 € TTC, Sérénité dès 999 € TTC, hors promotion). Prix « dès » relevés sur les sites et comparateurs : ils varient selon le logement, le partenaire et les promotions.',
    '** Temps de réaction moyen sur les alarmes prioritaires (mesure interne auditée par SBSC). *** Annonce commerciale Verisure, conditions non détaillées. Homiris « gardiennage » = mesures de sauvegarde (gardiennage ou sécurisation des issues).'
  ],

  /* ---------- Slide 3 : fiches ---------- */
  competitors: [
    {
      name: 'Verisure',
      price: 'Sur devis : dès 29,90 €/mois (appartement), 39,90 €/mois (maison) ; frais d\'installation dès 299 € HT, souvent remisés',
      gear: 'Kit adapté au logement : centrale, détecteurs de mouvement avec images (3 photos par déclenchement), application My Verisure ; caméras et brouillard anti-cambriolage en complément',
      plus: 'N°1 en France (650 000 clients annoncés), brouillard anti-cambriolage déclenché à distance après vérification, prise en charge annoncée en moins de 10 s',
      limits: 'Pas de prix ferme sans devis, engagement souvent de 36 mois ; intervention d\'un agent, maintenance et piles non détaillés publiquement',
      client: '« Verisure, c\'est le leader, tout le monde les connaît. »'
    },
    {
      name: 'Homiris',
      price: 'Confort dès 19,50 € (appt) / 24,50 € (maison), Sérénité dès 29,50 € / 34,50 € ; tarifs différents selon le partenaire (banque, assureur) ; engagement 12 mois',
      gear: 'Matériel, installation, maintenance et remplacement des piles compris ; détecteur de fumée en option (Confort) ou inclus (Sérénité)',
      plus: 'Une formule de base modulable (Confort) et une formule complète (Sérénité) : analyse par un opérateur, intervention d\'un agent, mesures de sauvegarde',
      limits: 'En Confort : analyse opérateur en option, intervention facturée à la demande, mesures de sauvegarde non incluses ; options payantes en plus (ex. inondation 1,50 €/mois)',
      client: '« Je ne paie que les options dont j\'ai vraiment besoin. »'
    },
    {
      name: 'Nexecur',
      price: 'Le prix d\'appel le plus bas : dès 21,90 € (Initiale), dès 32,90 € (Intégrale) ; engagement 12 mois ; 149 € d\'installation, souvent offerts avec 1 à 6 mois d\'abonnement',
      gear: 'Matériel mis à disposition, installation pro, application, vidéo en direct (les 2 formules) ; détecteur de fumée connecté inclus en Intégrale',
      plus: 'Filiale du Crédit Agricole. Initiale : le client gère lui-même ses alertes. Intégrale : télésurveillance 24/7, opérateur à chaque alerte',
      limits: 'En Initiale : opérateur seulement après 90 s si le client est indisponible. Après vérification, appel des forces de l\'ordre privilégié plutôt que l\'envoi d\'un agent',
      client: '« À 21,90 € par mois, je paie beaucoup moins cher. »'
    },
    {
      name: 'IMA Protect',
      price: 'Tout inclus dès 37,99 € + 99 € TTC de mise en service ; À la carte sur devis (engagement 12 mois) ; distribué par MAIF, Matmut, MACSF',
      gear: 'Centrale, clavier avec sirène, détecteurs d\'ouverture et de mouvement avec image ; en Tout inclus : détecteur de fumée connecté, haut-parleur de téléinterpellation, 2 badges',
      plus: 'Téléinterpellation, intervention d\'un agent et gardiennage affichés dans l\'offre ; « satisfait ou remboursé » 1 mois (Matmut)',
      limits: 'Intervention et gardiennage : « selon nécessité » (Tout inclus), en option (À la carte) ; télésurveillance pendant les périodes choisies en À la carte',
      client: '« Chez eux, j\'ai le gardiennage et l\'intervention d\'un agent. »'
    },
    {
      name: 'Orange',
      price: 'Maison Protégée : 40 €/mois, engagement 12 mois ; promotions fréquentes (mois offerts, prix réduit la 1re année)',
      gear: 'Centrale, clavier avec sirène, 5 détecteurs (mouvement avec images, infrarouges, choc et ouverture), 4 badges',
      plus: 'Installation, application, télésurveillance 24/7, prise en charge annoncée en 20 s, maintenance et piles incluses ; centre certifié APSAD R31',
      limits: 'Intervention d\'un agent selon conditions, gardiennage limité à 15 h consécutives, détecteur de fumée en option',
      client: '« Matériel et installation pro pour 40 € par mois, tout compris, chez mon opérateur. »'
    }
  ],

  /* ---------- Slide 4 : défendre Sector Alarm ---------- */
  proofs: [
    { icon: 'headset', text: 'Télésurveillance 24h/24 et 7j/7 incluse dans l\'abonnement' },
    { icon: 'timer', text: 'Réaction en moins de 20 secondes en moyenne sur les alarmes prioritaires (mesure auditée)' },
    { icon: 'eye', text: 'Levée de doute : images du détecteur photo, contact téléphonique, écoute audio selon l\'installation' },
    { icon: 'shieldCheck', text: 'Si l\'incident est confirmé : envoi d\'un agent de sécurité et appel des services compétents' },
    { icon: 'truck', text: 'Installation professionnelle incluse, en moins de 24 h (sous réserve d\'éligibilité)' },
    { icon: 'repeat', text: 'Maintenance pendant toute la durée du contrat, application mobile incluse' }
  ],
  toCheck: 'À confirmer en interne avant de l\'affirmer au client : gardiennage, téléinterpellation, changement des piles, contenu exact des packs Essentiel et Sérénité, dispositif anti-intrusion.',
  method: [
    {
      n: 1, title: 'ACCUEILLIR', icon: 'ear',
      goal: 'Comprendre ce qui plaît au client dans l\'offre concurrente.',
      questions: [
        '« Qu\'est-ce qui vous a particulièrement intéressé dans cette offre ? »',
        '« Est-ce principalement le prix ou les prestations proposées ? »'
      ],
      answer: '« C\'est normal de comparer, et vous avez raison de le faire. Dites-moi ce qui vous a plu, qu\'on regarde ensemble si cela correspond à vos besoins. »'
    },
    {
      n: 2, title: 'COMPARER', icon: 'search',
      goal: 'Identifier les différences réelles entre les prestations.',
      questions: [
        '« Avez-vous vérifié ce qui est réellement compris dans l\'abonnement ? »',
        '« Si vous deviez choisir entre un tarif plus bas et un niveau de service différent, qu\'est-ce qui serait le plus important pour vous ? »'
      ],
      answer: '« Regardons les deux offres ligne par ligne : la télésurveillance 24/7 est-elle comprise ? Qui traite l\'alerte, et en combien de temps ? Que se passe-t-il si l\'intrusion est confirmée ? »'
    },
    {
      n: 3, title: 'VALORISER', icon: 'shieldCheck',
      goal: 'Expliquer concrètement ce que le client conserve ou gagne avec Sector Alarm.',
      questions: [
        '« Qu\'est-ce qui compte le plus pour vous quand l\'alarme se déclenche et que vous n\'êtes pas joignable ? »'
      ],
      answer: '« Avec nous, vous gardez une télésurveillance 24/7 comprise dans l\'abonnement : nos opérateurs réagissent en moins de 20 secondes en moyenne, vérifient l\'alerte, et envoient un agent si l\'incident est confirmé. Et la maintenance est assurée pendant tout le contrat. »'
    }
  ],

  /* ---------- Slide 5 : mises en situation ---------- */
  situations: [
    {
      title: 'Le prix', icon: 'wallet',
      quote: 'J\'ai trouvé une offre à 21,90 € chez Nexecur. Pourquoi je continuerais à payer plus cher chez vous ?',
      questions: [
        '« Ce tarif comprend-il une télésurveillance 24/7 avec un opérateur ? »',
        '« Si l\'alarme se déclenche et que vous ne répondez pas, qui prend le relais ? »',
        '« Qu\'est-ce qui compte le plus pour vous : le montant mensuel ou ce qui se passe en cas d\'alerte ? »'
      ],
      answer: 'Le 21,90 € correspond à la formule Initiale : la télésurveillance y est « en option / relais » et un opérateur ne traite l\'alerte qu\'après 90 secondes si le client est indisponible. La formule avec opérateur à chaque alerte est affichée dès 32,90 €. Chez Sector Alarm, la télésurveillance 24/7 est comprise dans l\'abonnement.',
      watch: 'Comparer à formule équivalente (Intégrale), et rester transparent : chez nous, le matériel est facturé en plus de l\'abonnement. Nexecur offre souvent l\'installation et plusieurs mois : comparer sur la durée d\'engagement.'
    },
    {
      title: 'Les prestations', icon: 'shield',
      quote: 'Chez IMA Protect, j\'ai le gardiennage et l\'intervention d\'un agent.',
      questions: [
        '« Dans quelle offre : À la carte ou Tout inclus ? »',
        '« Avez-vous vu à quelles conditions ces services sont prévus ? »',
        '« Qu\'attendez-vous concrètement après une intrusion ? »'
      ],
      answer: 'Chez IMA Protect, intervention et gardiennage sont « en option » dans l\'offre À la carte et « selon nécessité » dans l\'offre Tout inclus (dès 37,99 € + 99 € TTC de mise en service). Chez Sector Alarm, si la levée de doute confirme l\'incident, un agent de sécurité est envoyé sur place et les services compétents sont contactés.',
      watch: 'Le gardiennage chez Sector Alarm n\'est pas détaillé sur le site : ne pas l\'affirmer sans validation interne.'
    },
    {
      title: 'Le matériel', icon: 'truck',
      quote: 'Orange me propose du matériel et une installation professionnelle pour 40 € par mois.',
      questions: [
        '« Combien de détecteurs, et de quels types ? »',
        '« Que se passe-t-il après le déclenchement : intervention, gardiennage, dans quelles limites ? »',
        '« Sur combien de temps vous engagez-vous ? »'
      ],
      answer: 'L\'offre Orange Maison Protégée à 40 € comprend 5 détecteurs et 4 badges, avec un engagement de 12 mois ; l\'intervention d\'un agent est « selon conditions » et le gardiennage limité à 15 heures. Chez Sector Alarm : installation professionnelle en moins de 24 h, télésurveillance 24/7, réaction moyenne en moins de 20 secondes, maintenance pendant tout le contrat.',
      watch: 'Engagement identique (12 mois minimum chez nous). Orange annonce aussi une prise en charge en 20 s : ne pas en faire un argument différenciant. Parler de service rendu, pas uniquement de matériel.'
    },
    {
      title: 'La formule', icon: 'target',
      quote: 'Chez Homiris, je peux prendre une formule moins chère et ajouter les options dont j\'ai besoin.',
      questions: [
        '« Quelles options vous seraient indispensables ? »',
        '« Une fois ces options ajoutées, quel serait le total mensuel ? »',
        '« Qu\'est-ce qui doit absolument être compris pour que vous soyez serein ? »'
      ],
      answer: 'Confort démarre à 19,50 € (appartement) ou 24,50 € (maison), mais le détecteur de fumée et l\'analyse par un opérateur sont en option, l\'intervention d\'un agent est une « option temporaire » et les mesures de sauvegarde ne sont pas incluses. Il faut comparer le total, options comprises, avec ce qui est inclus chez Sector Alarm : télésurveillance 24/7, levée de doute, maintenance.',
      watch: 'Les tarifs Homiris changent selon le partenaire (banque, assureur, énergéticien) : faire préciser au client le prix exact de son devis.'
    },
    {
      title: 'La marque', icon: 'trophy',
      quote: 'Verisure, c\'est le numéro 1. Pourquoi je prendrais un autre que le leader ?',
      questions: [
        '« Qu\'est-ce qui vous rassure chez eux : la marque, un équipement précis, une recommandation ? »',
        '« Avez-vous reçu un devis écrit ? Sur combien de mois vous engagez-vous ? »',
        '« Les frais d\'installation et les équipements en plus sont-ils compris dans le prix annoncé ? »'
      ],
      answer: 'Verisure n\'affiche pas de prix ferme sans devis : dès 29,90 € (appartement) ou 39,90 € (maison), plus des frais d\'installation dès 299 € HT, et un engagement souvent de 36 mois. Chez Sector Alarm : 12 mois minimum, installation professionnelle en moins de 24 h, télésurveillance 24/7 et réaction moyenne en moins de 20 s mesurée et auditée.',
      watch: 'Ne jamais dénigrer une marque connue. Verisure annonce une prise en charge en moins de 10 s (conditions non publiées) : ne pas engager de bataille de chiffres, revenir au besoin du client et à l\'engagement.'
    }
  ],

  /* ---------- Slide 6 : conclusion ---------- */
  rules: [
    'Ne jamais critiquer gratuitement la concurrence.',
    'Ne jamais comparer uniquement les mensualités.',
    'Toujours vérifier les prestations réellement incluses.',
    'Revenir systématiquement aux besoins et aux attentes du client.'
  ],
  finalQuestion: 'Si votre client vous dit qu\'il a trouvé moins cher ailleurs, quelle sera votre première question ?',
  finalHints: [
    '« Qu\'est-ce qui vous a plu dans cette offre ? »',
    '« Qu\'est-ce qui est compris dans ce prix ? »',
    '« Qu\'est-ce qui est le plus important pour vous en cas d\'alerte ? »'
  ],
  closing: 'Notre objectif n\'est pas d\'être systématiquement les moins chers. Notre objectif est que le client comprenne pourquoi il choisit de rester chez Sector Alarm.',

  /* ---------- Notes de l'animateur (touche N) ---------- */
  notes: [
    '≈ 4 min. Lire l\'accroche, présenter les 6 acteurs. Poser la question, noter 3 critères dans les cases, puis révéler les pistes.',
    '≈ 6 min. Laisser lire 30 s. Cliquer « Faire ressortir les écarts » : prix, matériel, télésurveillance, traitement des alertes, intervention, gardiennage. Rappeler que le gris n\'est pas un « non ». L\'« offre à 40 € » des captures est Orange Maison Protégée (identifiée par recherche web).',
    '≈ 5 min. Une fiche par concurrent : demander à l\'équipe pourquoi un client pourrait choisir cette offre AVANT de révéler l\'argument client. Pas de dénigrement.',
    '≈ 5 min. Dérouler les 3 étapes. N\'utiliser que les preuves Sector Alarm affichées ; le reste est à confirmer en interne.',
    '≈ 8 min. Choisir 2 ou 3 situations parmi 5. 2 min de jeu, 1 min de débrief. Au moins 2 questions de découverte avant de répondre. Révéler ensuite les pistes.',
    '≈ 3 min. Révéler les 4 règles une par une, poser la question finale, conclure sur la phrase.'
  ]
};
