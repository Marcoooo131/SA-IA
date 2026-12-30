"use client";
import { CalendarCheck, MapPin, MessageSquare } from "lucide-react";
import { useState } from "react";
import { Alert, Button, Checkbox, Field, Input, Select, Textarea, cx } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { TRADES } from "@/lib/directory";
import { DEMO, withBase } from "@/lib/routes";

type Tab = "booking" | "request" | "nearby";
const SALONS = new Set(["coiffure", "ongles", "menage", "garde_enfants", "creche", "pet_sitting", "bien_etre", "coaching", "sport", "immobilier"]);
const brandCheck = { "--check": "var(--brand)" } as React.CSSProperties;

/** Sous le parcours de réservation : retrouver un rendez-vous déjà pris, ou envoyer une demande SAV / autre. */
export function PublicHelp({ slug, tenantName, vertical, timezone, directory }: {
  slug: string; tenantName: string; vertical: string; timezone: string; directory?: { postal_code: string | null; city: string | null; alternatives?: boolean } | null;
}) {
  const [open, setOpen] = useState<Tab | null>(null);
  const tab = (t: Tab, Icon: typeof CalendarCheck, title: string, text: string) => (
    <button type="button" aria-expanded={open === t} onClick={() => setOpen(open === t ? null : t)}
      className={cx("flex flex-1 items-start gap-3 rounded-card border bg-surface p-4 text-left transition-colors",
        open === t ? "border-[var(--brand)]" : "border-line hover:border-ink/40")}>
      <Icon aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-[var(--brand)]" strokeWidth={1.75} />
      <span><span className="block font-semibold text-ink">{title}</span><span className="block text-sm text-ink-muted">{text}</span></span>
    </button>
  );
  return (
    <section aria-label="Autres demandes" className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row">
        {tab("booking", CalendarCheck, "Déplacer ou annuler", "Retrouvez un rendez-vous déjà pris.")}
        {tab("request", MessageSquare, SALONS.has(vertical) ? "Une question, une réclamation" : "SAV ou autre demande",
          SALONS.has(vertical) ? "Écrivez-nous, nous vous répondons." : "Après-vente, question, demande particulière.")}
      </div>
      {directory?.alternatives && (
        <div className="flex">
          {tab("nearby", MapPin, "Pas de créneau qui vous convient ?", `Trouvez un autre ${(TRADES.find((t) => t.key === vertical)?.label ?? "professionnel").toLowerCase()} disponible près de chez vous.`)}
        </div>
      )}
      {open === "nearby" && directory?.alternatives && <Nearby slug={slug} vertical={vertical} postal={directory.postal_code ?? directory.city ?? ""} />}
      {open === "booking" && <FindBooking slug={slug} timezone={timezone} />}
      {open === "request" && <RequestForm slug={slug} tenantName={tenantName} vertical={vertical} />}
    </section>
  );
}

type DemoLink = { starts_at: string; service_name: string; manage_url: string };

function FindBooking({ slug, timezone }: { slug: string; timezone: string }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ demo_links?: DemoLink[] } | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try { setDone(await api<{ demo_links?: DemoLink[] }>(`/public/${encodeURIComponent(slug)}/manage/lookup`, { method: "POST", body: { email } })); }
    catch (err) { setError(errorMessage(err)); }
    setBusy(false);
  }
  if (done) {
    if (done.demo_links) {
      return (
        <div className="rounded-card border border-line bg-surface p-4 text-sm">
          {done.demo_links.length ? (
            <>
              <p className="mb-2 text-ink-muted">Démonstration : en vrai, ces liens sont envoyés par email.</p>
              <ul className="space-y-2">{done.demo_links.map((l) => (
                <li key={l.manage_url}><a className="font-medium underline" href={l.manage_url}>{fmtDateTime(l.starts_at, timezone)} · {l.service_name}</a></li>
              ))}</ul>
            </>
          ) : <p className="text-ink-muted">Aucun rendez-vous à venir pour cette adresse.</p>}
        </div>
      );
    }
    return (
      <Alert kind="success" title="Vérifiez votre boîte mail">
        Si un rendez-vous à venir correspond à <strong>{email}</strong>, vous allez recevoir un email avec un lien pour le déplacer ou l&apos;annuler.
        Pensez à regarder dans les courriers indésirables.
      </Alert>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-3 rounded-card border border-line bg-surface p-4">
      <p className="text-sm text-ink-muted">Indiquez l&apos;email utilisé lors de la réservation : nous vous envoyons le lien pour déplacer ou annuler votre rendez-vous.</p>
      <Field label="Votre email"><Input type="email" required maxLength={254} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      {error && <Alert>{error}</Alert>}
      <Button type="submit" variant="brand" loading={busy}>Recevoir le lien</Button>
    </form>
  );
}

