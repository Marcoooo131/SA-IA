// Menus du site, en un seul endroit. La version portugaise a les siens (nav.pt.ts) : seulement les pages qui existent en portugais.
type Lien = { href: string; label: string };
export const NAV: Lien[] = [
  { href: "/fonctionnalites", label: "Fonctionnalités" },
  { href: "/assistant", label: "Assistant" },
  { href: "/secteurs", label: "Secteurs" },
  { href: "/tarifs", label: "Tarifs" },
  { href: "/demo", label: "Démo" },
  { href: "/aide", label: "Aide" },
  { href: "/ressources", label: "Ressources" },
  { href: "/faq", label: "FAQ" },
  { href: "/application", label: "Appli" },
  { href: "/contact", label: "Rendez-vous" },
];
/** Pied de page : liens en plus du menu, puis colonnes. Une colonne vide n'est pas affichée. */
export const PLUS: Lien[] = [{ href: "/a-propos", label: "À propos" }];
export const METIERS_LIENS: Lien[] = [
  { href: "/logiciel-rendez-vous-coiffeur", label: "Coiffeurs" }, { href: "/logiciel-rendez-vous-barbier", label: "Barbiers" }, { href: "/logiciel-rendez-vous-prothesiste-ongulaire", label: "Prothésistes ongulaires" },
  { href: "/logiciel-rendez-vous-artisan", label: "Artisans du bâtiment" }, { href: "/logiciel-rendez-vous-plombier", label: "Plombiers" }, { href: "/logiciel-rendez-vous-electricien", label: "Électriciens" }, { href: "/logiciel-rendez-vous-menuisier", label: "Menuisiers" }, { href: "/logiciel-rendez-vous-cuisiniste", label: "Cuisinistes" }, { href: "/logiciel-reservation-menage-domicile", label: "Ménage à domicile" },
  { href: "/logiciel-reservation-baby-sitter", label: "Baby-sitters" }, { href: "/logiciel-reservation-creche", label: "Crèches et micro-crèches" },
  { href: "/logiciel-reservation-pet-sitting", label: "Pet sitters" }, { href: "/logiciel-rendez-vous-coach-sportif", label: "Coachs sportifs" }, { href: "/logiciel-rendez-vous-massage", label: "Massage et bien-être" }, { href: "/logiciel-rendez-vous-garage", label: "Garages" }, { href: "/logiciel-rendez-vous-demenageur", label: "Déménageurs" },
  { href: "/logiciel-rendez-vous-agence-immobiliere", label: "Agences immobilières" },
];
export const USAGES: Lien[] = [
  { href: "/sms-appel-manque", label: "SMS après appel manqué" }, { href: "/logiciel-prise-de-rendez-vous", label: "Prise de rendez-vous en ligne" }, { href: "/logiciel-planning-equipe", label: "Planning d'équipe" },
  { href: "/logiciel-gestion-clients", label: "Gestion de clients" }, { href: "/carte-de-fidelite-digitale", label: "Carte de fidélité digitale" },
];
export const COMPARER: Lien[] = [{ href: "/alternative-planity", label: "Alternative à Planity" }, { href: "/veanio-vs-calendly", label: "Veanio ou Calendly" }];
export const LEGAL: Lien[] = [
  { href: "/legal/mentions-legales", label: "Mentions légales" },
  { href: "/legal/cgv", label: "CGV" },
  { href: "/legal/cgu", label: "CGU" },
  { href: "/legal/confidentialite", label: "Confidentialité" },
  { href: "/legal/sous-traitance", label: "Sous-traitance des données" },
  { href: "/legal/cookies", label: "Cookies" },
];
/** L'annuaire et le réseau de vendeurs ne concernent que la France pour l'instant. */
export const ANNUAIRE = true;
