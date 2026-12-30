// Rubriques de la page publique. Leur contenu est commun, leur mise en forme dépend du modèle.
import { ChevronDown, Clock, Mail, MapPin, Phone } from "lucide-react";
import type { ReactNode } from "react";
import { MEETING_LABELS, byCategory, durationLabel, priceLabel } from "@/lib/format";
import { type PageDesign, type SectionKey, type ListLook, type Template, blockOf, labelOf } from "@/lib/page-design";
import type { PublicPageData } from "@/lib/public";
import { OldPrice, Price, PromoTag } from "@/components/Price";
import { Compare, Gallery, PickService } from "./Interactive";
import { Pic } from "./Pic";

export type SecProps = { page: PublicPageData; d: PageDesign };

/** Prestations : cinq présentations. Chaque ligne lance la réservation de cette prestation. */
const LIST: Record<Template, ListLook> = { nuit: "cartes", libre: "menu", classique: "cartes", mosaique: "cartes", cinema: "menu", magazine: "menu", duo: "menu", affiche: "grand", atelier: "fiche", devanture: "menu", galet: "pastilles", carte: "pastilles" };
export function Services({ page, d }: SecProps) {
  const groups = byCategory(page.services);
  if (groups.length < 2) return <ServiceList page={page} d={d} />;
  return <div className="space-y-10">{groups.map((g) => <section key={g.title} aria-label={g.title ?? undefined}><h3 className="pp-display mb-4 text-[calc(1.35rem*var(--pp-size))]">{g.title}</h3><ServiceList page={{ ...page, services: g.items }} d={d} /></section>)}</div>;
}

function ServiceList({ page, d }: SecProps) {
  const look = (d.template === "libre" && d.sections.find((s) => s.key === "prestations")?.list) || LIST[d.template], book = page.accepting_bookings, meet = new Set(page.services.map((s) => s.meeting_type)).size > 1;
  const wrap = (key: string, cls: string, inner: ReactNode) => book ? <PickService serviceKey={key} className={`${cls} w-full text-left`}>{inner}</PickService> : page.external_booking ? <a href={page.external_booking.url} target="_blank" rel="noopener" className={cls}>{inner}</a> : <div className={cls}>{inner}</div>;
  const info = (s: PublicPageData["services"][number]) => `${durationLabel(s.duration_min)}${meet ? `, ${MEETING_LABELS[s.meeting_type].toLowerCase()}` : ""}`;
  const desc = (s: PublicPageData["services"][number]) => s.description && <span className="mt-1 block text-sm text-ink-muted">{s.description}</span>;
  if (look === "grand") return (
    <ul className="border-t-2 border-ink">{page.services.map((s) => <li key={s.key} className="border-b-2 border-ink">{wrap(s.key, "group flex items-baseline justify-between gap-4 py-4 transition-colors hover:bg-[var(--brand)] hover:text-[var(--brand-fg)] md:px-4 md:py-5",
      <><span><span className="pp-display block text-[calc(1.5rem*var(--pp-size))] md:text-[calc(2.6rem*var(--pp-size))]">{s.name}<PromoTag promo={s.promo} /></span><span className="text-sm">{info(s)}</span></span><span className="tabular shrink-0 text-xl font-semibold md:text-3xl"><Price s={s} /></span></>)}</li>)}</ul>);
  if (look === "fiche") return (
    <div className="border-[1.5px] border-[var(--brand-text)] bg-surface">{page.services.map((s, i) => <div key={s.key} className={i ? "border-t border-[var(--brand-text)]/30" : ""}>{wrap(s.key, "grid grid-cols-[1fr_auto] items-center gap-x-4 px-4 py-3.5 hover:bg-sunken md:grid-cols-[1fr_7rem_8rem]",
      <><span className="font-medium">{s.name}<PromoTag promo={s.promo} />{desc(s)}</span><span className="tabular text-sm text-ink-muted max-md:row-start-2">{info(s)}</span><span className="tabular text-right font-semibold max-md:row-span-2 max-md:row-start-1 max-md:col-start-2"><Price s={s} empty="Sur devis" /></span></>)}</div>)}</div>);
  if (look === "menu") return (
    <ul className="grid gap-x-14 gap-y-1 md:grid-cols-[repeat(auto-fit,minmax(20rem,1fr))]">{page.services.map((s) => <li key={s.key}>{wrap(s.key, "group block py-3",
      <><span className="flex items-baseline gap-2"><span className="text-lg font-medium decoration-1 underline-offset-4 group-hover:underline">{s.name}</span><PromoTag promo={s.promo} /><span aria-hidden className="mb-1 min-w-4 flex-1 border-b-2 border-dotted border-line-strong" /><span className="tabular shrink-0 text-lg font-semibold"><Price s={s} /></span></span><span className="text-sm text-ink-muted">{info(s)}</span>{desc(s)}</>)}</li>)}</ul>);
  const pill = look === "pastilles";
  return (
    <ul className={pill ? "grid gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(17rem,1fr))]" : "grid gap-2 sm:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]"}>{page.services.map((s) => <li key={s.key}>{wrap(s.key, `flex h-full items-center justify-between gap-3 border border-line bg-surface transition-colors hover:border-[var(--brand-text)] ${pill ? "rounded-frame px-5 py-4" : "rounded-control p-3"}`,
      <><span><span className="block font-medium">{s.name}<PromoTag promo={s.promo} /></span><span className="text-sm text-ink-muted">{info(s)}</span>{desc(s)}</span>{priceLabel(s) && (pill ? <span className="flex shrink-0 flex-col items-center gap-0.5"><span className="tabular rounded-full bg-[var(--brand)] px-3 py-1 text-sm font-semibold text-[var(--brand-fg)]">{priceLabel(s)}</span><OldPrice s={s} /></span> : <span className="tabular shrink-0 text-right font-semibold"><Price s={s} /></span>)}</>)}</li>)}</ul>);
}

