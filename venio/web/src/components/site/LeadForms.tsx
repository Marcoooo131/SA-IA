"use client";

import { MapPin, Phone } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Alert, Button, Checkbox, ChoiceTile, Field, Input, Select, Textarea } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { passage, visitOrigin } from "@/lib/passage";
import { LANGUE } from "@/langues/langue";
import { DEMO } from "@/lib/routes";

/** Champ piège : invisible pour les visiteurs, rempli par les robots. */
export function Honeypot({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
      <label>Site web<input tabIndex={-1} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} /></label>
    </div>
  );
}

const Privacy = ({ checked, onChange, purpose }: { checked: boolean; onChange: (v: boolean) => void; purpose: string }) => (
  <Checkbox required checked={checked} onChange={(e) => onChange(e.target.checked)}
    label={<>J&apos;accepte que Veanio utilise ces informations pour {purpose}. Elles ne sont ni revendues ni partagées
      (<Link className="underline" href="/legal/confidentialite">confidentialité</Link>).</>} />
);

function useSubmit(path: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState(false);
  const [sent, setSent] = useState(false);
  async function send(body: Record<string, unknown>) {
    setBusy(true); setError("");
    // Le bouton dit « Envoyé » un instant, puis le message complet prend sa place.
    let done = false;
    try { await api(path, { method: "POST", body }); done = true; setOk(true); setTimeout(() => setSent(true), 1100); } catch (e) { setError(errorMessage(e)); }
    setBusy(false);
    return done;
  }
  return { busy, ok, error, sent, send, setError };
}

const DemoNote = () => DEMO ? <p className="text-xs text-ink-subtle">Version de démonstration : le formulaire est simulé, rien n&apos;est envoyé.</p> : null;

export function MeetingForm() {
  const [f, setF] = useState({ mode: "telephone" as "telephone" | "physique", name: "", company: "", trade: "", city: "", email: "",
    phone: "", availability: "", message: "", accept_privacy: false, website: "" });
  const s = useSubmit("/leads/meeting");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  if (s.sent) {
    return (
      <Alert kind="success" title="Demande envoyée">
        Merci {f.name.split(" ")[0]} ! Nous vous recontactons sous 24 heures ouvrées
        {f.mode === "physique" ? " pour convenir d'un rendez-vous près de chez vous." : " pour fixer l'heure de l'appel."}
      </Alert>
    );
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); void s.send({ ...f, language: LANGUE, ref: visitOrigin() }).then((ok) => ok && passage("contact")); }} className="relative space-y-4 rounded-frame border border-line bg-surface p-5 md:p-7">
      {/* Au Portugal, personne ne se déplace : l'échange a lieu par téléphone. */}
      {LANGUE === "fr" && <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">Comment préférez-vous échanger ?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <ChoiceTile selected={f.mode === "telephone"} onClick={() => setF({ ...f, mode: "telephone" })}
            icon={<Phone className="h-5 w-5 text-signal-strong" />} title="Par téléphone" description="20 minutes, au créneau qui vous arrange." />
          <ChoiceTile selected={f.mode === "physique"} onClick={() => setF({ ...f, mode: "physique" })}
            icon={<MapPin className="h-5 w-5 text-signal-strong" />} title="En personne" description="Un conseiller se déplace dans votre entreprise ou votre salon." />
        </div>
      </fieldset>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nom et prénom"><Input required maxLength={120} autoComplete="name" value={f.name} onChange={set("name")} /></Field>
        <Field label="Entreprise" optional><Input maxLength={160} autoComplete="organization" value={f.company} onChange={set("company")} /></Field>
        <Field label="Métier" optional><Input maxLength={120} placeholder="Coiffeur, plombier, garagiste…" value={f.trade} onChange={set("trade")} /></Field>
        <Field label="Ville" optional={f.mode === "telephone"}>
          <Input required={f.mode === "physique"} maxLength={120} autoComplete="address-level2" value={f.city} onChange={set("city")} />
        </Field>
        <Field label="Email"><Input required type="email" maxLength={254} autoComplete="email" value={f.email} onChange={set("email")} /></Field>
        <Field label="Téléphone"><Input required type="tel" maxLength={30} autoComplete="tel" value={f.phone} onChange={set("phone")} /></Field>
      </div>
      <Field label="Vos disponibilités" optional hint="Par exemple : mardi ou jeudi matin, après 18 h…">
        <Input maxLength={300} value={f.availability} onChange={set("availability")} />
      </Field>
      <Field label="Votre message" optional>
        <Textarea maxLength={2000} rows={3} placeholder="Nombre d'appels manqués, logiciel actuel, questions…" value={f.message} onChange={set("message")} />
      </Field>
      <Honeypot value={f.website} onChange={(v) => setF({ ...f, website: v })} />
      <Privacy checked={f.accept_privacy} onChange={(v) => setF({ ...f, accept_privacy: v })} purpose="organiser ce rendez-vous et me recontacter" />
      {s.error && <Alert>{s.error}</Alert>}
      <Button type="submit" size="lg" loading={s.busy} done={s.ok && "Envoyé"}>Demander un rendez-vous</Button>
      <DemoNote />
    </form>
  );
}

export function ResellerForm() {
  const [f, setF] = useState({ name: "", email: "", phone: "", city: "", status: "micro", experience: "", accept_privacy: false, website: "" });
  const s = useSubmit("/leads/reseller");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  if (s.sent) {
    return <Alert kind="success" title="Candidature envoyée">Merci ! Nous étudions votre profil et vous appelons sous quelques jours pour en parler.</Alert>;
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); s.send(f); }} className="relative space-y-4 rounded-frame border border-line bg-surface p-5 md:p-7">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nom et prénom"><Input required maxLength={120} autoComplete="name" value={f.name} onChange={set("name")} /></Field>
        <Field label="Secteur géographique" hint="Ville, département ou région"><Input required maxLength={120} value={f.city} onChange={set("city")} /></Field>
        <Field label="Email"><Input required type="email" maxLength={254} autoComplete="email" value={f.email} onChange={set("email")} /></Field>
        <Field label="Téléphone"><Input required type="tel" maxLength={30} autoComplete="tel" value={f.phone} onChange={set("phone")} /></Field>
      </div>
      <Field label="Votre statut">
        <Select value={f.status} onChange={set("status")}>
          <option value="micro">Micro-entrepreneur</option>
          <option value="societe">Société (SASU, EURL…)</option>
          <option value="agent">Agent commercial</option>
          <option value="projet">Pas encore immatriculé</option>
        </Select>
      </Field>
      <Field label="Votre expérience et votre réseau" optional>
        <Textarea maxLength={2000} rows={4} placeholder="Vente terrain, secteurs connus (bâtiment, coiffure, beauté…), nombre de professionnels dans votre réseau…"
          value={f.experience} onChange={set("experience")} />
      </Field>
      <Honeypot value={f.website} onChange={(v) => setF({ ...f, website: v })} />
      <Privacy checked={f.accept_privacy} onChange={(v) => setF({ ...f, accept_privacy: v })} purpose="étudier ma candidature et me recontacter" />
      {s.error && <Alert>{s.error}</Alert>}
      <Button type="submit" size="lg" loading={s.busy} done={s.ok && "Envoyé"}>Envoyer ma candidature</Button>
      <DemoNote />
    </form>
  );
}
