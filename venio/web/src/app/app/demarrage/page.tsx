"use client";
// Juste après l'inscription : cinq écrans, une seule action par écran. Reprenable, et chaque étape peut attendre.
import { ArrowLeft, Check, Copy, MessageCircle, MessageSquareText, PhoneCall, QrCode } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useMe } from "@/components/AppShell";
import { WeekEditor, type Rule } from "@/components/hr/parts";
import { ThreadLoader } from "@/components/motion";
import { PriceInput } from "@/components/SettingsFields";
import { PRESETS, describeWeek, sameWeek } from "@/components/setup/hours";
import { Alert, Button, Checkbox, Field, Input, Logo, buttonClass, cx, useToast } from "@/components/ui";
import { PAYS } from "@/langues/langue";
import { api, errorMessage } from "@/lib/api";
import { startCalm } from "@/lib/depart";
import { durationLabel } from "@/lib/format";
import { calm } from "@/lib/motion";
import { DEMO, publicPagePath, withBase } from "@/lib/routes";

type State = { flow: string | null; seen: string[]; test_number: string | null; test_sms?: boolean };
type Service = { id: string; name: string; duration_min: number; price_cents: number | null; is_active: boolean; [k: string]: unknown };
type Resource = { id: string; name: string; is_active: boolean; rules: Rule[] };

const STEPS = ["page", "appels", "prestations", "horaires", "partage"] as const;
type Step = (typeof STEPS)[number];
const TITLES: Record<Step, [string, string]> = {
  page: ["Votre page est prête", "Elle est déjà en ligne, avec des prestations de votre métier. Tout se modifie."],
  appels: ["Quand vous ne pouvez pas répondre", "Voici le message que votre client reçoit après un appel manqué."],
  prestations: ["Que proposez-vous ?", "Gardez vos prestations, décochez les autres. La durée et le prix se corrigent ici."],
  horaires: ["Quand travaillez-vous ?", "Vos clients ne pourront réserver que sur ces heures."],
  partage: ["Envoyez votre lien", "Commencez par un client que vous connaissez : vous verrez sa réservation arriver dans votre agenda."],
};
const phone = (n: string) => (/^\+33\d{9}$/.test(n) ? `0${n.slice(3)}`.replace(/(\d{2})(?=\d)/g, "$1\u00a0") : n);