function RequestForm({ slug, tenantName, vertical }: { slug: string; tenantName: string; vertical: string }) {
  const salon = SALONS.has(vertical);
  const [f, setF] = useState({ kind: salon ? "question" : "sav", name: "", email: "", phone: "", message: "", accept_privacy: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.email.trim() && !f.phone.trim()) { setError("Indiquez un email ou un téléphone pour être recontacté."); return; }
    setBusy(true); setError("");
    try {
      await api(`/public/${encodeURIComponent(slug)}/requests`, { method: "POST", body: { ...f, email: f.email.trim() || null } });
      setSent(true);
    } catch (err) { setError(errorMessage(err)); }
    setBusy(false);
  }
  if (sent) return <Alert kind="success" title="Demande envoyée">{tenantName} a bien reçu votre message et revient vers vous rapidement.</Alert>;
  return (
    <form onSubmit={submit} className="space-y-3 rounded-card border border-line bg-surface p-4">
      <Field label="Votre demande concerne">
        <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
          <option value="sav">{salon ? "Une réclamation sur une prestation" : "Un SAV / après-vente"}</option>
          <option value="question">Une question</option>
          <option value="autre">Autre chose</option>
        </Select>
      </Field>
      <Field label="Nom et prénom"><Input required maxLength={120} autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Email" optional><Input type="email" maxLength={254} autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Téléphone" optional><Input type="tel" maxLength={30} autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      </div>
      <Field label="Votre message" hint={salon ? undefined : "Précisez si possible la date de l'intervention et le problème constaté."}>
        <Textarea required maxLength={2000} rows={4} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />
      </Field>
      <Checkbox style={brandCheck} required checked={f.accept_privacy} onChange={(e) => setF({ ...f, accept_privacy: e.target.checked })}
        label={<>J&apos;accepte que {tenantName} utilise ces informations pour traiter ma demande et me recontacter. Elles ne sont ni revendues ni partagées.</>} />
      {error && <Alert>{error}</Alert>}
      <Button type="submit" variant="brand" loading={busy}>Envoyer ma demande</Button>
    </form>
  );
}

/** Renvoie vers l'annuaire : professionnels du même métier, disponibles cette semaine, près du code postal saisi. */
function Nearby({ slug, vertical, postal }: { slug: string; vertical: string; postal: string }) {
  return (
    <form method="get" action={DEMO ? withBase("/trouver/") : "/trouver"} className="space-y-3 rounded-card border border-line bg-surface p-4">
      <input type="hidden" name="metier" value={TRADES.some((t) => t.key === vertical) ? vertical : ""} />
      <input type="hidden" name="dispo" value="7j" />
      <input type="hidden" name="exclure" value={slug} />
      <Field label="Votre code postal ou votre ville"><Input name="ville" required maxLength={80} defaultValue={postal} autoComplete="postal-code" /></Field>
      <Button type="submit" variant="brand">Voir les disponibilités à proximité</Button>
    </form>
  );
}
