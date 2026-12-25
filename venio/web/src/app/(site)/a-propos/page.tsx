import { Check, Minus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/JsonLd";
import { Cta, LineButton } from "@/components/site/Cta";
import { PageHero, Section } from "@/components/site/SiteChrome";
import { DEFINITION, DIFFERENT, DOES, DOES_NOT, FACTS, NAME_NOTE, SOCIALS } from "@/content/veanio";
import { breadcrumbs, graph, organization, software, webPage, website } from "@/lib/schema";

const DESCRIPTION = "Ce qu'est Veanio, à qui il s'adresse, ce qu'il fait et ne fait pas, son prix et ses comptes officiels : la présentation complète et factuelle.";
export const metadata: Metadata = { title: "Qu'est-ce que Veanio ? Présentation officielle", description: DESCRIPTION };

const OFFICIAL = [
  { label: "Site officiel", text: "veanio.fr", href: "/" },
  { label: "Se connecter", text: "veanio.fr/connexion", href: "/connexion" },
  { label: "Application", text: "veanio.fr/application", href: "/application" },
  { label: "Prendre contact", text: "veanio.fr/contact", href: "/contact" },
];
const link = "font-medium text-ink underline underline-offset-2";

export default function AboutPage() {
  return (
    <>
      <JsonLd data={graph(organization, website, software, webPage("/a-propos", "Qu'est-ce que Veanio ?", DESCRIPTION, "AboutPage"), breadcrumbs(["À propos", "/a-propos"]))} />
      <PageHero eyebrow="À propos" title="Veanio, c'est quoi ?" intro={DEFINITION} />

      <div className="mx-auto max-w-6xl px-5 pb-20 md:pb-28">
        <h2 className="sr-only">L&apos;essentiel sur Veanio</h2>
        <dl className="divide-y divide-line border-y border-line">
          {FACTS.map(([k, v]) => (
            <div key={k} className="grid gap-1 py-5 md:grid-cols-[233px_1fr] md:gap-8"><dt className="font-semibold text-ink">{k}</dt><dd className="max-w-2xl text-ink-muted">{v}</dd></div>
          ))}
        </dl>
        <p className="mt-6 text-sm text-ink-muted">Le détail est sur la page <Link className={link} href="/tarifs">Tarifs</Link>, et l&apos;éditeur du service dans les <Link className={link} href="/legal/mentions-legales">mentions légales</Link>.</p>
      </div>

      <Section tone="night" title={<>Le problème&nbsp;: <span className="block text-signal">le client n&apos;attend pas.</span></>}
        intro="Quand on a les mains prises, on ne décroche pas. L'appelant tombe sur une messagerie, raccroche et essaie le numéro suivant. Veanio lui répond à votre place, tout de suite, avec de quoi réserver.">
        <div className="flex flex-wrap gap-3"><LineButton href="/demo" night>Voir la démo</LineButton></div>
      </Section>

      <Section eyebrow="Le service" title="Ce que Veanio fait, et ce qu'il ne fait pas.">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,21fr)_minmax(0,13fr)] lg:gap-16">
          <div>
            <h3 className="text-xl font-semibold text-ink">Il s&apos;occupe de</h3>
            <ul className="mt-4 space-y-3">{DOES.map((t) => <li key={t} className="flex gap-3 text-ink-muted"><Check aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-signal-strong" />{t}</li>)}</ul>
          </div>
          <div>
            <h3 className="text-xl font-semibold text-ink">Il ne s&apos;occupe pas de</h3>
            <ul className="mt-4 space-y-3">{DOES_NOT.map((t) => <li key={t} className="flex gap-3 text-ink-muted"><Minus aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-ink-subtle" />{t}</li>)}</ul>
          </div>
        </div>
        <p className="mt-10 text-ink-muted">Voir toutes les <Link className={link} href="/fonctionnalites">fonctionnalités</Link> et les <Link className={link} href="/secteurs">métiers concernés</Link>.</p>
      </Section>

      <Section tone="surface" eyebrow="Pourquoi Veanio" title="En quoi c'est différent.">
        <dl className="grid gap-x-12 gap-y-8 md:grid-cols-2">
          {DIFFERENT.map(([t, d]) => <div key={t}><dt className="text-lg font-semibold text-ink">{t}</dt><dd className="mt-2 text-ink-muted">{d}</dd></div>)}
        </dl>
        <p className="mt-10 text-ink-muted">Le point par point : <Link className={link} href="/alternative-planity">Veanio et Planity</Link>, <Link className={link} href="/veanio-vs-calendly">Veanio et Calendly</Link>.</p>
      </Section>

      <Section id="avis" eyebrow="Avis sur Veanio" title="Des avis réels, ou aucun.">
        <div className="max-w-2xl space-y-4 text-lg text-ink-muted">
          <p>Veanio a ouvert fin 2026. Le service est jeune, et nous n&apos;affichons pas encore d&apos;avis de professionnels à son sujet. Quand il y en aura, ils viendront d&apos;utilisateurs réels et vous pourrez vérifier leur origine.</p>
          <p>D&apos;ici là, le plus sûr est de juger vous-même : la <Link className={link} href="/demo">démonstration</Link> s&apos;ouvre sans inscription, et l&apos;essai de 14 jours ne demande pas de carte bancaire.</p>
          <p>Les avis visibles sur les pages de réservation concernent les professionnels qui utilisent Veanio. Ils sont laissés par leurs clients, après un rendez-vous honoré.</p>
        </div>
      </Section>

      <Section tone="surface" eyebrow="Où nous trouver" title="Les adresses officielles.">
        <ul className="grid gap-4 sm:grid-cols-2">
          {OFFICIAL.map((o) => <li key={o.href}><Link href={o.href} className="flex h-full flex-col rounded-card border border-line bg-paper p-5 transition-colors hover:border-ink/40"><span className="font-semibold text-ink">{o.label}</span><span className="mt-1 text-ink-muted">{o.text}</span></Link></li>)}
          {SOCIALS.map((s) => <li key={s.href}><a href={s.href} target="_blank" rel="noreferrer me" className="flex h-full flex-col rounded-card border border-line bg-paper p-5 transition-colors hover:border-ink/40"><span className="font-semibold text-ink">{s.label}</span><span className="mt-1 text-ink-muted">{s.handle}</span></a></li>)}
        </ul>
        <p className="mt-6 max-w-2xl text-ink-muted">{NAME_NOTE}</p>
      </Section>

      <div className="mx-auto max-w-6xl px-5 py-20 text-center">
        <h2 className="font-display text-4xl font-semibold text-ink">Faites-vous votre avis en trois minutes.</h2>
        <div className="mt-8 flex flex-wrap justify-center gap-3"><Cta href="/demo" tone="ink">Lancer la démonstration</Cta><LineButton href="/inscription">Essai gratuit</LineButton></div>
      </div>
    </>
  );
}
