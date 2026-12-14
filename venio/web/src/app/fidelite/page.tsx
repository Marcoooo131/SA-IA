"use client";
// Carte de fidélité du client : /fidelite?c=<jeton> (lien personnel, sans connexion).
import { CalendarPlus, Gift, Stamp, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, Button, Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

type Pub = {
  business: { name: string; slug: string; logo_url: string | null; color: string | null; booking_url: string };
  program: { enabled: boolean; mode: "cagnotte" | "tampons"; percent: number; stamps_goal: number; reward_label: string };
  card: { number: string; first_name: string; balance_cents: number; stamps: number; visits: number; sms_consent: boolean; url: string };
  wallet: { google: boolean; apple: boolean };
};
const eur = (c: number) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });

export default function LoyaltyCardPage() {
  const [token, setToken] = useState("");
  const [d, setD] = useState<Pub | null>(null);
  const [error, setError] = useState("");
  const [ios, setIos] = useState(false);
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("c") ?? "";
    setToken(c);
    setIos(/iPhone|iPad|iPod/.test(navigator.userAgent));
    if (!c) { setError("Lien de carte incomplet."); return; }
    api<Pub>(`/public/loyalty/${encodeURIComponent(c)}`).then(setD).catch((e) => setError(errorMessage(e)));
  }, []);
  const optout = async () => {
    try { await api(`/public/loyalty/${encodeURIComponent(token)}/sms-optout`, { method: "POST" }); setD(d && { ...d, card: { ...d.card, sms_consent: false } }); }
    catch (e) { setError(errorMessage(e)); }
  };
  if (error) return <main className="mx-auto max-w-md p-6"><Alert>{error}</Alert></main>;
  if (!d) return <main className="grid min-h-screen place-items-center"><Spinner /></main>;
  const color = d.business.color && /^#[0-9a-f]{6}$/i.test(d.business.color) ? d.business.color : "#14213D";
  const left = Math.max(d.program.stamps_goal - d.card.stamps, 0);
  const api_ = `/api/public/loyalty/${encodeURIComponent(token)}`;
  return (
    <main className="mx-auto max-w-md space-y-5 px-5 py-8">
      <div className="overflow-hidden rounded-[1.5rem] text-white shadow-float" style={{ background: color }}>
        <div className="flex items-center gap-3 p-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {d.business.logo_url && <img src={d.business.logo_url} alt="" className="h-11 w-11 rounded-full bg-white object-cover" />}
          <div><p className="text-lg font-semibold">{d.business.name}</p><p className="text-sm opacity-80">Carte de fidélité · {d.card.first_name}</p></div>
        </div>
        <div className="px-5 pb-5">
          {d.program.mode === "cagnotte" ? (
            <><p className="text-sm opacity-80">Votre cagnotte</p><p className="tabular text-4xl font-semibold">{eur(d.card.balance_cents)}</p>
              <p className="mt-1 text-sm opacity-80">{d.program.percent} % de chaque achat crédité, à utiliser lors d&apos;un prochain passage.</p></>
          ) : (
            <><p className="text-sm opacity-80">Vos tampons · {d.card.stamps} / {d.program.stamps_goal}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">{Array.from({ length: d.program.stamps_goal }, (_, i) => (
                <span key={i} className={`grid h-8 w-8 place-items-center rounded-full border border-white/60 ${i < d.card.stamps ? "bg-white" : ""}`}>
                  {i < d.card.stamps && <Stamp className="h-4 w-4" style={{ color }} aria-hidden />}</span>))}</div>
              <p className="mt-2 text-sm"><Gift className="mr-1 inline h-4 w-4" aria-hidden />{left === 0 ? `Votre récompense est prête : ${d.program.reward_label}` : `Plus que ${left} passage${left > 1 ? "s" : ""} avant : ${d.program.reward_label}`}</p></>
          )}
        </div>
        <div className="bg-white p-5 text-center text-ink">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${api_}/qr.svg`} alt="QR code de votre carte, à présenter en caisse" className="mx-auto h-48 w-48" />
          <p className="tabular mt-1 text-sm text-ink-muted">N° {d.card.number} · à présenter lors de votre passage</p>
        </div>
      </div>
      <div className="grid gap-2">
        {d.wallet.google && !ios && <a href={`${api_}/google`} className="inline-flex items-center justify-center gap-2 rounded-control bg-black px-4 py-3 font-semibold text-white"><Wallet className="h-5 w-5" />Ajouter à Google Wallet</a>}
        {d.wallet.apple && <a href={`${api_}/apple.pkpass`} className="inline-flex items-center justify-center gap-2 rounded-control bg-black px-4 py-3 font-semibold text-white"><Wallet className="h-5 w-5" />Ajouter à Apple Wallet</a>}
        <a href={d.business.booking_url} className="inline-flex items-center justify-center gap-2 rounded-control border border-line-strong bg-surface px-4 py-3 font-semibold text-ink"><CalendarPlus className="h-5 w-5" />Prendre rendez-vous</a>
        {!d.wallet.google && !d.wallet.apple && <p className="text-center text-sm text-ink-muted">Astuce : ajoutez cette page à l&apos;écran d&apos;accueil de votre téléphone pour la retrouver en caisse.</p>}
      </div>
      {d.card.sms_consent && <p className="text-center text-xs text-ink-muted">Vous pouvez recevoir un SMS de {d.business.name} si vous n&apos;êtes pas revenu depuis longtemps. <Button variant="secondary" size="sm" onClick={optout}>Ne plus recevoir de SMS</Button></p>}
      <p className="text-center text-xs text-ink-muted"><a href={`/app/fidelite?c=${encodeURIComponent(token)}`} className="underline">Espace pro : créditer cette carte</a> · Propulsé par Veanio</p>
    </main>
  );
}