export default function SetupPage() {
  const me = useMe(), router = useRouter();
  const [state, setState] = useState<State | null>(null);
  const [step, setStep] = useState<Step>("page");
  const [way, setWay] = useState<"next" | "back">("next");
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null), moved = useRef(false);
  const allowed = !DEMO && (me.role === "owner" || me.role === "admin");

  useEffect(() => {
    if (!allowed) { router.replace("/app"); return; }
    startCalm();
    api<State>("/onboarding").then((s) => {
      const asked = new URLSearchParams(window.location.search).get("etape") as Step | null;
      setStep(asked && STEPS.includes(asked) ? asked : STEPS.find((k) => !s.seen.includes(k)) ?? "partage");
      setState(s);
    }).catch((e) => setError(errorMessage(e)));
  }, [allowed, router]);
  // Au changement d'écran, le lecteur d'écran et le clavier repartent du titre.
  useEffect(() => { if (moved.current) heading.current?.focus({ preventScroll: true }); }, [step]);

  const index = STEPS.indexOf(step);
  const go = (n: number) => { moved.current = true; setWay(n < index ? "back" : "next"); setError(""); setStep(STEPS[n]); window.scrollTo({ top: 0 }); };
  const mark = useCallback((body: object) => api("/onboarding", { method: "POST", body }).catch(() => {}), []);
  /** Étape validée : on la note, puis on avance. */
  const done = async () => { void mark({ seen: step }); if (index < STEPS.length - 1) go(index + 1); };
  const leave = async (finished: boolean) => { if (finished) await mark({ flow: "fait" }); router.push("/app"); };

  if (error && !state) return <div className="mx-auto max-w-md p-6"><Alert>{error}</Alert></div>;
  if (!state) return <ThreadLoader className="min-h-dvh" label="Votre espace arrive…" />;
  const [title, intro] = TITLES[step];
  const props = { onDone: done, me: { name: me.tenant.name, slug: me.tenant.slug, url: me.public_url } };
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-5 pb-10 pt-6">
      <header className="flex items-center justify-between gap-3">
        <Logo className="text-lg" />
        <button type="button" onClick={() => leave(false)} className="press min-h-11 text-sm text-ink-muted underline underline-offset-2 hover:text-ink">Continuer plus tard</button>
      </header>
      <div className="mt-6">
        <div className="flex gap-1.5" role="progressbar" aria-label="Installation" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={index + 1} aria-valuetext={`Étape ${index + 1} sur ${STEPS.length}`}>{STEPS.map((k, i) => <span key={k} className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken"><span className="block h-full origin-left rounded-full bg-signal transition-transform duration-500 ease-out-soft" style={{ transform: `scaleX(${i <= index ? 1 : 0})` }} /></span>)}</div>
        <p className="mt-2 flex min-h-11 items-center gap-1 text-sm text-ink-muted">{index > 0 && <button type="button" aria-label="Étape précédente" onClick={() => go(index - 1)} className="press -ml-3 grid h-11 w-11 place-items-center rounded-control hover:text-ink"><ArrowLeft aria-hidden className="h-4 w-4" /></button>}Étape {index + 1} sur {STEPS.length}</p>
      </div>
      <main key={step} className={cx("mt-2 flex flex-1 flex-col", way === "back" ? "step-back" : "step-next")}>
        <h1 ref={heading} tabIndex={-1} className="font-display text-4xl font-semibold leading-tight tracking-tight outline-none">{title}</h1>
        <p className="mt-2 text-ink-muted">{intro}</p>
        <div className="mt-6 flex flex-1 flex-col">
          {step === "page" && <PageStep {...props} />}
          {step === "appels" && <CallStep {...props} number={state.test_number} canSend={!!state.test_sms} onSent={() => setState((s) => s && { ...s, test_sms: false })} />}
          {step === "prestations" && <ServicesStep {...props} />}
          {step === "horaires" && <HoursStep {...props} />}
          {step === "partage" && <ShareStep {...props} onShared={() => mark({ seen: "partage" })} onEnd={() => leave(true)} />}
        </div>
      </main>
    </div>
  );
}

type Props = { onDone: () => void | Promise<void>; me: { name: string; slug: string; url: string } };
/** L'action de l'écran, toujours au même endroit ; en dessous, au plus un lien discret. */
const Foot = ({ children }: { children: ReactNode }) => <div className="sticky bottom-0 -mx-5 mt-auto space-y-1 bg-gradient-to-t from-paper via-paper to-transparent px-5 pb-4 pt-8 text-center">{children}</div>;
const quiet = "press inline-flex min-h-11 items-center text-sm text-ink-muted underline underline-offset-2 hover:text-ink";

function PageStep({ onDone, me }: Props) {
  const src = withBase(publicPagePath(me.slug));
  return (
    <>
      <div className="mx-auto h-[430px] w-[270px] overflow-hidden rounded-[2rem] border-[8px] border-ink bg-surface shadow-float">
        <iframe title="Aperçu de votre page" src={src} tabIndex={-1} className="pointer-events-none h-[636px] w-[390px] origin-top-left border-0" style={{ transform: "scale(0.6513)" }} />
      </div>
      <p className="mt-3 text-center"><a href={src} target="_blank" rel="noreferrer" className={quiet}>Ouvrir ma page</a></p>
      <Foot><Button size="lg" className="w-full" onClick={onDone}>Voir ce que reçoit mon client</Button></Foot>
    </>
  );
}

