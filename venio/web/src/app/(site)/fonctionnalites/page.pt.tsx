import { Cta } from "@/components/site/Cta";
import type { Metadata } from "next";
import { CalendarCheck } from "lucide-react";
import Link from "next/link";
import { Capture, PageHero, Section } from "@/components/site/SiteChrome";
import { Scenes } from "@/components/site/home/Scenes";
import { PhoneFrame, buttonClass, cx } from "@/components/ui";

export const metadata: Metadata = {
  title: "Funcionalidades: marcações, SMS, agenda, clientes",
  description: "Tudo o que o Veanio faz: resposta às chamadas perdidas, marcação online, lembretes, fichas de clientes, opiniões verificadas e aplicação Android.",
  alternates: { canonical: "/pt/funcionalidades" },
};

type Feature = { id: string; title: string; what: string; benefit: string; example: string; capture?: { src: string; alt: string } };
const FEATURES: Feature[] = [
  { id: "appels-manques", title: "Chamadas perdidas recuperadas",
    what: "A aplicação Veanio, no seu telemóvel Android, deteta a chamada não atendida e envia o SMS a partir do seu número, mesmo fechada. O SMS convida quem ligou a dizer do que precisa e a marcar. As regras evitam os envios inúteis: número oculto, fixo ou estrangeiro, chamadas seguidas, horas da noite, cliente a quem já ligou.",
    benefit: "Uma chamada perdida deixa de ser um cliente perdido: passa a ser um pedido, que encontra ligado à chamada.",
    example: "Um canalizador numa obra não atende às 10:42. Às 10:44, quem ligou recebe o SMS; às 10:50, já marcou uma visita técnica para quinta-feira.",
    capture: { src: "pt-lien-sms.jpg", alt: "Página aberta a partir do SMS, no telemóvel (dados de demonstração)" } },
  { id: "parcours", title: "Perguntas adaptadas à sua atividade",
    what: "Uma pergunta de cada vez, escolhas visuais, fotografias, condições: o que se segue e o serviço proposto dependem das respostas. O cliente pode voltar atrás, parar e retomar mais tarde.",
    benefit: "Recebe pedidos completos, e as marcações desnecessárias são encaminhadas para uma simples chamada.",
    example: "Numa oficina, «o veículo não circula» leva a uma chamada de aconselhamento em vez de uma marcação.",
    capture: { src: "pt-parcours.jpg", alt: "Perguntas ao cliente, no telemóvel (dados de demonstração)" } },
  { id: "creneaux", title: "Horários realmente livres",
    what: "Os horários têm em conta o horário de cada pessoa da equipa, as aberturas excecionais, as pausas, os feriados nacionais, as ausências, o prazo mínimo e o tempo de deslocação entre duas marcações. Dois clientes nunca conseguem reservar o mesmo horário.",
    benefit: "Acabam as trocas de mensagens para encontrar uma data, acabam as marcações duplicadas.",
    example: "Uma visita de 1 h seguida de 30 min de caminho ocupa 1 h 30 na agenda do técnico.",
    capture: { src: "pt-creneaux.jpg", alt: "Escolha de um horário no telemóvel (dados de demonstração)" } },
  { id: "rappels", title: "Confirmações e lembretes automáticos",
    what: "E-mail de confirmação com ficheiro de agenda, lembrete na véspera e link pessoal para reagendar ou cancelar, dentro do prazo que definir.",
    benefit: "Menos esquecimentos e menos faltas, sem ter de andar atrás de ninguém.",
    example: "O cliente passa sozinho a sua marcação de terça para quinta: a agenda e as notificações ficam atualizadas." },
  { id: "clients", title: "Fichas de clientes e lista de espera",
    what: "Uma ficha por cliente, com tudo o que aconteceu: marcações, chamadas perdidas, mensagens, opiniões e as suas notas privadas. Quando nenhum horário serve, o cliente inscreve-se na lista de espera e é avisado por e-mail assim que abre uma vaga.",
    benefit: "Recebe cada pessoa como deve ser e preenche os horários cancelados sem fazer um único telefonema.",
    example: "Uma marcação de sábado é cancelada: a Inês, que queria «sábado de manhã», recebe o aviso e fica com a vaga em cinco minutos." },
  { id: "messages", title: "Uma só caixa para tudo o que espera por si",
    what: "Chamadas perdidas e mensagens enviadas a partir da sua página chegam ao mesmo sítio. Responde ali mesmo, liga com um toque, deixa uma nota à equipa ou passa a conversa a um colega.",
    benefit: "Ninguém fica esquecido por a mensagem estar noutro lado.",
    example: "A Marta deixa uma pergunta na sua página e o Rui liga durante uma marcação: os dois esperam por si na mesma lista." },
  { id: "avis", title: "Opiniões verificadas",
    what: "Depois de cada marcação, o cliente recebe um e-mail para dar a sua opinião. Só quem fez mesmo uma marcação a pode dar. A nota média aparece na sua página e pode responder publicamente.",
    benefit: "Uma reputação que se constrói sozinha e tranquiliza os novos clientes na hora de marcar.",
    example: "Na segunda-feira, a Leonor sai do salão; nessa noite deixa 5 estrelas." },
  { id: "equipe", title: "A agenda de toda a equipa",
    what: "Cada pessoa tem o seu acesso, o seu horário, os seus serviços, as suas férias e as suas ausências. Os pedidos de férias são validados por si e a agenda bloqueia-se sozinha.",
    benefit: "Toda a gente vê a mesma agenda, sem mensagens cruzadas.",
    example: "O Tiago pede a sexta-feira: aprova com um toque e os clientes deixam de ver horários com ele nesse dia." },
  { id: "etablissements", title: "Vários espaços, uma só conta",
    what: "Acrescente um segundo salão ou outra oficina: cada um fica com a sua página, a sua equipa, o seu horário e os seus clientes. Passa de um para o outro sem voltar a iniciar sessão.",
    benefit: "Acompanha cada espaço sem misturar agendas nem clientes.",
    example: "A Camila abre em Braga: os serviços da atividade já estão prontos. Cada espaço tem a sua própria subscrição." },
];

