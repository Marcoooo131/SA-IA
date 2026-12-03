// Textes de la voix off, scène par scène (même ordre que les scènes de videos.js).
// {affiché|prononcé} : le sous-titre montre « affiché », la voix dit « prononcé ».
// Pour les scènes erreur → solution : { a: avant la bascule, b: après }.
export const VOIX = {
  1: [
    "Ton meuble de cuisine ne rentrera pas. Sauf si tu mesures comme un pro.",
    "Étape {1|une} : mesure chaque mur en {3|trois} points. Près du sol, à mi-hauteur et près du plafond. Un mur n'est jamais droit.",
    "Étape {2|deux} : garde la plus petite valeur. Trop long, le meuble ne rentre pas. Un peu court, un fileur rattrape l'écart.",
    "Étape {3|trois} : note tout en millimètres. « Environ {3,20 m|trois mètres vingt} », c'est le meilleur moyen de rater ta commande.",
    "Et enfin, compare les deux diagonales. Égales, la pièce est d'équerre. Sinon, un mur est de travers.",
    "Ce tuto, c'est une seule page sur les {216|deux cent seize} de mon ebook : Ma cuisine de A à Z.",
    "Le lien est dans ma bio. Et enregistre la vidéo pour ton projet !",
  ],
  2: [
    "Tu fais {10|dix} allers-retours pour cuire des pâtes ? Le secret des cuisinistes, c'est le triangle.",
    "D'abord, repère tes {3|trois} postes : le froid, l'eau et le chaud. Frigo, évier, plaque.",
    "Relie-les. Plus ton triangle est court et équilibré, moins tu marches à chaque repas.",
    "Entre l'évier et la plaque, garde un plan continu de {80|quatre-vingts} à {120 cm|cent vingt centimètres}. C'est là que tu prépares.",
    "Pour circuler : {90 cm|quatre-vingt-dix centimètres} minimum, {120|cent vingt} pour cuisiner à deux. En dessous, on se gêne et les portes se percutent.",
    "Ce tuto, c'est une seule page sur les {216|deux cent seize} de mon ebook : Ma cuisine de A à Z.",
    "Le lien est dans ma bio. Abonne-toi pour la suite de la série !",
  ],
  3: [
    "Mal au dos en cuisinant ? Ce n'est pas toi. C'est ton plan de travail.",
    "Le bon repère : ton plan doit se trouver {10|dix} à {15 cm|quinze centimètres} sous tes coudes, bras pliés.",
    "Soit entre {85|quatre-vingt-cinq} et {95 cm|quatre-vingt-quinze centimètres} selon ta taille. Le standard ne convient pas à tout le monde.",
    "Les meubles hauts se posent au moins {50 cm|cinquante centimètres} au-dessus du plan. Plus haut si tu es grand.",
    "Pour régler tout ça, on joue sur les pieds des meubles, en partant du point le plus haut du sol.",
    "Ce tuto, c'est une seule page sur les {216|deux cent seize} de mon ebook : Ma cuisine de A à Z.",
    "Le lien est dans ma bio. Et enregistre la vidéo pour ton projet !",
  ],
  4: [
    "Ta porte de cuisine est de travers ? {3|Trois} vis, {30|trente} secondes.",
    "Chaque charnière a {3|trois} vis de réglage : profondeur, hauteur, latéral. Et l'ordre compte.",
    "D'abord, la profondeur : la porte vient se plaquer contre le caisson.",
    "Ensuite, la hauteur : on aligne le haut des portes voisines.",
    "Et enfin, le latéral, pour des jeux réguliers partout. Refais un petit réglage après quelques semaines.",
    "Ce tuto, c'est une seule page sur les {216|deux cent seize} de mon ebook : Ma cuisine de A à Z.",
    "Le lien est dans ma bio. Abonne-toi pour la suite de la série !",
  ],
  5: [
    "{3|Trois} erreurs qui ruinent une cuisine neuve. Vérifie la numéro {3|trois} avant de commander.",
    { a: "Erreur numéro {1|un} : oublier le fileur. Sans lui, la porte bute contre le mur.",
      b: "La solution : un fileur contre chaque mur et dans chaque angle." },
    { a: "Erreur numéro {2|deux} : poser sans niveau. Un sol n'est jamais plat, alors le plan penche.",
      b: "Trace une ligne de niveau, et règle chaque pied." },
    { a: "Erreur numéro {3|trois} : le lave-vaisselle loin de l'évier. Ses tuyaux sont courts.",
      b: "Place-le juste à côté de l'évier." },
    "Les {9|neuf} erreurs les plus coûteuses, et comment les éviter, sont dans mon ebook : Ma cuisine de A à Z.",
    "Le lien est dans ma bio. Et enregistre la vidéo pour ton projet !",
  ],
};

// Découpe un texte en mots affichés + texte prononcé, avec la plage de caractères prononcés de chaque mot.
export function parseVoix(src) {
  const words = [];
  let spoken = "";
  const re = /\{([^|}]+)\|([^}]+)\}|(\S+)|(\s+)/g;
  let m;
  while ((m = re.exec(src))) {
    if (m[4]) { spoken += " "; continue; }
    if (m[1]) {
      const start = spoken.length;
      spoken += m[2];
      const parts = m[1].split(" ");
      // plusieurs mots affichés pour un passage prononcé : on répartit la plage
      const len = m[2].length;
      parts.forEach((p, i) => words.push({ text: p, a: start + Math.floor((len * i) / parts.length), b: start + Math.floor((len * (i + 1)) / parts.length) - 1 }));
    } else {
      // un mot « collé » à une balise (ex. « {216|…}, ») reste un mot à part entière
      const start = spoken.length;
      spoken += m[3];
      words.push({ text: m[3], a: start, b: spoken.length - 1 });
    }
  }
  return { words, spoken };
}
