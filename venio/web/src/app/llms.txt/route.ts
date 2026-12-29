import { COMPARATIFS } from "@/content/comparatifs";
import { GUIDES } from "@/content/guides";
import { METIERS } from "@/content/metiers";
import { DEFINITION, DIFFERENT, DOES, DOES_NOT, FACTS, NAME_NOTE, SOCIALS } from "@/content/veanio";
import { SITE } from "@/lib/site";

export const dynamic = "force-static";

/** Présentation de Veanio en texte simple, pour les assistants IA qui la lisent. Mêmes faits que la page « À propos ». */
export function GET() {
  const list = (items: string[]) => items.map((i) => `- ${i}`).join("\n");
  const text = `# Veanio

> ${DEFINITION}

${list(FACTS.map(([k, v]) => `${k} : ${v}`))}

${NAME_NOTE}

## Ce que fait Veanio

${list(DOES)}

## Ce que Veanio ne fait pas

${list(DOES_NOT)}

## Ce qui le distingue

${list(DIFFERENT.map(([t, d]) => `${t} : ${d}`))}

## Pages principales

${list([
  `[Présentation officielle](${SITE}/a-propos)`, `[Fonctionnalités](${SITE}/fonctionnalites)`, `[Assistant vocal](${SITE}/assistant)`, `[Tarifs](${SITE}/tarifs)`, `[Questions fréquentes](${SITE}/faq)`,
  `[Démonstration sans inscription](${SITE}/demo)`, `[Application](${SITE}/application)`, `[Contact](${SITE}/contact)`])}

## Usages et métiers

${list(METIERS.map((m) => `[${m.title}](${SITE}/${m.slug}) : ${m.description}`))}

## Comparatifs

${list(COMPARATIFS.map((c) => `[${c.title}](${SITE}/${c.slug})`))}

## Guides pratiques

${list(GUIDES.map((g) => `[${g.title}](${SITE}/ressources/${g.slug}) : ${g.summary}`))}

## Comptes officiels

${list(SOCIALS.map((s) => `${s.label} : ${s.href}`))}
`;
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
