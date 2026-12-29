// Preços em Portugal: o mesmo preço que em França. O tratamento do IVA para um cliente português depende do estatuto do Veanio e do
// cliente (autoliquidação): nada é prometido aqui até ser confirmado por um contabilista. Ver docs/portugais.md.
export const VAT_REGISTERED = false;

export const PRICE = {
  month: "39 € por mês",
  monthPerCompany: "39 € por mês e por empresa",
  annual: "397,80 € por ano, ou seja, 33,15 € por mês",
  note: "Preço por empresa. O tratamento do IVA é indicado antes da subscrição.",
  short: "",
  faqTtc: "O preço apresentado é o preço faturado pelo Veanio. O tratamento do IVA para a sua empresa é indicado antes da subscrição.",
};

export const htCents = (ttcCents: number) => ttcCents;
