import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicPage } from "@/components/PublicPage";
import type { PublicPageData } from "@/lib/public";
import { compose, defaultSections, fromBrand, hash } from "@/lib/page-design";
import { getPublicPage } from "@/lib/server";

// Démo personnalisée : la page de réservation du salon de démo, affichée au nom, aux couleurs
// et avec les prestations du pro démarché. Les réservations arrivent dans le salon de démo (visible par le vendeur).

type DemoPerso = {
  code: string; business_name: string; logo_url: string | null; color: string | null; address: string | null;
  services: { name: string; duration_min: number | null; price_cents: number | null; price_from: boolean }[];
  demo_slug: string; expires_at: string;
};
type Props = { params: Promise<{ code: string }> };

const API_URL = process.env.VENIO_API_URL ?? "http://127.0.0.1:8000";

async function getDemo(code: string): Promise<DemoPerso | null> {
  if (!/^[a-z0-9]{6,12}$/.test(code)) return null;
  const res = await fetch(`${API_URL}/api/public/demo-perso/${code}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

/** Chaque prestation du pro prend la place d'une prestation du salon de démo (la plus proche en durée, jamais deux fois). */
function personalise(base: PublicPageData, demo: DemoPerso): PublicPageData {
  const pool = [...base.services];
  const services = demo.services.slice(0, pool.length).map((s) => {
    const want = s.duration_min ?? 45;
    pool.sort((a, b) => Math.abs(a.duration_min - want) - Math.abs(b.duration_min - want));
    const slot = pool.shift()!;
    return { ...slot, name: s.name, description: null, duration_min: s.duration_min ?? slot.duration_min,
      price_cents: s.price_cents, price_from: s.price_from, price_display: null, deposit_cents: null };
  });
  // Une page composée pour ce professionnel : son nom choisit le modèle, sa couleur choisit la palette.
  const seed = hash(demo.business_name), look = compose(seed, base.vertical);
  const accent = base.branding.accent_color ?? "#f28c28";
  const page = { ...look, sections: defaultSections(look.template), ...(demo.color ? { colors: fromBrand(demo.color, accent, seed % 3 ? "clair" : "teinte") } : {}) };
  return {
    ...base, team: [],
    name: demo.business_name,
    branding: { ...base.branding, primary_color: demo.color ?? base.branding.primary_color, logo_url: demo.logo_url, cover_url: null, page,
      show_prices: true },
    profile: { tagline: `Démonstration Veanio : voici ce que verraient les clients de ${demo.business_name}.`,
      address: demo.address ?? undefined },
    services: services.length ? services : base.services,
    rating: null,
    directory: null,
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const demo = await getDemo((await params).code);
  return { title: demo ? `${demo.business_name} · démo Veanio` : "Démo expirée", robots: { index: false, follow: false } };
}

export default async function DemoPersoPage({ params }: Props) {
  const demo = await getDemo((await params).code);
  if (!demo) notFound();
  const base = await getPublicPage(demo.demo_slug);
  if (!base) notFound();
  return (
    <>
      <p className="bg-ink px-4 py-2 text-center text-sm text-white">
        Démonstration Veanio pour <b>{demo.business_name}</b> : réservez un faux rendez-vous pour voir le parcours de vos clients.
      </p>
      <PublicPage page={personalise(base, demo)} />
    </>
  );
}
