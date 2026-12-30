import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck, Smartphone } from "lucide-react";
import { AppDownload } from "@/components/site/AppDownload";
import { PageHero } from "@/components/site/SiteChrome";

export const metadata: Metadata = {
  title: "Aplicação Veanio para Android",
  description: "Instale a aplicação Veanio: agenda, pedidos, fichas de clientes e resposta por SMS às chamadas perdidas, a partir do seu número. Gratuita, para Android.",
  alternates: { canonical: "/pt/aplicacao" },
};

const APK_URL = "https://github.com/Marcoooo131/SA-IA/releases/download/veanio-android/veanio.apk";

const FEATURES = [
  "Responder por SMS às chamadas perdidas, automaticamente e a partir do seu número",
  "Ver o dia e a agenda, dia a dia",
  "Abrir um pedido, ligar ou escrever ao cliente com um toque",
  "Receber uma notificação a cada nova marcação",
  "Encontrar a ficha de um cliente e o seu histórico",
];
const STEPS = [
  "Toque em «Descarregar a aplicação» no seu telemóvel Android.",
  "Abra o ficheiro veanio.apk depois de descarregado (notificação ou pasta Transferências).",
  "Se o Android pedir, autorize a instalação a partir do navegador (Definições › Instalar aplicações desconhecidas) e volte atrás.",
  "Toque em «Instalar», abra o Veanio e inicie sessão com a sua conta habitual.",
];

export default function ApplicationPage() {
  return (
    <>
      <PageHero eyebrow="Aplicação Veanio" title="O Veanio no seu bolso."
        intro="A sua agenda, os seus pedidos e os seus clientes abrem com um toque, e o telemóvel responde por SMS às chamadas que não pôde atender." />
      <div className="mx-auto max-w-3xl space-y-10 px-5 pb-24">
        <div className="flex flex-wrap items-center gap-4">
          <AppDownload href={APK_URL} />
          <span className="text-sm text-ink-muted">Android 7 ou mais recente, gratuita. Já a tem? Descarregue-a de novo para passar à última versão.</span>
        </div>
        <section>
          <h2 className="mb-4 flex items-center gap-2 text-xl font-semibold"><Smartphone aria-hidden className="h-5 w-5" />Instalação em 1 minuto</h2>
          <ol className="list-decimal space-y-2 pl-5 text-ink-muted">{STEPS.map((s) => <li key={s}>{s}</li>)}</ol>
        </section>
        <section>
          <h2 className="mb-4 text-xl font-semibold">O que faz a partir do telemóvel</h2>
          <ul className="list-disc space-y-2 pl-5 text-ink-muted marker:text-signal-strong">{FEATURES.map((f) => <li key={f}>{f}</li>)}</ul>
          <p className="mt-4 text-ink-muted">Os seus clientes não têm nada para instalar: marcam a partir de um simples link. A aplicação está incluída na <Link href="/pt/precos" className="font-medium text-ink underline underline-offset-2">subscrição Veanio</Link> e funciona durante o teste gratuito.</p>
        </section>
        <section>
          <h2 className="mb-4 text-xl font-semibold">Tem um iPhone?</h2>
          <p className="text-ink-muted">Ainda não há aplicação na App Store, e a resposta automática por SMS só funciona com Android. Abra <Link href="/m" className="font-medium text-ink underline underline-offset-2" prefetch={false}>veanio.fr/m</Link> no Safari, toque em Partilhar e depois em «Adicionar ao ecrã principal»: o Veanio abre como uma aplicação, em ecrã inteiro.</p>
        </section>
        <section className="rounded-frame border border-line bg-surface p-5 text-sm text-ink-muted">
          <p className="mb-2 flex items-center gap-2 font-semibold text-ink"><ShieldCheck aria-hidden className="h-4 w-4" />Segurança</p>
          <p>A aplicação é publicada pelo Veanio e assinada digitalmente. As trocas com o Veanio são cifradas, tal como no site.</p>
        </section>
      </div>
    </>
  );
}