export default function FeaturesPage() {
  return (
    <>
      <PageHero eyebrow="Funcionalidades do Veanio" title="Do primeiro contacto à marcação confirmada."
        intro="Cada funcionalidade responde a uma perda concreta: uma chamada sem resposta, um formulário incompleto, uma data que não se encontra, uma marcação esquecida.">
        <nav aria-label="Nesta página" className="flex flex-wrap gap-2 text-sm">
          {FEATURES.map((f) => <a key={f.id} href={`#${f.id}`} className="rounded-full border border-line bg-surface px-3 py-1.5 text-ink-muted hover:text-ink">{f.title}</a>)}
        </nav>
      </PageHero>
      <Section eyebrow="Um dia com o Veanio" title="O que acontece enquanto trabalha."><Scenes /></Section>

      {FEATURES.map((f, i) => (
        <section key={f.id} id={f.id} className={cx("scroll-mt-20", i % 2 === 0 && "border-y border-line bg-surface")}>
          <div className={cx("mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-12 px-5 py-20", f.capture && "lg:grid-cols-2", f.capture && i % 2 === 1 && "lg:[&>*:first-child]:order-2")}>
            <div className={cx(!f.capture && "max-w-3xl")}>
              <h2 className="font-display text-4xl font-semibold text-ink">{f.title}</h2>
              <p className="mt-5 text-ink-muted">{f.what}</p>
              <p className="mt-5 border-l-2 border-signal pl-4 font-medium text-ink">{f.benefit}</p>
              <p className="mt-5 text-sm text-ink-muted"><span className="font-semibold text-ink">Exemplo: </span>{f.example}</p>
            </div>
            {f.capture && <PhoneFrame label={f.capture.alt} className="w-[280px]"><Capture src={f.capture.src} alt={f.capture.alt} width={390} height={844} /></PhoneFrame>}
          </div>
        </section>
      ))}
      <Section tone="surface" eyebrow="Para que fique claro" title="O que o Veanio faz pelas suas marcações, e o que não faz.">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-card border border-line bg-paper p-6">
            <p className="font-semibold text-ink">O que faz por si</p>
            <ul className="mt-4 space-y-3 text-ink-muted">
              {["Contactar por SMS quem ligou e não conseguiu falar consigo", "Fazer as perguntas da sua atividade e recolher fotografias e morada", "Propor apenas horários livres na sua agenda",
                "Confirmar a marcação e lembrá-la na véspera", "Tratar das alterações e dos cancelamentos sem o incomodar"].map((t) => <li key={t} className="flex gap-3"><CalendarCheck aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-signal-strong" strokeWidth={1.75} />{t}</li>)}
            </ul>
          </div>
          <div className="rounded-card border border-line p-6">
            <p className="font-semibold text-ink">O que não faz</p>
            <ul className="mt-4 space-y-3 text-ink-muted">
              {["Não atende o telefone de viva voz: responde por SMS", "Não faz os seus orçamentos nem as suas faturas", "Não substitui a sua relação com o cliente: é você que decide tudo"].map((t) => <li key={t} className="flex gap-3"><span aria-hidden className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-subtle" />{t}</li>)}
            </ul>
          </div>
        </div>
      </Section>

      <div className="mx-auto max-w-6xl px-5 py-20 text-center">
        <h2 className="font-display text-4xl font-semibold text-ink">O mais simples é experimentar.</h2>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Cta href="/pt/criar-conta" tone="ink">Experimentar grátis</Cta>
          <Link href="/pt/demonstracao" className={buttonClass("secondary", "lg")}>Ver a demonstração</Link>
        </div>
      </div>
    </>
  );
}