function CallStep({ onDone, me, number, canSend, onSent }: Props & { number: string | null; canSend: boolean; onSent: () => void }) {
  const [mobile, setMobile] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try { setSentTo((await api<{ to: string }>("/onboarding/sms", { method: "POST", body: { phone: mobile } })).to); onSent(); } catch (x) { setError(errorMessage(x)); }
    setBusy(false);
  };
  const ask = canSend && !sentTo;
  const [text, setText] = useState<string | null>(null);
  useEffect(() => { api<{ preview: { text: string } }>("/missed-calls/settings").then((r) => setText(r.preview.text)).catch(() => setText("")); }, []);
  return (
    <>
      <figure className="night-panel rounded-frame p-5 text-white shadow-float">
        <figcaption className="flex items-center gap-2 text-sm text-white/75"><MessageSquareText aria-hidden className="h-4 w-4" />SMS de {me.name}</figcaption>
        <p className="mt-3 min-h-24 max-w-[34ch] whitespace-pre-line break-words rounded-[1.25rem] rounded-bl-md bg-white px-4 py-3 text-ink">{text === null ? "…" : text || "Le message n'a pas pu être chargé. Vous le retrouverez dans Paramètres, Appels manqués."}</p>
        <p className="mt-3 text-sm text-white/75">Exemple : rien n&apos;est envoyé.</p>
      </figure>
      {sentTo ? <Alert kind="success" title="Regardez votre téléphone" className="mt-4">Le SMS part vers le {sentTo}. Ouvrez son lien : c&apos;est votre page, comme la verra votre client.</Alert> : null}
      {ask ? (
        <form id="sms-essai" onSubmit={send} className="mt-4 rounded-card bg-surface p-5 shadow-card">
          <Field label="Votre mobile" error={error || undefined} hint="Pour cet essai seulement : nous ne gardons pas votre numéro."><Input required invalid={!!error} type="tel" autoComplete="tel" inputMode="tel" placeholder="06 12 34 56 78" value={mobile} onChange={(e) => setMobile(e.target.value)} /></Field>
        </form>
      ) : null}
      {number && !canSend && !sentTo ? (
        <div className="mt-4 rounded-card bg-surface p-5 shadow-card">
          <p className="font-semibold">Recevez-le pour de vrai</p>
          <p className="mt-1 text-sm text-ink-muted">Appelez notre salon de démonstration depuis votre mobile. Personne ne décroche, et vous recevez le SMS juste après.</p>
          <a href={`tel:${number}`} className={buttonClass("secondary", "lg", "mt-4 w-full gap-2")}><PhoneCall aria-hidden className="h-4 w-4" />Appeler le {phone(number)}</a>
        </div>
      ) : null}
      <ul className="mt-4 space-y-2 text-sm text-ink-muted">
        <li><strong className="font-semibold text-ink">Vous gardez votre numéro.</strong> Vos clients ne changent rien.</li>
        <li><strong className="font-semibold text-ink">Sur Android,</strong> l&apos;envoi automatique marche dès l&apos;essai, avec l&apos;application Veanio et votre forfait SMS.</li>
        {PAYS === "FR" && <li><strong className="font-semibold text-ink">Sur tous les téléphones,</strong> il passe par un numéro Veanio, inclus dans l&apos;abonnement.</li>}
      </ul>
      {ask ? <Foot><Button type="submit" form="sms-essai" size="lg" className="w-full" loading={busy}>Recevoir ce SMS pour de vrai</Button><button type="button" onClick={onDone} className={quiet}>Continuer sans essayer</button></Foot>
        : <Foot><Button size="lg" className="w-full" onClick={onDone}>J&apos;ai compris, continuer</Button><Link href="/app/parametres?onglet=appels" className={quiet}>Le régler maintenant</Link></Foot>}
    </>
  );
}

