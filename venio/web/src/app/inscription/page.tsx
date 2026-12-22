"use client";
import { Baby, Car, Check, Dog, Gem, Hammer, KeyRound, School, Scissors, Sparkles, SprayCan, Truck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AuthShell } from "@/components/AuthShell";
import { PasswordInput } from "@/components/PasswordInput";
import { Alert, Button, Checkbox, Field, Input, cx } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

const VERTICALS = [
  { code: "renovation", label: "Rénovation de l'habitat", Icon: Hammer, hint: "Salle de bain, cuisine, menuiseries, isolation…" },
  { code: "demenagement", label: "Déménagement", Icon: Truck, hint: "Visite ou visio d'estimation du volume" },
  { code: "garage", label: "Garage automobile", Icon: Car, hint: "Entretien, diagnostic de panne, pneus, carrosserie" },
  { code: "immobilier", label: "Agence immobilière", Icon: KeyRound, hint: "Estimation, mise en location, rendez-vous en agence" },
  { code: "coiffure", label: "Salon de coiffure", Icon: Scissors, hint: "Coupes, couleurs, mèches : vos clients choisissent la prestation, la durée et le prix" },
  { code: "ongles", label: "Prothésiste ongulaire", Icon: Gem, hint: "Pose gel, remplissage, semi-permanent, dépose" },
  { code: "menage", label: "Ménage à domicile", Icon: SprayCan, hint: "Femme de ménage, aide ménagère : ménage, repassage, fin de bail, au domicile du client" },
  { code: "garde_enfants", label: "Baby-sitting", Icon: Baby, hint: "Garde d'enfants, sortie d'école, soirées : les parents réservent en ligne" },
  { code: "creche", label: "Crèche, micro-crèche", Icon: School, hint: "Visites, inscriptions, adaptation, accueil occasionnel : les parents réservent en ligne" },
  { code: "pet_sitting", label: "Pet sitting", Icon: Dog, hint: "Visites à domicile, promenades, garde d'animaux pendant les vacances" },
  { code: "generique", label: "Autre activité", Icon: Sparkles, hint: "Un parcours simple, adaptable à tout métier" },
];

type FieldKey = "vertical" | "company_name" | "full_name" | "email" | "password";
const MESSAGES: Record<FieldKey, string> = {
  vertical: "Choisissez votre activité : elle détermine les questions posées à vos clients.",
  company_name: "Indiquez le nom que vos clients connaissent (2 caractères minimum).",
  full_name: "Indiquez votre nom (2 caractères minimum).",
  email: "Cette adresse email semble incomplète. Exemple : nom@domaine.fr",
  password: "Il faut au moins 10 caractères.",
};