const CENTERED = new Set<Template>(["galet", "devanture", "carte"]);
export function Team({ page, d }: SecProps) {
  const team = page.team ?? [];
  return (
    <ul className={`grid grid-cols-2 gap-x-4 gap-y-8 ${d.template === "carte" || d.template === "classique" ? "" : "md:grid-cols-[repeat(auto-fit,minmax(11rem,14rem))] md:gap-x-8"} ${CENTERED.has(d.template) ? "justify-center text-center" : ""}`}>{team.map((m) => (
      <li key={m.id}>
        <div className={`pp-mask ${d.mask === "cercle" ? "" : "aspect-[4/5]"}`} data-mask={d.mask}>{m.photo ? <Pic slug={page.slug} photo={m.photo} small alt={m.name} /> : <span aria-hidden className="pp-display grid h-full w-full place-items-center bg-[var(--brand)] text-6xl text-[var(--brand-fg)]">{m.name.charAt(0)}</span>}</div>
        <p className="pp-display mt-3 text-[calc(1.3rem*var(--pp-size))]">{m.name}</p>
        {m.job_title && <p className="text-sm text-ink-muted">{m.job_title}</p>}
        {m.text && <p className="mt-1.5 text-sm">{m.text}</p>}
      </li>))}</ul>
  );
}

