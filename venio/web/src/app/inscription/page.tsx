"use client";
import { suivreLaPage } from "@/langues/espace";
import { Baby, Car, ChevronDown, Compass, Dog, Dumbbell, Gem, Hammer, KeyRound, Leaf, School, Scissors, ScissorsLineDashed, Search, Sparkles, SprayCan, Truck, Wrench, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Alert, Button, Checkbox, Field, Input, Select, cx } from "@/components/ui";
import { DrawnCheck } from "@/components/motion";
import { AuthShell, PasswordInput } from "@/components/shell/AuthShell";
import { api, errorMessage } from "@/lib/api";
import { calm } from "@/lib/motion";
import { passage, type Passage } from "@/lib/passage";
import { useBack } from "@/lib/retour";
import { SOURCES } from "@/lib/pilot";
import { LANGUE, PAYS } from "@/langues/langue";
import { PassageCounter } from "@/components/site/PassageCounter";

// `code` : le modèle métier créé. `key` : le métier affiché, quand plusieurs métiers partagent le même modèle.
type Trade = { code: string; key?: string; label: string; Icon: typeof Baby; hint: string; words?: string };
const VERTICALS: Trade[] = [
  { code: "renovation", label: "Rénovation de l'habitat", Icon: Hammer, hint: "Salle de bain, cuisine, menuiseries, isolation…", words: "artisan maçon carreleur peintre cuisiniste menuisier plaquiste couvreur" },
  { code: "renovation", key: "plombier", label: "Plombier, chauffagiste", Icon: Wrench, hint: "Dépannage, salle de bain, chauffage. Part du modèle « Rénovation de l'habitat »", words: "plomberie chauffage fuite" },
  { code: "renovation", key: "electricien", label: "Électricien", Icon: Zap, hint: "Panne, tableau, mise aux normes. Part du modèle « Rénovation de l'habitat »", words: "electricite" },
  { code: "demenagement", label: "Déménagement", Icon: Truck, hint: "Visite ou visio d'estimation du volume" },
  { code: "garage", label: "Garage et atelier automobile", Icon: Car, hint: "Entretien, diagnostic de panne, pneus, carrosserie" },
  { code: "immobilier", label: "Agence immobilière", Icon: KeyRound, hint: "Estimation, mise en location, rendez-vous en agence" },
  { code: "coiffure", label: "Salon de coiffure", Icon: Scissors, hint: "Coupes, couleurs, mèches : vos clients choisissent la prestation, la durée et le prix" },
  { code: "coiffure", key: "barbier", label: "Barbier", Icon: ScissorsLineDashed, hint: "Coupe homme, barbe, dégradé. Part du modèle « Salon de coiffure »", words: "barber barbershop" },
  { code: "ongles", label: "Prothésiste ongulaire", Icon: Gem, hint: "Pose gel, remplissage, semi-permanent, dépose" },
  { code: "menage", label: "Ménage à domicile", Icon: SprayCan, hint: "Femme de ménage, aide ménagère : ménage, repassage, fin de bail, au domicile du client" },
  { code: "garde_enfants", label: "Baby-sitting", Icon: Baby, hint: "Garde d'enfants, sortie d'école, soirées : les parents réservent en ligne" },
  { code: "creche", label: "Crèche / micro-crèche", Icon: School, hint: "Visites, inscriptions, adaptation, accueil occasionnel : les parents réservent en ligne" },
  { code: "pet_sitting", label: "Pet sitting", Icon: Dog, hint: "Visites à domicile, promenades, garde d'animaux pendant les vacances" },
  { code: "bien_etre", label: "Bien-être et massage", Icon: Leaf, hint: "Massages, réflexologie, soins du visage, séances en duo" },
  { code: "sport", label: "Coach sportif", Icon: Dumbbell, hint: "Séances d'essai, en salle, à domicile ou en duo, yoga et Pilates en particulier" },
  { code: "coaching", label: "Coaching", Icon: Compass, hint: "Appel découverte, séances en visio ou au cabinet, bilan" },
  { code: "generique", label: "Autre activité", Icon: Sparkles, hint: "Un parcours simple, adaptable à tout métier" },
];
const KEEP = "veanio-inscription";
const keyOf = (v: Trade) => v.key ?? v.code;
const plain = (t: string) => t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function Signup() {
  const router = useRouter();
  const [trade, setTrade] = useState("renovation");
  const [query, setQuery] = useState("");
  // Où les inscriptions s'arrêtent : chaque étape comptée une fois par page ouverte, sans savoir qui.
  const counted = useRef(new Set<Passage>());
  const count = (e: Passage) => { if (!counted.current.has(e)) { counted.current.add(e); passage(e, "/inscription"); } };
  const [form, setForm] = useState({ company_name: "", full_name: "", phone: "", email: "", password: "" });
  const [source, setSource] = useState("");   // facultatif, prérempli par le lien (?src=tiktok)
  const [extra, setExtra] = useState(false);   // code et origine : repliés, sauf si un lien de vendeur les a remplis
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [step, setStep] = useState(0);
  const [way, setWay] = useState<"next" | "back">("next");
  const [picked, setPicked] = useState(false);
  const go = (n: number) => { setWay(n < step ? "back" : "next"); if (n > 0) setPicked(true); setError(""); setStep(n); if (n > 0) count("metier"); if (n === 2) count("acces"); window.scrollTo({ top: 0 }); };
  const [error, setError] = useState("");
  // Le bouton « retour » du téléphone revient à l'étape d'avant, et ce qui est écrit reste là (sauf le mot de passe, jamais gardé).
  useBack(() => { go(step - 1); return false; }, step > 0);
  useEffect(() => { try { if (form.company_name || form.full_name || form.email) sessionStorage.setItem(KEEP, JSON.stringify({ ...form, password: "", trade })); } catch { /* navigation privée */ } }, [form, trade]);
  useEffect(() => { try { const k = JSON.parse(sessionStorage.getItem(KEEP) ?? "null") as (typeof form & { trade: string }) | null; if (k) { const { trade: t, ...f } = k; setForm((x) => ({ ...x, ...f, password: "" })); if (VERTICALS.some((v) => keyOf(v) === t)) { setTrade(t); setPicked(true); } } } catch { /* rien à reprendre */ } }, []);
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
    if (m && VERTICALS.some((v) => keyOf(v) === m)) { setTrade(m); setPicked(true); setStep(1); count("metier"); }
    const src = q.get("src");
    if (src && SOURCES.some(([k]) => k === src)) setSource(src);
    const c = q.get("code") ?? q.get("parrain");
    if (c) { setCode(c.toUpperCase()); setExtra(true); checkCode(c); }
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await api("/auth/signup", { method: "POST", body: { ...form, vertical: chosen.code, accept_terms: acceptTerms, reseller_code: code.trim() || null, source: source || null, language: LANGUE, country: PAYS } });
      passage("inscription", "/inscription");
      try { sessionStorage.removeItem(KEEP); } catch { /* rien */ }
      suivreLaPage();
      router.push("/app/demarrage");
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  }
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => { count("saisie"); setForm({ ...form, [k]: e.target.value }); };

  // Trois étapes courtes ; choisir son métier fait avancer tout seul.
  const next = (e: React.FormEvent) => { e.preventDefault(); if (step < 2) go(step + 1); else void submit(e); };
  const chosen = VERTICALS.find((v) => keyOf(v) === trade)!;
  const wanted = plain(query.trim()), hits = VERTICALS.filter((v) => plain(`${v.label} ${v.hint} ${v.words ?? ""}`).includes(wanted));
  const shown = hits.length ? hits : VERTICALS.filter((v) => v.code === "generique");
  return (
    <AuthShell wide title={["Quel est votre métier\u00a0?", "Votre entreprise", "Votre accès"][step]} progress={loading ? 1 : [0.12, 0.45, 0.8][step]}
      intro={["Il prépare vos prestations et les questions posées à vos clients. Tout reste modifiable.", "C'est ce que vos clients verront.", "Dernière étape, votre page est créée aussitôt."][step]}>
      <PassageCounter />
      <ol className="mt-6 grid grid-cols-3 gap-2" aria-label="Étapes">{["Métier", "Entreprise", "Accès"].map((l, i) => (
        <li key={l} aria-current={i === step ? "step" : undefined}><button type="button" disabled={i >= step} onClick={() => go(i)} className="press w-full text-left text-xs font-medium text-ink-muted enabled:hover:text-ink">
          <span aria-hidden className="mb-1.5 block h-1 overflow-hidden rounded-full bg-sunken"><span className="block h-full origin-left rounded-full bg-signal transition-transform duration-500 ease-out-soft" style={{ transform: `scaleX(${i <= step ? 1 : 0})` }} /></span>{l}</button></li>))}</ol>
      <form key={step} onSubmit={next} className={cx("mt-7 space-y-5", way === "back" ? "step-back" : "step-next")}>
        {step === 0 && (
          <fieldset>
            <legend className="sr-only">Votre activité</legend>
            <label className="relative mb-3 block"><Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ink-muted" />
              <Input type="search" aria-label="Chercher votre métier" placeholder="Chercher : plombier, barbier…" className="pl-[45px]" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} /></label>
            {!hits.length && <p role="status" className="mb-3 text-sm text-ink-muted">Pas encore de modèle pour ce métier. « Autre activité » convient à tous et se règle ensuite.</p>}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-1">{shown.map((v) => (
              <button type="button" key={keyOf(v)} onClick={() => { setTrade(keyOf(v)); setTimeout(() => go(1), calm() ? 0 : 260); }} aria-pressed={picked && trade === keyOf(v)}
                className={cx("press-soft icon-live flex items-center gap-3 rounded-card bg-surface p-3 text-left shadow-card hover:shadow-lift max-sm:min-h-16 max-sm:gap-2.5 max-sm:p-2.5", picked && trade === keyOf(v) && "ring-2 ring-ink")}>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-control bg-sunken text-ink max-sm:h-9 max-sm:w-9"><v.Icon aria-hidden className="h-5 w-5" strokeWidth={1.75} /></span>
                <span className="min-w-0 flex-1"><span className="block font-medium leading-tight max-sm:text-sm max-sm:hyphens-auto max-sm:[hyphenate-limit-chars:12] max-sm:[overflow-wrap:anywhere]">{v.label}</span><span className="text-sm text-ink-muted max-sm:hidden">{v.hint}</span></span>
              </button>))}</div>
          </fieldset>)}
        {step === 1 && <>
          <button type="button" onClick={() => go(0)} className="press-soft flex w-full items-center gap-3 rounded-card bg-sunken/70 p-3 text-left"><chosen.Icon aria-hidden className="h-5 w-5" strokeWidth={1.75} /><span className="flex-1 font-medium">{chosen.label}</span><span className="text-sm text-ink-muted underline underline-offset-2">Changer</span></button>
          <Field label="Nom de l'entreprise"><Input autoFocus required minLength={2} value={form.company_name} onChange={set("company_name")} autoComplete="organization" /></Field>
          <Field label="Votre nom"><Input required minLength={2} value={form.full_name} onChange={set("full_name")} autoComplete="name" /></Field>
          <Field label="Téléphone" optional hint="Pour vous aider à démarrer si besoin. Il n'apparaît jamais sur votre page."><Input type="tel" inputMode="tel" maxLength={30} value={form.phone} onChange={set("phone")} autoComplete="tel" /></Field>
        </>}
        {step === 2 && <>
          <Field label="Email professionnel"><Input autoFocus required type="email" value={form.email} onChange={set("email")} autoComplete="email" /></Field>
          <Field label="Mot de passe"><PasswordInput required min={10} value={form.password} onChange={set("password")} autoComplete="new-password" /></Field>
          <details open={extra} onToggle={(e) => setExtra(e.currentTarget.open)} className="group">
            <summary className="press flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">Un code vendeur ou de parrainage ?<ChevronDown aria-hidden className="h-4 w-4 transition-transform duration-200 group-open:rotate-180" /></summary>
            <div className="space-y-5 pt-2">
          <Field label="Code vendeur ou de parrainage" optional hint="Celui du commercial qui vous accompagne, ou du professionnel qui vous a recommandé Veanio.">
            <Input value={code} maxLength={24} autoCapitalize="characters" autoComplete="off" placeholder="Ex. KADER35"
              onChange={(e) => { setCode(e.target.value.toUpperCase()); setCodeCheck(null); }} onBlur={(e) => checkCode(e.target.value)} /></Field>
          {codeCheck && (codeCheck.valid
            ? <p className="-mt-3 flex items-center gap-1.5 text-sm text-success"><DrawnCheck className="h-4 w-4" />{codeCheck.seller ? `Code reconnu : vous serez accompagné par ${codeCheck.seller}.` : `Code de parrainage de ${codeCheck.sponsor} : bienvenue !`}</p>
            : <p className="nudge -mt-3 text-sm text-danger">Code inconnu : vérifiez-le ou laissez le champ vide.</p>)}
          <Field label="Comment avez-vous connu Veanio ?" optional><Select value={source} onChange={(e) => setSource(e.target.value)}><option value="">Je préfère ne pas répondre</option>{SOURCES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            </div>
          </details>
          <Checkbox required checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)}
            label={<>J&apos;accepte les <Link className="underline underline-offset-2" href="/legal/cgv" target="_blank">conditions générales de vente</Link>, les <Link className="underline underline-offset-2" href="/legal/cgu" target="_blank">conditions d&apos;utilisation</Link> et le <Link className="underline underline-offset-2" href="/legal/sous-traitance" target="_blank">contrat de sous-traitance des données</Link>.</>} />
        </>}
        {error && <Alert>{error}</Alert>}
        {step > 0 && <div className="flex gap-2"><Button type="button" variant="secondary" size="lg" onClick={() => go(step - 1)}>Retour</Button><Button type="submit" loading={loading} size="lg" className="flex-1">{step === 2 ? "Créer mon espace" : "Continuer"}</Button></div>}
        <p className="text-center text-sm text-ink-muted">Déjà inscrit ? <Link className="font-medium text-signal-strong underline underline-offset-2" href="/connexion">Se connecter</Link></p>
      </form>
    </AuthShell>
  );
}
