// Apresentação oficial do Veanio em português. Apenas o que está disponível hoje em Portugal: os SMS saem do telemóvel Android do
// profissional; o número Veanio, os SMS pagos à unidade, o diretório e o complemento Planity só existem em França.
import { PRICE } from "@/lib/pricing";

export const CONTENT_UPDATED = "2026-12-29";

export const DEFINITION =
  "O Veanio é um software de marcações online para independentes e pequenas empresas. " +
  "Quando não pode atender, envia o seu link de marcação por SMS, regista a marcação, confirma-a e lembra o cliente na véspera.";

export const SOCIALS = [
  { href: "https://www.instagram.com/veanio35/", label: "Instagram", handle: "@veanio35" },
  { href: "https://www.tiktok.com/@veanio588", label: "TikTok", handle: "@veanio588" },
];

export const FACTS: [string, string][] = [
  ["Serviço", "Software de marcações online, no navegador e em aplicação Android"],
  ["Para quem", "Independentes e pequenas empresas que trabalham por marcação"],
  ["Preço", `${PRICE.monthPerCompany}, ou ${PRICE.annual}`],
  ["Teste gratuito", "14 dias, sem cartão bancário"],
  ["Fidelização", "Nenhuma no plano mensal; 12 meses no plano anual"],
  ["Comissão", "Nenhuma sobre as marcações"],
  ["Dados", "Alojados na União Europeia"],
];

export const DOES = [
  "Enviar um SMS com o seu link de marcação depois de uma chamada perdida, a partir do seu telemóvel Android",
  "Mostrar uma página de marcações em seu nome, com os seus serviços, os seus preços e os seus horários realmente livres",
  "Fazer as perguntas úteis antes da marcação, com fotografias",
  "Confirmar, lembrar na véspera e deixar o cliente reagendar ou cancelar sozinho",
  "Guardar uma ficha por cliente e uma lista de espera",
  "Gerir a agenda, as férias e as ausências da sua equipa",
  "Recolher opiniões de clientes que vieram mesmo",
];
export const DOES_NOT = [
  "Atender o telefone de viva voz: o Veanio responde por SMS",
  "Fazer os seus orçamentos e faturas",
  "Processar salários",
];
export const DIFFERENT: [string, string][] = [];
export const NAME_NOTE = "";
