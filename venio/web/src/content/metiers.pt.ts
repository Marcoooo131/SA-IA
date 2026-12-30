// Uma só página de utilização em português por agora: a resposta às chamadas perdidas.
export type Metier = {
  slug: string; path?: string; vertical?: string; sector: string; usage?: string; title: string; description: string; h1: string; intro: string; heading?: string;
  capture: { src: string; alt: string }; benefits: { title: string; text: string }[]; steps: string[];
  sections?: { title: string; paragraphs: string[]; list?: string[] }[]; faq: { q: string; a: string }[];
};
export const METIERS: Metier[] = [{
  slug: "sms-appel-manque", path: "/pt/sms-chamada-perdida", usage: "appels-manques", sector: "artisans",
  title: "SMS automático depois de uma chamada perdida",
  description: "Não pôde atender? A aplicação Veanio envia um SMS com o seu link: o cliente marca sozinho ou pede que lhe ligue. Teste gratuito de 14 dias.",
  h1: "Uma chamada perdida já não é um cliente perdido.",
  intro: "Quando não pode atender, quem liga recebe um SMS com o seu link. Marca sozinho ou pede que lhe ligue de volta.",
  capture: { src: "pt-lien-sms.jpg", alt: "Página aberta a partir do SMS depois de uma chamada perdida: fazer uma marcação, marcação existente ou pedir contacto (dados de demonstração)" },
  benefits: [
    { title: "Um SMS logo a seguir", text: "Quem ligou recebe uma mensagem curta com o seu link de marcação, enquanto ainda está a pensar em si." },
    { title: "Escolhas simples", text: "Nova marcação, pergunta sobre uma marcação existente ou pedido de contacto: cada pedido chega ao sítio certo." },
    { title: "Sem SMS inúteis", text: "Chamadas desligadas de imediato, números fixos ou estrangeiros, clientes que já têm marcação: as regras evitam os envios desnecessários." },
    { title: "O seu horário respeitado", text: "Fora do seu horário não sai nenhum SMS: é você que escolhe quando o Veanio responde por si." },
    { title: "Chamadas recuperadas à vista", text: "Chamadas perdidas, SMS enviados, marcações conseguidas: vê o que a função lhe traz." },
    { title: "Com o seu número", text: "No Android, a aplicação envia o SMS a partir do seu número e com o seu tarifário, mesmo fechada." },
  ],
  steps: ["Crie o seu espaço e a sua página de marcações.", "Instale a aplicação Veanio no seu telemóvel Android e ative a resposta automática.", "Adapte o SMS e o seu horário."],
  faq: [
    { q: "Fico com o meu número de telefone?", a: "Sim. Os seus clientes continuam a ligar para o número de sempre. Só as chamadas não atendidas dão origem a um SMS." },
    { q: "E com um iPhone?", a: "A resposta automática por SMS só funciona, por agora, com um telemóvel Android. O resto do Veanio funciona em qualquer telemóvel ou computador." },
    { q: "O SMS sai para todas as chamadas?", a: "Não. As regras evitam os envios inúteis: chamadas desligadas de imediato, clientes que já têm uma marcação, chamadas fora do seu horário." },
    { q: "É preciso cartão bancário para experimentar?", a: "Não. O teste gratuito dura 14 dias, sem cartão bancário e sem compromisso." },
    { q: "Onde estão alojados os dados dos meus clientes?", a: "Na União Europeia. Cada empresa só acede aos seus próprios dados, que pode exportar ou eliminar a qualquer momento." },
  ],
}];
export const signupHref = (m: Metier) => (m.usage ? "/pt/criar-conta" : `/pt/criar-conta?metier=${m.sector}`);
export const metierBySlug = (slug: string) => METIERS.find((m) => m.slug === slug);
