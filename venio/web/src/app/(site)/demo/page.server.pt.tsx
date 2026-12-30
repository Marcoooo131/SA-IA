import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageHero } from "@/components/site/SiteChrome";
import { DayPlay } from "@/components/site/DayPlay";
import { breadcrumbs, graph } from "@/lib/schema";

export const metadata: Metadata = {
  title: "Demonstração gratuita do Veanio, sem inscrição",
  description: "Jogue um dia completo conforme a sua atividade: a chamada perdida, o SMS, a marcação e o balanço do dia. Dados fictícios, nenhum envio, sem inscrição.",
  alternates: { canonical: "/pt/demonstracao" },
};

export default function DemoPage() {
  return (
    <>
      <JsonLd data={graph(breadcrumbs(["Demonstração", "/pt/demonstracao"]))} />
      <PageHero eyebrow="Demonstração" title="Jogue um dia com o Veanio."
        intro="Escolha a sua atividade e toque no ecrã a cada momento, da abertura ao balanço do dia. Três minutos, sem inscrição." />
      <div className="mx-auto max-w-6xl px-5 pb-24"><DayPlay /></div>
    </>
  );
}
