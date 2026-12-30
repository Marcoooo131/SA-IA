type Lien = { href: string; label: string };
export const NAV: Lien[] = [
  { href: "/pt/funcionalidades", label: "Funcionalidades" },
  { href: "/pt/sms-chamada-perdida", label: "Chamadas perdidas" },
  { href: "/pt/setores", label: "Atividades" },
  { href: "/pt/precos", label: "Preços" },
  { href: "/pt/demonstracao", label: "Demonstração" },
  { href: "/pt/perguntas-frequentes", label: "Perguntas frequentes" },
  { href: "/pt/aplicacao", label: "Aplicação" },
  { href: "/pt/contacto", label: "Contacto" },
];
export const PLUS: Lien[] = [];
export const METIERS_LIENS: Lien[] = [
  { href: "/pt/setores#coiffure", label: "Cabeleireiros" }, { href: "/pt/setores#ongles", label: "Manicures e nail designers" }, { href: "/pt/setores#bien-etre", label: "Bem-estar e massagem" },
  { href: "/pt/setores#artisans", label: "Construção e remodelação" }, { href: "/pt/setores#garages", label: "Oficinas" }, { href: "/pt/setores#menage", label: "Limpezas ao domicílio" },
  { href: "/pt/setores#garde-enfants", label: "Babysitters" }, { href: "/pt/setores#creche", label: "Creches" }, { href: "/pt/setores#pet-sitting", label: "Pet sitters" },
  { href: "/pt/setores#sport", label: "Personal trainers" }, { href: "/pt/setores#immobilier", label: "Agências imobiliárias" }, { href: "/pt/setores#demenagement", label: "Mudanças" },
];
export const USAGES: Lien[] = [];
export const COMPARER: Lien[] = [];
// Os textos legais existem, por agora, apenas em francês: di-lo-emos claramente em vez de os traduzir sem revisão jurídica.
export const LEGAL: Lien[] = [
  { href: "/legal/mentions-legales", label: "Aviso legal (em francês)" },
  { href: "/legal/cgv", label: "Condições de venda (em francês)" },
  { href: "/legal/cgu", label: "Condições de utilização (em francês)" },
  { href: "/legal/confidentialite", label: "Privacidade (em francês)" },
  { href: "/legal/sous-traitance", label: "Tratamento de dados (em francês)" },
  { href: "/legal/cookies", label: "Cookies (em francês)" },
];
export const ANNUAIRE = false;
