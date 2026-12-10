"use client";
import { Printer } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, Button, Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

type Profile = { name: string; slug: string; branding?: { logo_url?: string | null } | null; public_profile?: { tagline?: string; phone?: string } | null };

/** Affiche A4 à imprimer (vitrine, comptoir) : nom, QR code de la page de réservation et adresse courte. */
export default function PosterPage() {
  const [p, setP] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<Profile>("/settings/profile").then(setP).catch((e) => setError(errorMessage(e))); }, []);
  if (error) return <main className="p-8"><Alert>{error}</Alert></main>;
  if (!p) return <main className="p-8"><Spinner /></main>;
  const url = `veanio.fr/r/${p.slug}`;
  return (
    <main className="min-h-screen bg-white text-[#14213D]">
      <div className="mx-auto flex max-w-[210mm] justify-end gap-2 p-4 print:hidden">
        <Button onClick={() => window.print()} icon={<Printer aria-hidden className="h-4 w-4" />}>Imprimer ou enregistrer en PDF</Button>
      </div>
      <section className="mx-auto flex min-h-[287mm] max-w-[210mm] flex-col items-center justify-between border border-dashed border-gray-300 p-[16mm] text-center print:border-0">
        <div className="space-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {p.branding?.logo_url && <img src={p.branding.logo_url} alt="" className="mx-auto h-24 w-auto object-contain" />}
          <h1 className="text-5xl font-bold tracking-tight">{p.name}</h1>
          {p.public_profile?.tagline && <p className="text-xl text-gray-600">{p.public_profile.tagline}</p>}
        </div>
        <div className="space-y-6">
          <p className="text-4xl font-semibold">Réservez en ligne</p>
          <p className="text-2xl text-gray-600">24 h/24 · confirmation immédiate</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/public/${encodeURIComponent(p.slug)}/qr.svg`} alt={`QR code vers ${url}`} className="mx-auto h-[95mm] w-[95mm]" />
          <p className="text-xl">Scannez avec l&apos;appareil photo de votre téléphone</p>
          <p className="text-2xl font-semibold">{url}</p>
        </div>
        <p className="text-sm text-gray-500">Réservation par Veanio{p.public_profile?.phone ? ` · ${p.public_profile.phone}` : ""}</p>
      </section>
    </main>
  );
}
