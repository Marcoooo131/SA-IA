import { Check } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/JsonLd";
import { Brain } from "@/components/site/assistant/Brain";
import { Cta, LineButton } from "@/components/site/Cta";
import { Reveal } from "@/components/site/Motion";
import { Capture, Section } from "@/components/site/SiteChrome";
import { LEVELS, NOTICES, QUESTIONS, SAYS } from "@/content/assistant";
import { breadcrumbs, graph, webPage } from "@/lib/schema";
import { SITE } from "@/lib/site";

const TITLE = "Assistant vocal pour gérer vos rendez-vous", DESCRIPTION = "Parlez à Veanio : il prépare vos rendez-vous, vos messages et votre journée, et remarque ce qui vous échappe. Compris dans l'abonnement.";
export const metadata: Metadata = { title: { absolute: `${TITLE} · Veanio` }, description: DESCRIPTION, alternates: { canonical: "/assistant" }, openGraph: { title: TITLE, description: DESCRIPTION, url: `${SITE}/assistant`, type: "website" } };

const nb = (t: string) => t.replace(/ ([?!:€»])/g, "\u00a0$1").replace(/(\d) (?=h\b|\d)/g, "$1\u00a0");

export default function AssistantPage() {
  return (
    <>
      <JsonLd data={graph(webPage("/assistant", TITLE, DESCRIPTION), breadcrumbs(["Fonctionnalités", "/fonctionnalites"], ["Assistant", "/assistant"]))} />
      <div className="night sous-tete overflow-hidden text-white">
        <div className="mx-auto max-w-7xl px-5 pb-16 pt-12 md:pt-16">
          <div className="stagger mx-auto max-w-5xl text-center">
            <h1 className="caps text-[2.6rem] md:text-7xl">Vous parlez. <span className="block text-signal">Veanio s&apos;en occupe.</span></h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg text-white/80 md:text-xl">Votre secrétaire digitale connaît votre agenda, vos clients et vos messages. Demandez, elle prépare. Vous dites oui, c&apos;est fait.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3"><Cta href="/inscription" className="max-sm:w-full">Essai gratuit</Cta><LineButton href="/demo" night className="max-sm:w-full">Voir la démo</LineButton></div>
            <p className="mt-5 text-sm text-white/70">Compris dans l&apos;abonnement à 39&nbsp;€ par mois. 14&nbsp;jours d&apos;essai, sans carte bancaire.</p>
          </div>
          <div className="mt-10 md:mt-14"><Brain /></div>
        </div>
      </div>

      <Section title="Parlez-lui comme à quelqu'un." intro="Pas de menu à chercher, pas de formulaire. Ces phrases marchent telles quelles, à la voix ou au clavier.">
        <div className="grid gap-x-10 gap-y-9 sm:grid-cols-2">{SAYS.map(([title, list]) => (
          <Reveal key={title}><h3 className="border-b border-line pb-3 text-xl font-semibold text-ink">{title}</h3>
            <ul className="mt-4 space-y-3">{list.map((q) => <li key={q} className="font-display text-xl leading-snug text-ink md:text-2xl">«&nbsp;{nb(q)}&nbsp;»</li>)}</ul></Reveal>))}</div>
      </Section>

      <Section tone="night" title={<>Il voit <span className="text-signal">ce qui vous échappe.</span></>} intro="Pendant que vous travaillez, il surveille votre activité. Il ne vous dérange que s'il y a quelque chose à faire.">
        <ul className="grid gap-px overflow-hidden rounded-frame bg-white/12 sm:grid-cols-2 lg:grid-cols-3">{NOTICES.map(([t, d]) => <li key={t} className="bg-surface p-5"><p className="text-lg font-semibold leading-snug">{t}</p><p className="mt-2 text-white/75">{d}</p></li>)}</ul>
      </Section>

      <Section title="Tout votre espace, sur un seul écran." intro="L'heure, votre journée, ce qu'il a remarqué, vos tâches et la conversation. En plein écran sur l'ordinateur comme sur le téléphone.">
        <div className="overflow-hidden rounded-frame bg-paper shadow-float"><Capture src="app-assistant.jpg" sizes="(min-width: 1300px) 1240px, 94vw" width={2560} height={1600} alt="L'assistant de Veanio en plein écran : la journée à gauche, le cerveau et ses modules au centre, ce qu'il propose à droite (données fictives)" /></div>
      </Section>

      <Section tone="surface" title="Vous gardez la main." intro="Pour chaque sujet, vous choisissez jusqu'où il va. Une offre à un client, une réponse à un avis ou un congé attendent toujours votre accord.">
        <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">{LEVELS.map(([t, d], i) => <li key={t}><span aria-hidden className="mb-4 flex gap-1.5">{LEVELS.map((_, k) => <span key={k} className={k <= i ? "h-2 flex-1 rounded-full bg-signal" : "h-2 flex-1 rounded-full bg-sunken"} />)}</span><p className="text-xl font-semibold text-ink">{t}</p><p className="mt-1.5 text-ink-muted">{d}</p></li>)}</ol>
        <ul className="mt-10 grid gap-3 text-ink sm:grid-cols-3">{["Un journal de tout ce qu'il a fait", "Une pause, d'un seul geste", "Une mémoire que vous pouvez effacer"].map((t) => <li key={t} className="flex items-center gap-2.5"><Check aria-hidden className="h-5 w-5 shrink-0 text-signal-strong" />{t}</li>)}</ul>
      </Section>

      <Section title="Vos questions sur l'assistant">
        <div className="max-w-3xl divide-y divide-line border-y border-line">{QUESTIONS.map(([q, a]) => (
          <details key={q} className="group"><summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-lg font-semibold text-ink">{nb(q)}<span aria-hidden className="text-2xl font-normal text-signal-strong transition-transform group-open:rotate-45">+</span></summary><p className="faq-answer pb-5 text-ink-muted">{nb(a)}</p></details>))}</div>
        <p className="mt-6 text-ink-muted">Une autre question ? <Link href="/contact" className="font-medium text-ink underline underline-offset-2">Écrivez-nous</Link>.</p>
      </Section>

      <Section tone="night" title={<>Occupez-vous de votre métier. <span className="text-signal">Veanio s&apos;occupe du reste.</span></>} intro="Créez votre espace en dix minutes, puis dites-lui « Fais-moi mon brief ».">
        <Cta href="/inscription" className="max-sm:w-full">Essayer 14 jours gratuitement</Cta>
      </Section>
    </>
  );
}
