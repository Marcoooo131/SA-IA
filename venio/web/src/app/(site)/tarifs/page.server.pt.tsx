import type { Metadata } from "next";
import { PageHero } from "@/components/site/SiteChrome";
import { PricingTable } from "@/components/site/PricingTable";
import { Alert } from "@/components/ui";
import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbs, graph, organization, software, webPage } from "@/lib/schema";
import { getPublicPlans } from "@/lib/server";
import { PRICE } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "Preços: 39 € por mês, teste gratuito de 14 dias",
  description: "Um só plano por empresa, sem fidelização nem comissão: marcação online, SMS depois de uma chamada perdida, lembretes e fichas de clientes. 39 € por mês.",
  alternates: { canonical: "/pt/precos" },
};
export const revalidate = 600;

const FAQ = [
  ["O preço é por utilizador?", "Não: é por empresa, seja qual for o tamanho da equipa. Cada pessoa pode ter o seu próprio acesso à sua agenda, sem suplemento."],
  ["É preciso cartão bancário para o teste?", "Não. Se subscrever durante o teste, o cartão fica registado e a primeira cobrança acontece no fim do teste."],
  ["O que acontece se não subscrever no fim do teste?", "A sua página deixa de aceitar novas marcações e o seu espaço fica em pausa. As marcações confirmadas mantêm-se, os seus dados são conservados e pode exportá-los. Volta tudo assim que subscrever. Avisamos por e-mail dois dias antes."],
  ["Posso passar ao plano anual ou cancelar?", "Sim, a partir do seu espaço. O plano anual é de 12 meses, com 15 % de desconto; o plano mensal cancela-se a qualquer momento, com efeito no fim do período já pago, sem custos."],
  ["Quanto custam os SMS?", "Nada ao Veanio: saem do seu telemóvel Android, com o seu tarifário."],
  ["Quanto custa o plano anual?", `${PRICE.annual}: 15 % de desconto em troca de um compromisso de 12 meses.`],
];

export default async function PricingPage() {
  const data = await getPublicPlans();
  return (
    <>
      <JsonLd data={graph(organization, software, webPage("/pt/precos", "Preços do Veanio", metadata.description!), breadcrumbs(["Preços", "/pt/precos"]))} />
      <PageHero eyebrow="Preços do Veanio" title="Um preço simples, por empresa." intro="Uma marcação a mais por mês pode bastar para pagar a subscrição. Sem fidelização, com teste gratuito." />
      <div className="mx-auto max-w-6xl px-5 pb-20">
        {data ? <PricingTable data={data} /> : <Alert kind="info" title="Um só plano">{PRICE.month}, sem fidelização, depois de 14 dias de teste gratuito sem cartão bancário. No plano anual: {PRICE.annual}.</Alert>}
      </div>
      <section className="border-t border-line bg-surface">
        <div className="mx-auto max-w-3xl px-5 py-20">
          <h2 className="font-display text-4xl font-semibold text-ink">Perguntas sobre os preços</h2>
          <dl className="mt-10 divide-y divide-line">
            {FAQ.map(([q, a]) => <div key={q} className="py-5"><dt className="font-semibold text-ink">{q}</dt><dd className="mt-2 text-ink-muted">{a}</dd></div>)}
          </dl>
        </div>
      </section>
    </>
  );
}
