"use client";
import { Check, Copy, Download, ExternalLink, Palette, RefreshCw, Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMe } from "@/components/AppShell";
import { GoogleProfileCard } from "@/components/GoogleProfileCard";
import { ImageField, PriceInput } from "@/components/SettingsFields";
import { Alert, Badge, Button, Card, Checkbox, Field, Input, Switch, Textarea, cx, useToast } from "@/components/ui";
import { PAYS } from "@/langues/langue";
import { api, errorMessage } from "@/lib/api";
import { merge, useTexts, useVeanio } from "@/lib/veanio";
import { durationLabel, priceLabel } from "@/lib/format";
import { DEMO, publicPagePath, withBase } from "@/lib/routes";
import { PageSkeleton } from "@/components/motion";

type Profile = {
  name: string; slug: string; vertical: string; notification_email: string; timezone: string; holidays_country: string | null;
  branding: { primary_color: string; accent_color: string; logo_url: string | null; cover_url: string | null; show_prices: boolean };
  public_profile: { tagline: string; description: string; phone: string; email: string; address: string; service_area: string; opening_hours: string; reassurance: string[] };
  settings: Record<string, unknown> & { postal_prefixes: string[]; cancel_notice_min: number; show_alternatives?: boolean; hide_address?: boolean };
  directory_listed: boolean; city: string | null; postal_code: string | null;
};
type RawProfile = Omit<Profile, "branding" | "public_profile" | "settings"> & {
  branding: Partial<Profile["branding"]>; public_profile: Partial<Profile["public_profile"]>; settings: Partial<Profile["settings"]>;
};
type Service = { id: string; name: string; duration_min: number; price_cents: number | null; price_from: boolean; price_display: string | null; is_active: boolean } & Record<string, unknown>;

const STEPS = [
  { key: "vitrine", title: "Votre vitrine", text: "Nom, logo, style et photos" },
  { key: "infos", title: "Infos pratiques", text: "Adresse, ville, téléphone, horaires" },
  { key: "prestations", title: "Prestations et prix", text: "Ce que vos clients peuvent réserver" },
  { key: "partager", title: "Partager", text: "Lien, Google, QR code et annuaire" },
] as const;
type StepKey = (typeof STEPS)[number]["key"];

