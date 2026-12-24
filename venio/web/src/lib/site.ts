// Adresse publique du site (liens absolus : balises canoniques, Open Graph, plan du site, données structurées).
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://veanio.fr").replace(/\/$/, "");
export const SITE_NAME = "Veanio";
export const SITE_DESCRIPTION =
  "Veanio prend vos rendez-vous à votre place : SMS après un appel manqué, réservation en ligne, agenda et rappels. " +
  "39 € par mois, essai gratuit 14 jours.";
