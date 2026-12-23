"use client";
import { Baby, Car, Dog, Gem, Hammer, KeyRound, School, Scissors, Sparkles, SprayCan, Truck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert, Button, Checkbox, Field, Input, Logo, Select, cx } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { SOURCES } from "@/lib/pilot";

const VERTICALS = [
  { code: "renovation", label: "Rénovation de l'habitat", Icon: Hammer, hint: "Salle de bain, cuisine, menuiseries, isolation…" },
  { code: "demenagement", label: "Déménagement", Icon: Truck, hint: "Visite ou visio d'estimation du volume" },
  { code: "garage", label: "Garage et atelier automobile", Icon: Car, hint: "Entretien, diagnostic de panne, pneus, carrosserie" },
  { code: "immobilier", label: "Agence immobilière", Icon: KeyRound, hint: "Estimation, mise en location, rendez-vous en agence" },
  { code: "coiffure", label: "Salon de coiffure", Icon: Scissors, hint: "Coupes, couleurs, mèches : vos clients choisissent la prestation, la durée et le prix" },
  { code: "ongles", label: "Prothésiste ongulaire", Icon: Gem, hint: "Pose gel, remplissage, semi-permanent, dépose" },
  { code: "menage", label: "Ménage à domicile", Icon: SprayCan, hint: "Femme de ménage, aide ménagère : ménage, repassage, fin de bail, au domicile du client" },
  { code: "garde_enfants", label: "Baby-sitting", Icon: Baby, hint: "Garde d'enfants, sortie d'école, soirées : les parents réservent en ligne" },
  { code: "creche", label: "Crèche / micro-crèche", Icon: School, hint: "Visites, inscriptions, adaptation, accueil occasionnel : les parents réservent en ligne" },
  { code: "pet_sitting", label: "Pet sitting", Icon: Dog, hint: "Visites à domicile, promenades, garde d'animaux pendant les vacances" },
  { code: "generique", label: "Autre activité", Icon: Sparkles, hint: "Un parcours simple, adaptable à tout métier" },
];

export default function Signup() {
  const router = useRouter();
  const [vertical, setVertical] = useState("renovation");
  const [form, setForm] = useState({ company_name: "", full_name: "", email: "", password: "" });
  const [source, setSource] = useState("");   // facultatif, prérempli par le lien (?src=tiktok)
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // Code vendeur (facultatif) : prérempli depuis le lien du commercial (?code=), vérifié à la saisie.
  const [code, setCode] = useState("");
  const [codeCheck, setCodeCheck] = useState<{ valid: boolean; seller: string | null; sponsor?: string | null } | null>(null);
  async function checkCode(raw: string) {
    const c = raw.replace(/[^a-z0-9]/gi, "").toUpperCase();
    if (!c) { setCodeCheck(null); return; }
    try { setCodeCheck(await api<{ valid: boolean; seller: string | null; sponsor?: string | null }>(`/public/code-vendeur/${encodeURIComponent(c)}`)); }
    catch { setCodeCheck(null); }
  }
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const m = q.get("metier");
    if (m && VERTICALS.some((v) => v.code === m)) setVertical(m);
    const src = q.get("src");
    if (src && SOURCES.some(([k]) => k === src)) setSource(src);
    const c = q.get("code") ?? q.get("parrain");
    if (c) { setCode(c.toUpperCase()); checkCode(c); }
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await api("/auth/signup", { method: "POST", body: { ...form, vertical, accept_terms: acceptTerms, reseller_code: code.trim() || null, source: source || null } });
      router.push("/app?bienvenue=1");
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  }
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <main className="mx-auto max-w-xl px-5 py-10">
      <Link href="/"><Logo className="text-lg" /></Link>
      <h1 className="mt-10 font-display text-4xl font-semibold">Créez votre page de réservation</h1>
      <p className="mt-2 text-ink-muted">Elle sera prête en quelques minutes. Tout reste modifiable ensuite.</p>
      <form onSubmit={submit} className="mt-8 space-y-5">
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Votre activité</legend>
          <div className="grid gap-2">
            {VERTICALS.map((v) => (
              <button type="button" key={v.code} onClick={() => setVertical(v.code)} aria-pressed={vertical === v.code}
                className={cx("flex items-center gap-3 rounded-card border bg-surface p-3 text-left transition",
                  vertical === v.code ? "border-ink ring-1 ring-ink" : "border-line hover:border-ink/40")}>
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-sunken text-ink"><v.Icon aria-hidden className="h-5 w-5" strokeWidth={1.75} /></span>
                <span><span className="block font-medium">{v.label}</span><span className="text-sm text-ink-muted">{v.hint}</span></span>
              </button>
            ))}
          </div>
        </fieldset>
        <Field label="Nom de l'entreprise"><Input required minLength={2} value={form.company_name} onChange={set("company_name")} autoComplete="organization" /></Field>
        <Field label="Votre nom"><Input required minLength={2} value={form.full_name} onChange={set("full_name")} autoComplete="name" /></Field>
        <Field label="Email professionnel"><Input required type="email" value={form.email} onChange={set("email")} autoComplete="email" /></Field>
        <Field label="Mot de passe" hint="10 caractères minimum."><Input required type="password" minLength={10} value={form.password} onChange={set("password")} autoComplete="new-password" /></Field>
        <Field label="Code vendeur ou de parrainage (facultatif)" hint="Un commercial Veanio vous accompagne, ou un professionnel vous a recommandé Veanio ? Saisissez son code.">
          <Input value={code} maxLength={24} autoCapitalize="characters" autoComplete="off" placeholder="Ex. KADER35"
            onChange={(e) => { setCode(e.target.value.toUpperCase()); setCodeCheck(null); }} onBlur={(e) => checkCode(e.target.value)} />
        </Field>
        {codeCheck && (codeCheck.valid
          ? <p className="-mt-3 text-sm text-signal-strong">{codeCheck.seller ? `Code reconnu : vous serez accompagné par ${codeCheck.seller}.` : `Code de parrainage de ${codeCheck.sponsor} : bienvenue !`}</p>
          : <p className="-mt-3 text-sm text-red-700">Code inconnu : vérifiez-le ou laissez le champ vide.</p>)}
        <Field label="Comment avez-vous connu Veanio ?" optional><Select value={source} onChange={(e) => setSource(e.target.value)}><option value="">Je préfère ne pas répondre</option>{SOURCES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Checkbox required checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)}
          label={<>J&apos;accepte les <Link className="underline underline-offset-2" href="/legal/cgv" target="_blank">conditions générales de vente</Link>, les <Link className="underline underline-offset-2" href="/legal/cgu" target="_blank">conditions d&apos;utilisation</Link> et le <Link className="underline underline-offset-2" href="/legal/sous-traitance" target="_blank">contrat de sous-traitance des données</Link>.</>} />
        {error && <Alert>{error}</Alert>}
        <Button type="submit" loading={loading} size="lg" className="w-full">Créer mon espace</Button>
        <p className="text-center text-sm text-ink-muted">Déjà inscrit ? <Link className="font-medium text-signal-strong underline underline-offset-2" href="/connexion">Se connecter</Link></p>
      </form>
    </main>
  );
}