/** Assistant « Ma page » : créer sa page de réservation pas à pas, avec aperçu, puis la partager. */
export default function MyPage() {
  const me = useMe();
  const toast = useToast();
  const [p, setP] = useState<Profile | null>(null);
  const [services, setServices] = useState<Service[] | null>(null);
  const [step, setStep] = useState<StepKey>("vitrine");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [previewKey, setPreviewKey] = useState(0), known = useRef<Service[] | null>(null);

  const load = useCallback(async () => {
    const [r, s] = await Promise.all([api<RawProfile>("/settings/profile"), api<Service[]>("/settings/services")]);
    setP({
      ...r,
      branding: { primary_color: "#14213D", accent_color: "#F28C28", logo_url: null, cover_url: null, show_prices: true, ...r.branding },
      public_profile: { tagline: "", description: "", phone: "", email: "", address: "", service_area: "", opening_hours: "", reassurance: [], ...r.public_profile },
      settings: { postal_prefixes: [], cancel_notice_min: 120, ...r.settings },
      directory_listed: !!r.directory_listed, city: r.city ?? "", postal_code: r.postal_code ?? "",
    });
    known.current = s; setServices(s);
  }, []);
  useEffect(() => { load().catch((e) => setError(errorMessage(e))); }, [load]);
  // Un prix ou un texte changé par Veanio arrive ici aussi : enregistrer cette page ne remet pas l'ancien.
  useVeanio(() => api<Service[]>("/settings/services").then((s) => { const was = known.current; known.current = s; setServices((now) => merge(now, was, s)); }).catch(() => {}));
  useTexts(p?.public_profile, (t) => { setP((now) => now && { ...now, public_profile: { ...now.public_profile, ...t } }); setPreviewKey((k) => k + 1); });
  // Lien direct vers une étape (?etape=partager), utilisé au retour de Google.
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("etape");
    if (STEPS.some((x) => x.key === t)) setStep(t as StepKey);
  }, []);

  if (!p || !services) return error ? <Alert>{error}</Alert> : <PageSkeleton />;
  const pp = p.public_profile;
  const setPP = (k: keyof Profile["public_profile"]) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setP({ ...p, public_profile: { ...pp, [k]: e.target.value } });

  const done: Record<StepKey, boolean> = {
    vitrine: !!pp.tagline,
    infos: !!((pp.address || p.city) && pp.phone),
    prestations: services.some((s) => s.is_active && priceLabel(s)),
    partager: p.directory_listed,
  };
  const index = STEPS.findIndex((s) => s.key === step);
  const pageUrl = typeof window !== "undefined" ? `${window.location.origin}${withBase(publicPagePath(p.slug))}` : me.public_url;

  async function saveProfile(next?: StepKey, patch: Partial<Profile> = {}) {
    if (!p) return;
    const body = { ...p, ...patch };
    setBusy(true); setError("");
    try {
      await api("/settings/profile", { method: "PUT", body });
      setP(body); setPreviewKey((k) => k + 1);
      if (next) setStep(next); else toast("Page enregistrée.");
    } catch (e) { setError(errorMessage(e)); }
    setBusy(false);
  }
  async function saveServices(next?: StepKey) {
    setBusy(true); setError("");
    try {
      for (const s of services!) await api(`/settings/services/${s.id}`, { method: "PUT", body: s });
      known.current = services;
      setPreviewKey((k) => k + 1);
      if (next) setStep(next); else toast("Prestations enregistrées.");
    } catch (e) { setError(errorMessage(e)); }
    setBusy(false);
  }
  const copy = async () => { try { await navigator.clipboard.writeText(pageUrl); toast("Lien copié."); } catch { toast("Copie impossible : sélectionnez le lien.", "error"); } };
  const next = STEPS[index + 1]?.key;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Ma page de réservation</h1>
          <p className="mt-1 text-ink-muted">Vos clients réservent directement en ligne, 24 h/24. Quatre étapes, quelques minutes.</p>
        </div>
        <a className="press inline-flex min-h-11 items-center gap-1.5 text-sm font-medium underline" href={withBase(publicPagePath(p.slug))} target="_blank" rel="noreferrer">
          Voir ma page<ExternalLink aria-hidden className="h-3.5 w-3.5" />
        </a>
      </div>

      <ol className="grid gap-2 sm:grid-cols-4" aria-label="Étapes">
        {STEPS.map((s, i) => (
          <li key={s.key}>
            <button type="button" onClick={() => setStep(s.key)} aria-current={step === s.key ? "step" : undefined}
              className={cx("flex w-full items-start gap-3 rounded-card border p-3 text-left transition-colors",
                step === s.key ? "border-ink bg-surface" : "border-line hover:border-ink/40")}>
              <span className={cx("grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold",
                done[s.key] ? "bg-success text-white" : step === s.key ? "bg-ink text-white" : "bg-sunken text-ink-muted")}>
                {done[s.key] ? <Check aria-hidden className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span><span className="block text-sm font-semibold">{s.title}</span><span className="block text-xs text-ink-muted">{s.text}</span></span>
            </button>
          </li>
        ))}
      </ol>

      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <div className="space-y-4">
          {step === "vitrine" && (
            <Card className="space-y-4">
              <Field label="Nom affiché"><Input required value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></Field>
              <Field label="Accroche" hint="Une phrase sous votre nom, ex. « Coiffure femme, homme et enfant à Boulogne »."><Input maxLength={120} value={pp.tagline} onChange={setPP("tagline")} /></Field>
              <div className="grid gap-5 md:grid-cols-[233px_1fr]">
                <ImageField label="Logo" hint="Carré de préférence." value={p.branding.logo_url} maxW={320} maxH={320} square
                  onChange={(v) => setP({ ...p, branding: { ...p.branding, logo_url: v } })} />
                <StudioCard />
              </div>
            </Card>
          )}
          {step === "infos" && (
            <Card className="space-y-4">
              <Field label="Adresse" hint={p.settings.hide_address ? undefined : "Visible par tous sur votre page."}><Input value={pp.address} onChange={setPP("address")} placeholder="12 rue de la République" autoComplete="street-address" /></Field>
              <Checkbox checked={!!p.settings.hide_address} onChange={(e) => setP({ ...p, settings: { ...p.settings, hide_address: e.target.checked } })} label="Donner mon adresse seulement après la réservation" description="Votre page ne la montre plus. Vos clients la reçoivent avec leur confirmation." />
              <div className="grid grid-cols-[144px_1fr] gap-3">
                <Field label="Code postal"><Input inputMode="numeric" maxLength={10} value={p.postal_code ?? ""} onChange={(e) => setP({ ...p, postal_code: e.target.value })} /></Field>
                <Field label="Ville" hint="Utilisée par l'annuaire Veanio."><Input maxLength={80} value={p.city ?? ""} onChange={(e) => setP({ ...p, city: e.target.value })} /></Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Téléphone"><Input type="tel" value={pp.phone} onChange={setPP("phone")} /></Field>
                <Field label="Email public" optional><Input type="email" value={pp.email} onChange={setPP("email")} /></Field>
              </div>
              <Field label="Horaires affichés" hint="Ex. « Du mardi au samedi, 9 h – 19 h ». Les créneaux réservables se règlent dans Paramètres › Horaires.">
                <Textarea rows={2} maxLength={300} value={pp.opening_hours} onChange={setPP("opening_hours")} />
              </Field>
              <Field label="Présentation" optional><Textarea rows={4} maxLength={1500} value={pp.description} onChange={setPP("description")} /></Field>
            </Card>
          )}
          {step === "prestations" && (
            <Card className="space-y-3">
              <p className="text-sm text-ink-muted">Indiquez la durée et le prix de chaque prestation. Décochez celles que vous ne voulez pas proposer en ligne.</p>
              <ul className="divide-y divide-line">
                {services.map((s) => {
                  const set = (patch: Partial<Service>) => setServices(services.map((x) => (x.id === s.id ? { ...x, ...patch } : x)));
                  return (
                    <li key={s.id} className="grid items-end gap-3 py-3 sm:grid-cols-[1fr_100px_110px_auto]">
                      <Field label="Prestation"><Input value={s.name} onChange={(e) => set({ name: e.target.value })} /></Field>
                      <Field label="Durée (min)"><Input type="number" min={5} max={600} step={5} value={s.duration_min} onChange={(e) => set({ duration_min: Number(e.target.value) })} /></Field>
                      <Field label="Prix (€)"><PriceInput cents={s.price_cents} onChange={(c) => set({ price_cents: c })} /></Field>
                      <div className="flex flex-col gap-1 pb-1">
                        <Checkbox checked={s.price_from} onChange={(e) => set({ price_from: e.target.checked })} label="« dès »" />
                        <Checkbox checked={s.is_active} onChange={(e) => set({ is_active: e.target.checked })} label="En ligne" />
                      </div>
                      <p className="text-xs text-ink-subtle sm:col-span-4">Vu par le client : {durationLabel(s.duration_min)}{priceLabel(s) ? ` · ${priceLabel(s)}` : " · prix non affiché"}</p>
                    </li>
                  );
                })}
              </ul>
              <p className="text-sm"><Link className="underline" href="/app/parametres?onglet=prestations">Ajouter une prestation ou réglages avancés</Link></p>
            </Card>
          )}
          {step === "partager" && (
            <>
              <Card className="space-y-3">
                <h2 className="font-semibold">Votre lien</h2>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input readOnly value={pageUrl} onFocus={(e) => e.target.select()} aria-label="Lien de votre page" />
                  <Button variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={copy}>Copier</Button>
                </div>
                <p className="text-sm text-ink-muted">À mettre sur Instagram, Facebook, votre site, vos SMS et emails.</p>
              </Card>
              <GoogleProfileCard />
              {!DEMO && (
                <Card className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/public/${encodeURIComponent(p.slug)}/qr.svg`} alt="QR code de votre page" className="h-36 w-36 rounded-control border border-line bg-white" />
                  <div className="space-y-2">
                    <h2 className="font-semibold">QR code</h2>
                    <p className="text-sm text-ink-muted">À imprimer : vitrine, comptoir, cartes de visite, devis, véhicule. Vos clients le scannent et réservent.</p>
                    <a className="inline-flex items-center gap-1.5 text-sm font-medium underline" href={`/api/public/${encodeURIComponent(p.slug)}/qr.svg?download=1`}>
                      <Download aria-hidden className="h-4 w-4" />Télécharger (SVG, imprimable)
                    </a>
                  </div>
                </Card>
              )}
              {!DEMO && (
                <Card className="space-y-3">
                  <h2 className="font-semibold">Affiche à imprimer</h2>
                  <p className="text-sm text-ink-muted">Une affiche A4 avec votre nom et votre QR code, prête pour la vitrine, le comptoir ou la salle d&apos;attente.</p>
                  <a className="inline-flex items-center gap-1.5 text-sm font-medium underline" href="/affiche" target="_blank" rel="noreferrer">
                    <Download aria-hidden className="h-4 w-4" />Ouvrir l&apos;affiche
                  </a>
                </Card>
              )}
              <ShareKit url={pageUrl} name={p.name} />
              {PAYS === "FR" && <Card className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 font-semibold">Annuaire Veanio {p.directory_listed && <Badge tone="good">Visible</Badge>}</h2>
                    <p className="mt-1 text-sm text-ink-muted">Les particuliers qui cherchent un professionnel de votre métier dans votre ville vous trouvent et réservent directement.</p>
                  </div>
                </div>
                <Switch checked={p.directory_listed} disabled={busy}
                  onChange={(v) => saveProfile(undefined, { directory_listed: v })}
                  label="Apparaître dans l'annuaire" description={p.city ? `Ville : ${p.city}${p.postal_code ? ` (${p.postal_code})` : ""}` : "Renseignez d'abord votre ville à l'étape « Infos pratiques »."} />
                {p.directory_listed && (
                  <Switch checked={!!p.settings.show_alternatives} disabled={busy}
                    onChange={(v) => saveProfile(undefined, { settings: { ...p.settings, show_alternatives: v } })}
                    label="Proposer d'autres professionnels quand je suis complet"
                    description="Sur votre page, un visiteur qui ne trouve pas de créneau peut voir d'autres professionnels de votre métier disponibles à proximité. Désactivé par défaut." />
                )}
                <Link className="inline-flex items-center gap-1.5 text-sm font-medium underline" href="/trouver" target="_blank">
                  <Search aria-hidden className="h-4 w-4" />Voir l&apos;annuaire
                </Link>
              </Card>}
            </>
          )}
          {error && <Alert>{error}</Alert>}
          {step !== "partager" && (
            <div className="flex flex-wrap gap-2">
              <Button loading={busy} onClick={() => (step === "prestations" ? saveServices(next) : saveProfile(next))}>Enregistrer et continuer</Button>
              {index > 0 && <Button variant="ghost" onClick={() => setStep(STEPS[index - 1].key)}>Retour</Button>}
            </div>
          )}
        </div>

        <aside className="hidden xl:block" aria-label="Aperçu de votre page">
          <div className="sticky top-6 space-y-2">
            <div className="flex items-center justify-between text-sm text-ink-muted">
              <span>Aperçu (après enregistrement)</span>
              <button type="button" className="inline-flex items-center gap-1 underline" onClick={() => setPreviewKey((k) => k + 1)}><RefreshCw aria-hidden className="h-3.5 w-3.5" />Actualiser</button>
            </div>
            <div className="h-[720px] overflow-hidden rounded-frame border border-line bg-surface shadow-float">
              <iframe key={previewKey} title="Aperçu de votre page" src={withBase(publicPagePath(p.slug))} className="h-[1080px] w-[630px] origin-top-left scale-[0.6667] border-0" />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Entrée du studio : modèles, couleurs, photos et animations. */
function StudioCard() {
  return (
    <Link href="/app/ma-page/studio" className="group flex flex-col justify-between gap-5 rounded-card bg-ink p-5 text-white">
      <span><span className="block text-lg font-semibold">Une page qui vous ressemble</span><span className="mt-1 block text-sm text-white/80">Dix modèles, vos couleurs, les photos de votre lieu et de votre équipe, des avant/après et des animations. Vous voyez le résultat en direct.</span></span>
      <span className="inline-flex w-fit items-center gap-2 rounded-control bg-white px-4 py-2.5 text-sm font-semibold text-ink transition-transform group-hover:-translate-y-0.5"><Palette aria-hidden className="h-4 w-4" />Ouvrir le studio</span>
    </Link>
  );
}

function ShareKit({ url, name }: { url: string; name: string }) {
  const toast = useToast();
  const items = [
    { title: "Bio Instagram / TikTok", text: `📅 Réservez en ligne 24h/24 👉 ${url}` },
    { title: "Message WhatsApp ou SMS à vos clients", text: `Bonjour ! Vous pouvez désormais réserver directement en ligne avec ${name}, 24h/24 : ${url} À bientôt !` },
    { title: "Signature d'e-mail", text: `${name}\nRéservez en ligne : ${url}` },
  ];
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); toast("Copié."); } catch { toast("Copie impossible.", "error"); } };
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">Messages prêts à copier</h2>
      <ul className="space-y-3">
        {items.map((i) => (
          <li key={i.title} className="rounded-control border border-line p-3">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-sm font-medium">{i.title}</span>
              <Button size="sm" variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={() => copy(i.text)}>Copier</Button>
            </div>
            <p className="whitespace-pre-line text-sm text-ink-muted">{i.text}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}
