// Adresse publique du site (liens absolus : balises canoniques, Open Graph, plan du site, données structurées).
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://venio-web-w0z6.onrender.com").replace(/\/$/, "");
export const SITE_NAME = "Venio";
export const SITE_DESCRIPTION =
  "Prise de rendez-vous en ligne pour artisans, coiffeurs et prothésistes ongulaires : page de réservation, annuaire, " +
  "SMS après un appel manqué, confirmations et rappels. 39 € par mois, sans engagement.";
