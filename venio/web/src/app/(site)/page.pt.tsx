import { ArrowRight, Baby, Car, Compass, Dog, Dumbbell, Gem, Hammer, KeyRound, Leaf, School, Scissors, Sparkles, SprayCan, Truck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { JsonLd } from "@/components/seo/JsonLd";
import { graph, organization, software, website } from "@/lib/schema";
import { Cta, LineButton } from "@/components/site/Cta";
import { DayArc } from "@/components/site/home/DayArc";
import { FaqTabs, Marquee } from "@/components/site/home/Extras";
import { HeroThread } from "@/components/site/home/HeroThread";
import { MissedCallsSimulator } from "@/components/site/home/MissedCallsSimulator";
import { Plates } from "@/components/site/home/Plates";
import { TryPhone } from "@/components/site/home/TryPhone";
import { RotatingWord } from "@/components/site/Motion";
import { FAQ } from "@/content/faq";
import { DEFINITION, FACTS } from "@/content/veanio";
import { Capture, Section } from "@/components/site/SiteChrome";

export const metadata: Metadata = {
  title: { absolute: "Veanio Portugal | Marcações online para a sua atividade" },
  description: "O Veanio trata das suas marcações: SMS depois de uma chamada perdida, marcação online, agenda e lembretes. 39 € por mês, teste gratuito de 14 dias.",
};

const STEPS = [
  ["Crie a sua página", "Os seus serviços, o seu horário, as suas fotografias. Conte com dez minutos, com pré-visualização em direto."],
  ["Instale a aplicação", "Não atendeu? No Android, a aplicação envia o SMS por si, a partir do seu número."],
  ["Receba as suas marcações", "Na sua agenda e por notificação, com a confirmação e o lembrete enviados por si."],
] as const;

const SECTORS = [
  { Icon: Scissors, label: "Cabeleireiros", id: "coiffure" }, { Icon: Gem, label: "Manicures e nail designers", id: "ongles" }, { Icon: Leaf, label: "Bem-estar", id: "bien-etre" },
  { Icon: Hammer, label: "Construção e remodelação", id: "artisans" }, { Icon: Car, label: "Oficinas", id: "garages" }, { Icon: SprayCan, label: "Limpezas ao domicílio", id: "menage" },
  { Icon: Baby, label: "Babysitters", id: "garde-enfants" }, { Icon: School, label: "Creches", id: "creche" }, { Icon: Dog, label: "Pet sitters", id: "pet-sitting" },
  { Icon: Dumbbell, label: "Personal trainers", id: "sport" }, { Icon: Compass, label: "Coaches", id: "coaching" }, { Icon: KeyRound, label: "Imobiliárias", id: "immobilier" },
  { Icon: Truck, label: "Mudanças", id: "demenagement" }, { Icon: Sparkles, label: "Independentes e serviços", id: "independants" },
];

const EXPLORE = [
  ["O SMS depois de uma chamada perdida", "/pt/sms-chamada-perdida"],
  ["Tudo o que o Veanio faz", "/pt/funcionalidades"],
  ["O Veanio para a sua atividade", "/pt/setores"],
  ["Preços", "/pt/precos"],
] as const;

export default function Home() {
  return (
    <>
      <JsonLd data={graph(organization, website, software)} />
      <div data-tilt-zone className="night overflow-hidden text-white">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-x-12 gap-y-10 px-5 pb-14 pt-12 md:pb-16 md:pt-16 lg:grid-cols-[minmax(0,21fr)_minmax(0,13fr)]">
          <div className="stagger">
            <p className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-sm text-white/80">
              <span aria-hidden className="pulse-ring h-1.5 w-1.5 rounded-full bg-signal" />Para{" "}
              <RotatingWord words={["cabeleireiros", "manicures", "oficinas", "canalizadores", "personal trainers", "independentes"]} className="font-semibold text-white" />
            </p>
            <h1 className="caps text-[2.375rem] md:text-6xl">
              Veanio, o secretariado das suas <span className="whitespace-nowrap">marcações,</span> <span className="text-signal">sem contratar ninguém.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-white/80 md:text-xl">
              Não pôde atender uma chamada? O seu cliente recebe um SMS com o seu link e escolhe sozinho o horário.
              A marcação aparece na sua agenda, confirmada, e o cliente recebe um lembrete na véspera.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Cta href="/pt/criar-conta" className="max-sm:w-full">Experimentar grátis</Cta>
              <LineButton href="/pt/demonstracao" night className="max-sm:w-full">Ver a demonstração</LineButton>
            </div>
            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-white/70">
              {["14 dias sem cartão bancário", "Sem fidelização", "39 € por mês, tudo incluído"].map((t) => (
                <li key={t} className="flex items-center gap-1.5"><span aria-hidden className="h-1 w-1 rounded-full bg-signal" />{t}</li>
              ))}
            </ul>
          </div>
          <div className="mx-auto w-full max-w-[276px] overflow-hidden rounded-[2.2rem] border-[10px] border-black shadow-float max-lg:order-last">
            <Capture src="pt-pagina.jpg" alt="Página de marcações de um salão no telemóvel (dados de demonstração)" width={390} height={844} priority />
          </div>
          <div className="min-w-0 lg:col-span-2 lg:mt-2"><Suspense><HeroThread /></Suspense></div>
        </div>
      </div>

      <Marquee className="border-y border-line bg-surface py-4">
        {SECTORS.map(({ Icon, label, id }) => (
          <Link key={id} href={`/pt/setores#${id}`} className="flex shrink-0 items-center gap-2 rounded-full border border-line bg-paper px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-ink/40">
            <Icon aria-hidden className="h-4 w-4 text-signal-strong" strokeWidth={1.75} />{label}
          </Link>
        ))}
      </Marquee>

      <Suspense><TryPhone /></Suspense>
      <Suspense><DayArc /></Suspense>

      <Section tone="night" title={<>Quantos clientes <span className="text-signal">lhe escapam?</span></>} intro="Mova os cursores com os seus próprios números.">
        <Suspense><MissedCallsSimulator /></Suspense>
      </Section>

      <Section eyebrow="Para começar" title="Pronto em dez minutos.">
        <div className="grid items-center gap-10 lg:grid-cols-[1fr_1fr] lg:gap-16">
          <ol>
            {STEPS.map(([t, d], i) => (
              <li key={t} className="relative grid grid-cols-[2.75rem_1fr] gap-4 pb-9 last:pb-0">
                {i < STEPS.length - 1 && <span aria-hidden className="absolute bottom-0 left-[21px] top-11 w-0.5 bg-signal" />}
                <span className="tabular grid h-11 w-11 place-items-center rounded-full bg-signal font-bold text-ink">{i + 1}</span>
                <div className="pt-1.5"><p className="text-xl font-semibold text-ink">{t}</p><p className="mt-1.5 text-ink-muted">{d}</p></div>
              </li>
            ))}
          </ol>
          <div className="mx-auto w-full max-w-[300px] overflow-hidden rounded-[2.2rem] border-[10px] border-[#1c1c1f] shadow-float ring-1 ring-white/15">
            <Capture src="pt-creneaux.jpg" alt="Escolha de um horário no telemóvel (dados de demonstração)" width={390} height={844} />
          </div>
        </div>
      </Section>

      <Section tone="night" title={<>Menos oportunidades perdidas. <span className="text-signal">Mais acompanhamento.</span></>}
        intro="As chamadas, os pedidos, a agenda, os clientes e o seu acompanhamento: está tudo na mesma ferramenta.">
        <Suspense><Plates /></Suspense>
      </Section>

      <Section eyebrow="Em resumo" title="O que é o Veanio?" intro={DEFINITION}>
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,21fr)_minmax(0,13fr)] lg:gap-16">
          <dl className="divide-y divide-line border-y border-line">
            {FACTS.filter(([k]) => ["Para quem", "Preço", "Teste gratuito", "Comissão", "Dados"].includes(k)).map(([k, v]) => (
              <div key={k} className="grid gap-1 py-4 sm:grid-cols-[144px_1fr] sm:gap-6"><dt className="font-semibold text-ink">{k}</dt><dd className="text-ink-muted">{v}</dd></div>
            ))}
          </dl>
          <nav aria-label="Conhecer o Veanio">
            <p className="font-semibold text-ink">Para saber mais</p>
            <ul className="mt-3">
              {EXPLORE.map(([label, href]) => (
                <li key={href} className="border-b border-line">
                  <Link href={href} className="group flex min-h-12 items-center justify-between gap-4 py-2 text-ink">{label}<ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-signal-strong transition-transform group-hover:translate-x-1" /></Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </Section>

      <Section tone="surface" eyebrow="Perguntas frequentes" title="Deve estar a perguntar-se…">
        <Suspense><FaqTabs groups={FAQ} /></Suspense>
        <Link href="/pt/perguntas-frequentes" className="link-grow mt-6 inline-block font-medium text-ink">Todas as perguntas</Link>
      </Section>

      <section className="night overflow-hidden text-white">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-24">
          <h2 className="caps max-w-4xl text-[2.25rem] md:text-6xl">Uma chamada perdida não tem de ser um cliente perdido.</h2>
          <p className="mt-5 max-w-xl text-lg text-white/80">Experimente sem cartão bancário. A demonstração mostra um dia completo, com dados fictícios.</p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Cta href="/pt/criar-conta" className="max-sm:w-full">Experimentar grátis</Cta>
            <Link href="/pt/demonstracao" className="inline-flex min-h-11 items-center font-semibold underline decoration-white/40 underline-offset-4 hover:decoration-white">Ver a demonstração</Link>
            <Link href="/pt/contacto" className="inline-flex min-h-11 items-center font-semibold underline decoration-white/40 underline-offset-4 hover:decoration-white">Contactar-nos</Link>
          </div>
        </div>
      </section>
    </>
  );
}
