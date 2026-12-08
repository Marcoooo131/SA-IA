// Adresse publique du site (liens absolus : balises canoniques, Open Graph, plan du site, données structurées).
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://veanio.fr").replace(/\/$/, "");
export const SITE_NAME = "Veanio";
export const SITE_DESCRIPTION =
  "Prise de rendez-vous en ligne pour artisans, coiffeurs et prothésistes ongulaires : page de réservation, annuaire, " +
  "SMS après un appel manqué, confirmations et rappels. 39 € par mois, sans engagement.";
