// Navigation de la vitrine : cinq entrées principales, le reste dans le pied de page et le bas du menu mobile.
export type NavItem = { href: string; label: string };

export const NAV: NavItem[] = [
  { href: "/fonctionnalites", label: "Fonctionnalités" },
  { href: "/secteurs", label: "Métiers" },
  { href: "/tarifs", label: "Tarifs" },
  { href: "/demo", label: "Démo" },
  { href: "/aide", label: "Aide" },
];

export const NAV_MORE: NavItem[] = [
  { href: "/contact", label: "Être rappelé" },
  { href: "/faq", label: "Questions fréquentes" },
  { href: "/application", label: "Application" },
  { href: "/ressources", label: "Conseils" },
];

export const FOOTER: { title: string; items: NavItem[] }[] = [
  { title: "Découvrir", items: [
    ...NAV.slice(0, 4), { href: "/application", label: "Application Android" },
    { href: "/logiciel-prise-de-rendez-vous", label: "Logiciel de prise de rendez-vous" }, { href: "/sms-appel-manque", label: "SMS après appel manqué" },
    { href: "/alternative-planity", label: "Veanio et Planity" }, { href: "/veanio-vs-calendly", label: "Veanio ou Calendly" }] },
  { title: "Par métier", items: [
    { href: "/logiciel-rendez-vous-coiffeur", label: "Coiffeurs" }, { href: "/logiciel-rendez-vous-barbier", label: "Barbiers" },
    { href: "/logiciel-rendez-vous-prothesiste-ongulaire", label: "Prothésistes ongulaires" }, { href: "/logiciel-rendez-vous-artisan", label: "Artisans du bâtiment" },
    { href: "/logiciel-rendez-vous-plombier", label: "Plombiers" }, { href: "/logiciel-rendez-vous-electricien", label: "Électriciens" },
    { href: "/logiciel-rendez-vous-menuisier", label: "Menuisiers" }, { href: "/logiciel-rendez-vous-cuisiniste", label: "Cuisinistes" },
    { href: "/logiciel-rendez-vous-garage", label: "Garages" }, { href: "/logiciel-reservation-menage-domicile", label: "Ménage à domicile" },
    { href: "/logiciel-reservation-baby-sitter", label: "Baby-sitters" }, { href: "/logiciel-reservation-creche", label: "Crèches" },
    { href: "/logiciel-reservation-pet-sitting", label: "Pet sitters" }, { href: "/logiciel-rendez-vous-demenageur", label: "Déménageurs" },
    { href: "/logiciel-rendez-vous-agence-immobiliere", label: "Agences immobilières" }] },
  { title: "Besoin d'aide", items: [
    { href: "/aide", label: "Bien démarrer" }, { href: "/guide", label: "Guide illustré" }, { href: "/faq", label: "Questions fréquentes" },
    { href: "/ressources", label: "Conseils" }, { href: "/contact", label: "Être rappelé" }] },
  { title: "Vos accès", items: [
    { href: "/connexion", label: "Espace professionnel" }, { href: "/inscription", label: "Créer un compte" },
    { href: "/trouver", label: "Trouver un professionnel" }, { href: "/devenir-vendeur", label: "Devenir vendeur Veanio" }] },
];

export const LEGAL: NavItem[] = [
  { href: "/legal/mentions-legales", label: "Mentions légales" }, { href: "/legal/cgv", label: "CGV" }, { href: "/legal/cgu", label: "CGU" },
  { href: "/legal/confidentialite", label: "Confidentialité" }, { href: "/legal/sous-traitance", label: "Sous-traitance des données" }, { href: "/legal/cookies", label: "Cookies" },
];

export const SOCIALS: (NavItem & { handle: string })[] = [
  { href: "https://www.instagram.com/veanio35/", label: "Instagram", handle: "@veanio35" },
  { href: "https://www.tiktok.com/@veanio588", label: "TikTok", handle: "@veanio588" },
];

export const CONTACT_EMAIL = "veniopro.contact@gmail.com";
