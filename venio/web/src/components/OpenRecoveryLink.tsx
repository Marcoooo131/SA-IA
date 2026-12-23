"use client";
import { CalendarCheck, CalendarPlus, Hammer, PhoneCall } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, Button, Field, Input, LogoMark, Spinner, Textarea } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

/** Renvoi du lien de gestion par email (même service que sur la page de réservation). */
function FindBookingInline({ slug }: { slug: string }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState("");
  const [links, setLinks] = useState<{ manage_url: string; starts_at: string; service_name: string }[] | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("busy"); setError("");
    try {
      const r = await api<{ demo_links?: { manage_url: string; starts_at: string; service_name: string }[] }>(
        `/public/${encodeURIComponent(slug)}/manage/lookup`, { method: "POST", body: { email } });
      setLinks(r.demo_links ?? null); setState("sent");
    } catch (err) { setError(errorMessage(err)); setState("idle"); }
  }
  if (state === "sent") {
    if (links) return links.length
      ? <ul className="space-y-1 text-sm">{links.map((l) => <li key={l.manage_url}><a className="underline" href={l.manage_url}>{l.service_name} · {new Date(l.starts_at).toLocaleString("fr-FR")}</a></li>)}</ul>
      : <Alert kind="info">Aucun rendez-vous à venir pour cette adresse.</Alert>;
    return <Alert kind="success">Si un rendez-vous à venir correspond à cette adresse, le lien vient de vous être envoyé par email.</Alert>;
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label="Email utilisé lors de la réservation"><Input type="email" required maxLength={254} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      {error && <Alert>{error}</Alert>}
      <Button type="submit" loading={state === "busy"} className="w-full">Recevoir le lien</Button>
    </form>
  );
}

type Link = { slug: string; ref: string; name: string; vertical?: string };

// Salons : le client vient pour une prestation, pas pour un projet ou un devis.
const SALONS = new Set(["coiffure", "ongles", "menage", "garde_enfants", "creche", "pet_sitting", "bien_etre", "coaching", "sport"]);
type View = "choose" | "existing" | "callback" | "sent";

/**
 * Page ouverte par le lien du SMS après un appel manqué. Avant d'envoyer vers la réservation, l'appelant dit ce qu'il
 * voulait : un SMS de réservation n'est pas adapté à tous les appels (filtrage des appels, niveau 1, document 08).
 */
export function OpenRecoveryLink({ code }: { code: string }) {
  const [link, setLink] = useState<Link | null>(null);
  const [view, setView] = useState<View>("choose");
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Link>(`/public/links/${encodeURIComponent(code)}`).then(setLink).catch((e) => setError(errorMessage(e)));
  }, [code]);

  const intent = (i: "new" | "existing" | "callback") => api(`/public/links/${encodeURIComponent(code)}/intent`, { method: "POST", body: { intent: i } }).catch(() => {});
  const book = async () => {
    if (!link) return;
    setBusy(true);
    await intent("new");
    window.location.replace(`/r/${encodeURIComponent(link.slug)}?mc=${encodeURIComponent(link.ref)}`);
  };
  async function sendCallback(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try { await api(`/public/links/${encodeURIComponent(code)}/callback`, { method: "POST", body: { name, note: note || null } }); setView("sent"); }
    catch (err) { setError(errorMessage(err)); }
    setBusy(false);
  }

  if (!link) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-5 text-center">
        <LogoMark className="h-10 w-10" />
        {error ? <Alert>{error}</Alert> : <Spinner label="Chargement…" />}
      </main>
    );
  }

  const Choice = ({ Icon, title, text, onClick }: { Icon: typeof Hammer; title: string; text: string; onClick: () => void }) => (
    <button type="button" onClick={onClick} disabled={busy}
      className="flex w-full items-start gap-4 rounded-card bg-surface shadow-card p-4 text-left transition-colors hover:border-ink/40 disabled:opacity-60">
      <Icon aria-hidden className="mt-0.5 h-6 w-6 shrink-0 text-ink" strokeWidth={1.5} />
      <span><span className="block font-semibold text-ink">{title}</span><span className="mt-0.5 block text-sm text-ink-muted">{text}</span></span>
    </button>
  );

  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 py-10">
      <p className="text-sm text-ink-muted">{link.name}</p>
      {view === "choose" && (
        <>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">Merci pour votre appel</h1>
          <p className="mt-2 text-ink-muted">Nous n&apos;avons pas pu répondre. Votre appel concernait :</p>
          <div className="mt-6 space-y-3">
            {SALONS.has(link.vertical ?? "")
              ? <Choice Icon={CalendarPlus} title="Prendre un rendez-vous" text="Choisissez votre prestation et votre créneau." onClick={book} />
              : <Choice Icon={Hammer} title="Un nouveau projet ou un devis" text="Décrivez votre besoin et choisissez un créneau." onClick={book} />}
            <Choice Icon={CalendarCheck} title="Un rendez-vous déjà pris" text="Pour le déplacer ou l'annuler." onClick={() => { intent("existing"); setView("existing"); }} />
            <Choice Icon={PhoneCall} title="Autre chose" text="Laissez votre prénom : nous vous rappelons." onClick={() => { intent("callback"); setView("callback"); }} />
          </div>
        </>
      )}
      {view === "existing" && (
        <div className="mt-4 space-y-4">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Votre rendez-vous</h1>
          <p className="text-ink">Pour le déplacer ou l&apos;annuler, utilisez le lien « Reporter ou annuler » de l&apos;email de confirmation, ou recevez-le de nouveau :</p>
          <FindBookingInline slug={link.slug} />
          <Button variant="secondary" onClick={() => setView("callback")}>Je préfère être rappelé</Button>
        </div>
      )}
      {view === "callback" && (
        <form onSubmit={sendCallback} className="mt-4 space-y-4">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Être rappelé</h1>
          <p className="text-ink-muted">{link.name} vous rappelle au numéro depuis lequel vous avez appelé.</p>
          <Field label="Votre prénom"><Input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" /></Field>
          <Field label="Motif de votre appel" optional><Textarea maxLength={300} rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          {error && <Alert>{error}</Alert>}
          <Button type="submit" loading={busy} size="lg" className="w-full">Demander à être rappelé</Button>
          <button type="button" className="w-full text-sm text-ink-muted underline underline-offset-2" onClick={() => setView("choose")}>Retour</button>
        </form>
      )}
      {view === "sent" && (
        <div className="mt-4"><Alert kind="success" title="C'est noté">{link.name} a bien reçu votre demande et vous rappelle dès que possible.</Alert></div>
      )}
      <p className="mt-10 text-xs text-ink-subtle">Vos informations sont transmises uniquement à {link.name}.</p>
    </main>
  );
}