export function Infos({ page, d }: SecProps) {
  const p = page.profile, l = d.links, city = [page.directory?.postal_code, page.directory?.city].filter(Boolean).join(" ");
  const social = [["Instagram", l.instagram && `https://www.instagram.com/${l.instagram}`], ["TikTok", l.tiktok && `https://www.tiktok.com/@${l.tiktok}`], ["Facebook", l.facebook], ["Site internet", l.site]].filter(([, u]) => u) as [string, string][];
  const row = (Icon: typeof Phone, body: ReactNode) => <li className="flex gap-3"><Icon aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-[var(--brand-text)]" strokeWidth={1.75} /><span className="min-w-0">{body}</span></li>;
  return (
    <ul className="space-y-3">
      {p.address && row(MapPin, <>{p.address}{city && !p.address.includes(page.directory?.city ?? "\0") && `, ${city}`}<a className="mt-0.5 block font-medium underline underline-offset-4" target="_blank" rel="noopener" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.address} ${city}`)}`}>Itinéraire</a></>)}
      {p.service_area && row(MapPin, <>Zone d&apos;intervention : {p.service_area}</>)}
      {p.phone && row(Phone, <a className="underline underline-offset-4" href={`tel:${p.phone}`}>{p.phone}</a>)}
      {p.email && row(Mail, <a className="break-all underline underline-offset-4" href={`mailto:${p.email}`}>{p.email}</a>)}
      {p.opening_hours && row(Clock, <span className="whitespace-pre-line">{p.opening_hours}</span>)}
      {social.length > 0 && <li className="flex flex-wrap gap-x-5 gap-y-1 pt-1">{social.map(([t, u]) => <a key={t} href={u} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">{t}</a>)}</li>}
    </ul>
  );
}

export function Questions({ d }: SecProps) {
  return <div className="divide-y divide-line border-y border-line">{d.questions.map((x, i) => <details key={i} className="group"><summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 font-medium [&::-webkit-details-marker]:hidden">{x.q}<ChevronDown aria-hidden className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180" /></summary><p className="whitespace-pre-line pb-4 text-ink-muted">{x.a}</p></details>)}</div>;
}

/** Bloc écrit par le professionnel, ou proposé par Veanio puis relu. */
export function Free({ page, d, id }: SecProps & { id: SectionKey }) {
  const b = blockOf(d, id); if (!b) return null;
  const text = b.text && <p className="whitespace-pre-line text-lg leading-relaxed">{b.text}</p>;
  if (b.kind === "citation") return <p className="pp-display max-w-4xl whitespace-pre-line text-[calc(clamp(1.7rem,4.4vw,3.2rem)*var(--pp-size))] !normal-case !leading-[1.12]">{b.text}</p>;
  if (b.kind === "photo") return <div className="grid items-center gap-7 md:grid-cols-2 md:gap-12">{b.photo && <div className="pp-mask aspect-[4/3]" data-mask={d.mask}><Pic slug={page.slug} photo={b.photo} sizes="(min-width: 768px) 45vw, 92vw" /></div>}{text}</div>;
  if (b.kind === "etapes") return <div className="space-y-6">{text}<ol className="pp-etapes">{b.items.map((x, i) => <li key={i}><span aria-hidden className="pp-etape-n">{i + 1}</span><span><span className="block text-lg font-semibold">{x.t}</span>{x.d && <span className="mt-1 block text-ink-muted">{x.d}</span>}</span></li>)}</ol></div>;
  if (b.kind === "atouts") return <div className="space-y-6">{text}<ul className="grid gap-x-10 gap-y-6 sm:grid-cols-[repeat(auto-fit,minmax(14rem,1fr))]">{b.items.map((x, i) => <li key={i} className="border-t-2 border-[var(--brand)] pt-3"><span className="block text-lg font-semibold">{x.t}</span>{x.d && <span className="mt-1 block text-ink-muted">{x.d}</span>}</li>)}</ul></div>;
  return <div className="max-w-2xl">{text}</div>;
}

/** Une rubrique vide n'est jamais affichée au client. */
export function hasContent(key: SectionKey, { page, d }: SecProps): boolean {
  const p = page.profile, b = blockOf(d, key);
  if (key.startsWith("bloc_")) return !!b && !!(b.text || b.items.length || b.photo);
  switch (key) {
    case "prestations": return page.services.length > 0;
    case "avis": return !!page.rating?.count;
    case "galerie": return d.gallery.length > 0;
    case "avant_apres": return d.before_after.length > 0;
    case "equipe": return !!page.team?.length;
    case "presentation": return !!p.description;
    case "questions": return d.questions.length > 0;
    case "infos": return !!(p.phone || p.email || p.address || p.service_area || p.opening_hours || Object.values(d.links).some(Boolean));
    default: return true;
  }
}

export function body(key: SectionKey, { page, d }: SecProps): ReactNode {
  switch (key) {
    case "prestations": return <Services page={page} d={d} />;
    case "galerie": return <Gallery slug={page.slug} photos={d.gallery} look={d.gallery_style} />;
    case "avant_apres": return <div className={`grid gap-6 ${d.before_after.length > 1 ? (d.template === "carte" ? "" : "md:grid-cols-2") : `max-w-xl ${CENTERED.has(d.template) ? "mx-auto" : ""}`} ${d.before_after.length > 2 && d.template !== "duo" && d.template !== "carte" ? "lg:grid-cols-3" : ""}`}>{d.before_after.map((x, i) => <Compare key={i} slug={page.slug} pair={x} />)}</div>;
    case "equipe": return <Team page={page} d={d} />;
    case "presentation": return <p className="max-w-2xl whitespace-pre-line text-lg leading-relaxed">{page.profile.description}</p>;
    case "questions": return <Questions page={page} d={d} />;
    case "infos": return <Infos page={page} d={d} />;
    default: return <Free page={page} d={d} id={key} />;
  }
}
export const titleOf = (d: PageDesign, key: SectionKey, page: PublicPageData) => d.sections.find((s) => s.key === key)?.title || (key === "prestations" && page.services.some((s) => priceLabel(s)) ? "Prestations et tarifs" : labelOf(d, key).title);