function ServicesStep({ onDone }: Props) {
  const [rows, setRows] = useState<Service[] | null>(null);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { api<Service[]>("/settings/services").then(setRows).catch((e) => setError(errorMessage(e))); }, []);
  const set = (id: string, patch: Partial<Service>) => { setRows((r) => r!.map((s) => (s.id === id ? { ...s, ...patch } : s))); setTouched((t) => new Set(t).add(id)); };
  const save = async () => {
    if (!rows!.some((s) => s.is_active)) { setError("Gardez au moins une prestation : sans elle, personne ne peut réserver."); return; }
    setBusy(true); setError("");
    try {
      for (const s of rows!.filter((x) => touched.has(x.id))) await api(`/settings/services/${s.id}`, { method: "PUT", body: s });
      await onDone();
    } catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  if (!rows) return error ? <Alert>{error}</Alert> : <ThreadLoader label="Vos prestations…" />;
  return (
    <>
      <ul className="space-y-2.5">{rows.map((s) => (
        <li key={s.id} className={cx("rounded-card bg-surface p-4 shadow-card transition-opacity", !s.is_active && "bg-sunken/60 shadow-none")}>
          <Checkbox checked={s.is_active} onChange={(e) => set(s.id, { is_active: e.target.checked })} className="min-h-6 text-base" label={<span className={cx("font-medium", !s.is_active && "text-ink-muted line-through")}>{s.name}</span>} />
          {s.is_active && <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="text-sm text-ink-muted">Durée (min)<Input type="number" inputMode="numeric" min={5} max={600} step={5} aria-label={`${s.name}, durée en minutes`} className="mt-1" value={s.duration_min} onChange={(e) => set(s.id, { duration_min: Number(e.target.value) })} /></label>
            <label className="text-sm text-ink-muted">Prix (€)<span className="mt-1 block"><PriceInput cents={s.price_cents} onChange={(c) => set(s.id, { price_cents: c })} /></span></label>
          </div>}
          {!s.is_active && <p className="ml-8 text-sm text-ink-muted">Masquée ({durationLabel(s.duration_min)})</p>}
        </li>))}</ul>
      {rows.some((s) => s.is_active && s.price_cents == null) && <p className="mt-4 text-sm text-ink-muted">Avec un prix, vos clients savent à quoi s'attendre, et Veanio peut faire vos totaux. Vous pouvez aussi l'ajouter plus tard.</p>}
      <Foot>{error && <Alert className="mb-2 text-left">{error}</Alert>}<Button size="lg" className="w-full" loading={busy} onClick={save}>Ce sont mes prestations</Button><Link href="/app/parametres?onglet=prestations" className={quiet}>En ajouter une autre</Link></Foot>
    </>
  );
}