export default function Signup() {
  const router = useRouter();
  const [vertical, setVertical] = useState("");
  const [form, setForm] = useState({ company_name: "", full_name: "", email: "", password: "" });
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const formRef = useRef<HTMLFormElement>(null);
  const valid: Record<FieldKey, boolean> = {
    vertical: !!vertical, company_name: form.company_name.trim().length >= 2, full_name: form.full_name.trim().length >= 2,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()), password: form.password.length >= 10,
  };
  const err = (k: FieldKey) => (touched[k] && !valid[k] ? MESSAGES[k] : undefined);
  const blur = (k: FieldKey) => () => { if (form[k as keyof typeof form]) setTouched((t) => ({ ...t, [k]: true })); };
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
    const c = q.get("code") ?? q.get("parrain");
    if (c) { setCode(c.toUpperCase()); checkCode(c); }
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const wrong = (Object.keys(valid) as FieldKey[]).find((k) => !valid[k]);
    if (wrong) {
      setTouched({ vertical: true, company_name: true, full_name: true, email: true, password: true });
      formRef.current?.querySelector<HTMLElement>(`[data-field="${wrong}"]`)?.focus();
      return;
    }
    if (!acceptTerms) { setError("Cochez la case pour accepter les conditions, puis créez votre espace."); return; }
    setLoading(true);
    try {
      await api("/auth/signup", { method: "POST", body: { ...form, vertical, accept_terms: acceptTerms, reseller_code: code.trim() || null } });
      router.push("/app?bienvenue=1");
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  }
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const chosen = VERTICALS.find((v) => v.code === vertical);
  return (
    <AuthShell title="Créez votre page de réservation" intro="Comptez deux minutes ici. Tout reste modifiable ensuite."
      action={<>Déjà inscrit ? <Link className="link" href="/connexion">Se connecter</Link></>}
      aside={<>
        <p className="t-h3">14 jours pour vous faire une idée</p>
        <ul className="mt-5 divide-y divide-ink/20 border-y border-ink/20">
          {["Aucune carte bancaire demandée", "Une page prête, avec les questions de votre métier", "Votre page, votre agenda et vos rappels, pour toute l'équipe", "Rien à résilier si vous n'allez pas plus loin"].map((t) => (
            <li key={t} className="flex gap-3 py-3.5"><Check aria-hidden className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={2.25} />{t}</li>
          ))}
        </ul>
        <p className="mt-5">Besoin d&apos;un coup de main ? <Link href="/contact" className="font-medium underline decoration-2 underline-offset-4">Un conseiller vous rappelle</Link></p>
      </>}>
      <form ref={formRef} onSubmit={submit} noValidate className="space-y-6">
        <fieldset aria-describedby="aide-activite">
          <legend className="mb-2.5 text-sm font-medium text-ink">Votre activité</legend>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {VERTICALS.map((v, i) => (
              <button type="button" key={v.code} data-field={i === 0 ? "vertical" : undefined} onClick={() => setVertical(v.code)} aria-pressed={vertical === v.code}
                className={cx("inline-flex min-h-12 items-center gap-2 rounded-control border px-3 py-2 text-left text-[15px] font-medium leading-tight sm:min-h-11 sm:px-3.5 transition-colors",
                  vertical === v.code ? "border-ink bg-ink text-white" : err("vertical") ? "border-danger text-ink" : "border-line-strong text-ink hover:border-ink")}>
                <v.Icon aria-hidden className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />{v.label}
              </button>
            ))}
          </div>
          <p id="aide-activite" aria-live="polite" className={cx("mt-2.5 text-sm", err("vertical") ? "font-medium text-danger" : "text-ink-muted")}>{err("vertical") ?? chosen?.hint ?? "Elle détermine les questions posées à vos clients."}</p>
        </fieldset>
        <Field label="Nom de l'entreprise" error={err("company_name")}><Input data-field="company_name" required invalid={!!err("company_name")} value={form.company_name} onChange={set("company_name")} onBlur={blur("company_name")} autoComplete="organization" /></Field>
        <Field label="Votre nom" error={err("full_name")}><Input data-field="full_name" required invalid={!!err("full_name")} value={form.full_name} onChange={set("full_name")} onBlur={blur("full_name")} autoComplete="name" /></Field>
        <Field label="Email professionnel" error={err("email")} hint="Vos nouvelles demandes arrivent à cette adresse."><Input data-field="email" required type="email" inputMode="email" invalid={!!err("email")} value={form.email} onChange={set("email")} onBlur={blur("email")} autoComplete="email" /></Field>
        <Field label="Mot de passe" error={err("password")} hint={valid.password ? "C'est bon, la longueur suffit." : `10 caractères minimum${form.password ? `, encore ${10 - form.password.length}` : ""}.`}>
          <PasswordInput data-field="password" required invalid={!!err("password")} value={form.password} onChange={set("password")} onBlur={blur("password")} autoComplete="new-password" /></Field>
        <details open={!!code || undefined} className="border-y border-line">
          <summary className="flex items-center justify-between gap-4 py-3.5 text-[15px] font-medium text-ink">J&apos;ai un code vendeur ou de parrainage<span aria-hidden className="plus text-ink-muted" /></summary>
          <div className="pb-5">
            <Field label="Code" hint="Donné par un commercial Veanio, ou par un professionnel qui vous recommande Veanio.">
              <Input value={code} maxLength={24} autoCapitalize="characters" autoComplete="off" placeholder="Ex. KADER35"
                onChange={(e) => { setCode(e.target.value.toUpperCase()); setCodeCheck(null); }} onBlur={(e) => checkCode(e.target.value)} />
            </Field>
            {codeCheck && (codeCheck.valid
              ? <p role="status" className="mt-2 text-sm font-medium text-success">{codeCheck.seller ? `Code reconnu : vous serez accompagné par ${codeCheck.seller}.` : `Code de parrainage de ${codeCheck.sponsor} : bienvenue !`}</p>
              : <p role="alert" className="mt-2 text-sm font-medium text-danger">Code inconnu : vérifiez-le ou laissez le champ vide.</p>)}
          </div>
        </details>
        <Checkbox required checked={acceptTerms} onChange={(e) => { setAcceptTerms(e.target.checked); setError(""); }}
          label={<>J&apos;accepte les <Link className="underline underline-offset-2" href="/legal/cgv" target="_blank">conditions générales de vente</Link>, les <Link className="underline underline-offset-2" href="/legal/cgu" target="_blank">conditions d&apos;utilisation</Link> et le <Link className="underline underline-offset-2" href="/legal/sous-traitance" target="_blank">contrat de sous-traitance des données</Link>.</>} />
        {error && <Alert>{error}</Alert>}
        <Button type="submit" loading={loading} size="lg" className="w-full">Créer mon espace</Button>
      </form>
    </AuthShell>
  );
}