function HoursStep({ onDone }: Props) {
  const [people, setPeople] = useState<Resource[] | null>(null);
  const [pick, setPick] = useState("actuels");
  const [own, setOwn] = useState<Rule[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { api<Resource[]>("/settings/resources").then((r) => { const on = r.filter((x) => x.is_active); setPeople(on); setOwn(on[0]?.rules ?? []); if (!on[0]?.rules.length) setPick(PRESETS[0].key); }).catch((e) => setError(errorMessage(e))); }, []);
  // Les réglages jour par jour s'ouvrent sous la liste : on les amène à l'écran.
  const editor = useRef<HTMLDivElement>(null);
  useEffect(() => { if (pick === "perso") editor.current?.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" }); }, [pick]);
  if (!people) return error ? <Alert>{error}</Alert> : <ThreadLoader label="Vos horaires…" />;
  const now = people[0]?.rules ?? [];
  const options = [...(now.length ? [{ key: "actuels", rules: now }] : []), ...PRESETS.filter((p) => !sameWeek(p.rules, now))];
  const save = async () => {
    const rules = pick === "perso" ? own : options.find((o) => o.key === pick)!.rules;
    if (!rules.length) { setError("Ajoutez au moins une plage : sans horaire, personne ne peut réserver."); return; }
    setBusy(true); setError("");
    try {
      if (pick !== "actuels") for (const p of people) await api(`/settings/resources/${p.id}/availability`, { method: "PUT", body: { rules } });
      await onDone();
    } catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  const card = (on: boolean) => cx("press-soft flex w-full items-center gap-3 rounded-card bg-surface p-4 text-left shadow-card", on && "ring-2 ring-ink");
  const dot = (on: boolean) => <span aria-hidden className={cx("grid h-6 w-6 shrink-0 place-items-center rounded-full border", on ? "border-ink bg-ink text-white" : "border-line-strong")}>{on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>;
  return (
    <>
      <div className="space-y-2.5" role="radiogroup" aria-label="Vos horaires">
        {options.map((o) => (
          <button type="button" key={o.key} role="radio" aria-checked={pick === o.key} onClick={() => setPick(o.key)} className={card(pick === o.key)}>
            <span className="min-w-0 flex-1">{o.key === "actuels" && <span className="mb-1 block text-sm text-ink-muted">Proposés pour votre métier</span>}{describeWeek(o.rules).map((g) => <span key={g.days} className="block"><span className="font-medium">{g.days}</span><span className="block text-sm text-ink-muted">{g.slots}</span></span>)}</span>{dot(pick === o.key)}
          </button>))}
        <button type="button" role="radio" aria-checked={pick === "perso"} onClick={() => setPick("perso")} className={card(pick === "perso")}><span className="flex-1 font-medium">Choisir mes heures jour par jour</span>{dot(pick === "perso")}</button>
      </div>
      {pick === "perso" && <div ref={editor} className="mt-4 scroll-mt-4 rounded-card bg-surface p-4 shadow-card"><WeekEditor rules={own} onChange={setOwn} /></div>}
      <Foot>{error && <Alert className="mb-2 text-left">{error}</Alert>}<Button size="lg" className="w-full" loading={busy} onClick={save}>Garder ces horaires</Button></Foot>
    </>
  );
}

function ShareStep({ me, onShared, onEnd }: Props & { onShared: () => void; onEnd: () => void }) {
  const toast = useToast(), [sent, setSent] = useState(false);
  const text = `Bonjour, vous pouvez maintenant prendre rendez-vous en ligne avec ${me.name} : ${me.url}`;
  const shared = () => { setSent(true); onShared(); };
  const copy = async () => { try { await navigator.clipboard.writeText(me.url); toast("Lien copié"); shared(); } catch { toast("Copie impossible : appuyez longuement sur le lien"); } };
  const row = "press-soft flex min-h-14 w-full items-center gap-3 rounded-card bg-surface px-4 text-left font-medium shadow-card";
  return (
    <>
      <p className="select-all break-all rounded-card bg-sunken px-4 py-3 text-center font-medium">{me.url.replace(/^https?:\/\//, "")}</p>
      <div className="mt-4 space-y-2.5">
        <a href={`sms:?&body=${encodeURIComponent(text)}`} onClick={shared} className={row}><MessageSquareText aria-hidden className="h-5 w-5" strokeWidth={1.75} />Par SMS</a>
        <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" onClick={shared} className={row}><MessageCircle aria-hidden className="h-5 w-5" strokeWidth={1.75} />Par WhatsApp</a>
        <button type="button" onClick={copy} className={row}><Copy aria-hidden className="h-5 w-5" strokeWidth={1.75} />Copier le lien</button>
        <Link href="/app/ma-page?etape=partager" onClick={shared} className={row}><QrCode aria-hidden className="h-5 w-5" strokeWidth={1.75} />QR code, fiche Google et annuaire</Link>
      </div>
      <Foot><Button size="lg" className="w-full" onClick={onEnd}>{sent ? "Terminer" : "Terminer, je l'enverrai plus tard"}</Button></Foot>
    </>
  );
}
