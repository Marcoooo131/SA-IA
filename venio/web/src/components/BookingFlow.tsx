"use client";
import { ArrowLeft, CalendarPlus, Camera, Check, Paperclip } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlowIcon } from "@/lib/icons";
import { Alert, Button, Checkbox, buttonClass, Field, Input, Spinner, Textarea, ThreadProgress, cx } from "@/components/ui";
import { SlotPicker, type SlotsResponse } from "@/components/SlotPicker";
import { ApiError, api, errorMessage } from "@/lib/api";
import { Pic } from "@/components/page/Pic";
import { WaitlistForm } from "@/components/WaitlistForm";
import { OldPrice, PromoTag } from "@/components/Price";
import { ExtraPicker } from "@/components/ExtraPicker";
import { asked, type Extra, names, withExtras } from "@/lib/extras";
import { type Promo, promoText } from "@/lib/promotions";
import { MEETING_LABELS, byCategory, euros, fmtDateTime, serviceLine, type Priced } from "@/lib/format";
import { useBack } from "@/lib/retour";
import { DEMO, withBase } from "@/lib/routes";
import { type Answers, type FlowDefinition, type FlowState, type Step, displayValue } from "@/lib/flow";
import { DrawnCheck } from "@/components/motion";
import { buzz } from "@/lib/motion";

type Hold = { id: string; starts_at: string; ends_at: string; hold_expires_at: string; staff_name?: string | null; extras?: Extra[] } | null;
type Service = Priced & { category?: string | null; key: string; name: string; meeting_type: string; deposit_cents?: number | null; promo?: Promo | null; extras?: Extra[] };
type Payment = { checkout_url: string; amount_cents: number; pending?: boolean };
type Phase = "questions" | "slots" | "details" | "recap" | "done";
type Contact = {
  first_name: string; last_name: string; email: string; phone: string;
  address: { line: string; postal_code: string; city: string };
  accept_privacy: boolean;
};
type Done = { booking: { starts_at: string; ends_at: string; service_name: string; meeting_type: string; staff_name?: string | null; promo?: Promo | null; extras?: string[] }; tenant?: { address?: string | null }; manage_url: string };

const emptyContact: Contact = {
  first_name: "", last_name: "", email: "", phone: "", address: { line: "", postal_code: "", city: "" },
  accept_privacy: false,
};

export function BookingFlow({ slug, tenantName, timezone, services, intro, cancelNoticeMin = 120, smsReminders = false, auto }: {
  slug: string; tenantName: string; timezone: string; services: Service[]; intro?: string; cancelNoticeMin?: number; smsReminders?: boolean; auto?: { reminder: boolean; review: boolean };
}) {
  const storageKey = `venio:${slug}`;
  const [session, setSession] = useState<{ id: string; token: string } | null>(null);
  const [definition, setDefinition] = useState<FlowDefinition | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [state, setState] = useState<FlowState | null>(null);
  const [hold, setHold] = useState<Hold>(null);
  const [files, setFiles] = useState<{ id: string; original_name: string }[]>([]);
  const [phase, setPhase] = useState<Phase>("questions");
  const [viewStep, setViewStep] = useState<string | null>(null);
  const [contact, setContact] = useState<Contact>(emptyContact);
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [booting, setBooting] = useState(true);
  const [resumed, setResumed] = useState(false);
  const [pickingStart, setPickingStart] = useState<string | null>(null);
  // Personne choisie par le client, si l'entreprise le propose pour cette prestation.
  const [staff, setStaff] = useState<string | null>(null);
  const [choice, setChoice] = useState<SlotsResponse["staff"]>(undefined);
  const [plus, setPlus] = useState<string[]>([]);   // suppléments cochés
  const [told, setTold] = useState<string[]>([]);  // cochés d'après les réponses, une seule fois : la personne peut les retirer
  const [fresh, setFresh] = useState(0);   // un créneau vient d'être pris par quelqu'un d'autre : la liste se relit
  const [thumbs, setThumbs] = useState<Record<string, string>>({});   // les photos choisies, visibles sans attendre
  const topRef = useRef<HTMLDivElement>(null);
  // Coordonnées gardées le temps de la visite : un retour en arrière ou un rechargement ne les efface pas. L'accord se redonne.
  useEffect(() => { try { const c = sessionStorage.getItem(`${storageKey}:coord`); if (c) setContact({ ...emptyContact, ...JSON.parse(c), accept_privacy: false }); } catch { /* navigation privée */ } }, [storageKey]);
  useEffect(() => { if (contact === emptyContact) return; try { sessionStorage.setItem(`${storageKey}:coord`, JSON.stringify({ ...contact, accept_privacy: undefined })); } catch { /* navigation privée */ } }, [contact, storageKey]);

  const headers = useMemo(() => (session ? { "X-Resume-Token": session.token } : undefined), [session]);
  const base = session ? `/public/${slug}/sessions/${session.id}` : "";
  const plain = services.find((s) => s.key === state?.service_key) ?? null, offered = plain?.extras ?? [];
  const picked = offered.filter((x) => plus.includes(x.id)), service = plain && withExtras(plain, picked);
  useEffect(() => { if (hold?.extras) setPlus(hold.extras.map((x) => x.id)); }, [hold]);   // le créneau gardé fait foi, même après un rechargement
  useEffect(() => {
    if (phase !== "slots" || hold) return;
    const more = asked(definition, answers, offered).map((x) => x.id).filter((i) => !told.includes(i));
    if (more.length) { setTold((l) => [...l, ...more]); setPlus((l) => [...new Set([...l, ...more])]); }
  }, [phase, hold, definition, answers, state?.service_key]);
  const serviceStep = state?.visited.find((id) => definition?.steps.find((s) => s.id === id)?.type === "service") ?? null;
  const wishedName = services.find((s) => s.key === answers._prestation)?.name ?? null;

  const applyServer = useCallback((d: { answers: Answers; state: FlowState; hold?: Hold; definition?: FlowDefinition }) => {
    if (d.definition) setDefinition(d.definition);
    setAnswers(d.answers);
    setState(d.state);
    if (d.hold !== undefined) setHold(d.hold);
  }, []);

  const start = useCallback(async () => {
    const params = new URLSearchParams(window.location.search);
    const source: Record<string, string> = { device: window.matchMedia("(max-width: 640px)").matches ? "mobile" : "desktop" };
    for (const k of ["utm_source", "utm_medium", "utm_campaign"]) if (params.get(k)) source[k] = params.get(k)!;
    // Arrivée par le lien d'un SMS d'appel manqué : rattache la demande à l'appel (statistiques de récupération).
    if (params.get("mc")) source.mc = params.get("mc")!.replace(/[^A-Za-z0-9]/g, "").slice(0, 16);
    if (document.referrer) source.referrer = document.referrer.slice(0, 200);
    const d = await api<{ session_id: string; resume_token: string; definition: FlowDefinition; state: FlowState; answers: Answers }>(
      `/public/${slug}/sessions`, { method: "POST", body: { source } });
    localStorage.setItem(storageKey, JSON.stringify({ id: d.session_id, token: d.resume_token }));
    setSession({ id: d.session_id, token: d.resume_token });
    applyServer({ ...d, hold: null });
    setFiles([]);
    setPhase("questions");
    setViewStep(null);
  }, [slug, storageKey, applyServer]);

  // Démarrage : reprise automatique d'une demande en cours sur cet appareil.
  useEffect(() => {
    (async () => {
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved) {
          const s = JSON.parse(saved) as { id: string; token: string };
          try {
            const d = await api<{ status: string; definition: FlowDefinition; answers: Answers; state: FlowState; hold: Hold; files: { id: string; original_name: string }[] }>(
              `/public/${slug}/sessions/${s.id}`, { headers: { "X-Resume-Token": s.token } });
            const paid = new URLSearchParams(window.location.search).get("paiement");
            if (paid) window.history.replaceState(null, "", window.location.pathname);
            if (paid === "ok" && d.status === "in_progress") {
              // Retour de Stripe : l'acompte est vérifié puis le rendez-vous confirmé (quelques essais si besoin).
              for (let i = 0; i < 5; i++) {
                try {
                  const r = await api<Done | { payment: Payment }>(`/public/${slug}/sessions/${s.id}/payment`,
                    { method: "POST", headers: { "X-Resume-Token": s.token } });
                  if ("booking" in r) { setDone(r); setPhase("done"); localStorage.removeItem(storageKey); return; }
                } catch (e) { setError(errorMessage(e)); break; }
                await new Promise((res) => setTimeout(res, 2000));
              }
              setError((prev) => prev || "Le paiement est en cours de vérification. Rechargez la page dans un instant.");
            }
            if (d.status === "in_progress") {
              if (paid === "annule") setError("Paiement annulé : votre rendez-vous n'est pas encore confirmé.");
              setSession(s);
              applyServer(d);
              setFiles(d.files);
              setResumed(Object.keys(d.answers).length > 0);
              setPhase(d.state.qualification_done ? (d.hold ? "details" : "slots") : "questions");
              return;
            }
          } catch { /* demande expirée ou introuvable : on recommence */ }
          localStorage.removeItem(storageKey);
        }
        await start();
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setBooting(false);
      }
    })();
  }, [slug, storageKey, start, applyServer]);

  const shownStepId = viewStep ?? state?.current_step ?? null;
  const shownStep = definition?.steps.find((s) => s.id === shownStepId) ?? null;

  const before = useRef<{ phase: Phase; step: string | null }>({ phase: "questions", step: null });
  useEffect(() => {
    // Pas de défilement au chargement : l'en-tête de l'entreprise doit rester visible. On ne bouge que lorsque le client avance.
    const was = before.current;
    before.current = { phase, step: shownStepId };
    if (phase === "done" || (was.step !== null && (was.phase !== phase || was.step !== shownStepId))) topRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    if (phase === "questions" && shownStepId && session) {
      api(`/public/${slug}/events`, { method: "POST", body: { session_id: session.id, type: "step_view", step: shownStepId }, headers })
        .catch(() => undefined);
    }
  }, [phase, shownStepId, session, slug, headers]);

  async function answer(step: Step, value: unknown) {
    setBusy(true); setWay("next"); buzz();
    setError("");
    try {
      const d = await api<{ answers: Answers; state: FlowState; hold: Hold }>(`${base}/answers`, { method: "PUT", body: { step: step.id, value }, headers });
      applyServer(d);
      setViewStep(null);
      if (d.state.qualification_done) setPhase(d.hold ? "recap" : "slots");
    } catch (e) {
      if (e instanceof ApiError && e.status === 410) { await start(); return; }
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function wish(key: string) {
    try {
      const d = await api<{ answers: Answers; state: FlowState; hold: Hold }>(`${base}/answers`, { method: "PUT", body: { step: "_prestation", value: key }, headers });
      applyServer(d);
      if (d.state.qualification_done && !d.hold && (phase === "details" || phase === "recap")) setPhase("slots");
    } catch (e) { setError(errorMessage(e)); }
  }

  // Prestation touchée plus haut dans la page : elle répond d'avance à la question « quelle prestation ? ».
  const pickRef = useRef<(key: string) => void>(() => {}), wanted = useRef<string | null>(null);
  pickRef.current = (key) => {
    // Touchée pendant le démarrage : on garde le choix et on l'applique dès que les questions sont là.
    if (booting || !definition || !state) { wanted.current = key; return; }
    const step = definition.steps.find((s) => s.type === "service");
    if (!step && !busy && phase !== "done") { void wish(key); return; }   // ce parcours ne demande pas la prestation : celle qui est touchée compte
    if (!step || busy || phase === "done" || !step.options.some((o) => o.value === key)) return;
    if (step.id !== state.current_step && !state.visited.includes(step.id)) return;
    if (answers[step.id] === key && phase !== "questions") return;
    void answer(step, key);
  };
  useEffect(() => {
    const on = (e: Event) => pickRef.current(String((e as CustomEvent).detail));
    window.addEventListener("veanio:prestation", on);
    return () => window.removeEventListener("veanio:prestation", on);
  }, []);
  useEffect(() => {
    if (booting || !definition || !state || !wanted.current) return;
    const key = wanted.current;
    wanted.current = null;
    pickRef.current(key);
  }, [booting, definition, state]);

  // Sens du mouvement : vers la droite quand on avance, vers la gauche quand on revient.
  const [way, setWay] = useState<"next" | "back">("next");
  function back() {
    setError(""); setWay("back");
    if (phase === "recap") return setPhase("details");
    if (phase === "details") return setPhase("slots");
    if (phase === "slots") {
      const last = state?.visited[state.visited.length - 1];
      setViewStep(last ?? null);
      return setPhase("questions");
    }
    if (!state) return;
    const idx = state.visited.indexOf(shownStepId ?? "");
    const prev = idx === -1 ? state.visited[state.visited.length - 1] : state.visited[idx - 1];
    if (prev) setViewStep(prev);
  }

  const serviceKey = state?.service_key ?? null;
  const last = useRef<string | null>(null);
  useEffect(() => { setStaff(null); setChoice(undefined); if (last.current && last.current !== serviceKey) { setPlus([]); setTold([]); } last.current = serviceKey; }, [serviceKey]);
  const loadSlots = useCallback(async (from: string, days: number) => {
    try {
      const r = await api<SlotsResponse>(`${base}/slots?from=${from}&days=${days}${staff ? `&staff=${staff}` : ""}${plus.map((i) => `&plus=${i}`).join("")}`, { headers });
      setChoice(r.staff);
      return r;
    } catch (e) {
      if (e instanceof ApiError && e.code === "staff_unavailable") setStaff(null);
      throw e;
    }
  }, [base, headers, staff, plus]);
  const chosen = choice?.members.find((m) => m.id === staff)?.name ?? hold?.staff_name ?? null;

  async function pick(startIso: string) {
    setPickingStart(startIso); setWay("next"); buzz();
    setError("");
    try {
      const d = await api<{ hold: Hold }>(`${base}/hold`, { method: "POST", body: { start: startIso, staff, extras: plus }, headers });
      setHold(d.hold && { ...d.hold, staff_name: choice?.members.find((m) => m.id === staff)?.name ?? null });
      setPhase("details");
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) { setFresh((n) => n + 1); setError(`${errorMessage(e)} Voici les heures encore libres.`); } else setError(errorMessage(e));
    } finally {
      setPickingStart(null);
    }
  }

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      const needsAddress = service?.meeting_type === "on_site";
      const d = await api<Done | { payment: Payment }>(`${base}/confirm`, {
        method: "POST", headers,
        body: { ...contact, address: needsAddress ? contact.address : null, preferred_channel: "email" },
      });
      if ("payment" in d) { window.location.assign(d.payment.checkout_url); return; }
      setDone(d);
      setPhase("done"); buzz(30);
      localStorage.removeItem(storageKey); try { sessionStorage.removeItem(`${storageKey}:coord`); } catch { /* rien */ }
    } catch (e) {
      if (e instanceof ApiError && (e.code === "hold_expired" || e.code === "slot_taken")) {
        setHold(null); setFresh((n) => n + 1);
        setPhase("slots");
      } else if (e instanceof ApiError && e.status === 422) {
        setPhase("details");
      }
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const first = phase === "questions" && (!state || state.visited.length === 0 || shownStepId === state.visited[0]);
  // Le bouton « retour » du téléphone revient à la question d'avant, au lieu de quitter la page.
  useBack(() => { back(); return false; }, !booting && phase !== "done" && !first);

  if (booting) return <div className="min-h-[36rem] space-y-4 pt-2" aria-busy="true"><span className="shimmer block h-3 rounded-full bg-sunken" /><span className="shimmer mt-8 block h-8 w-3/4 rounded-control bg-sunken" /><span className="grid grid-cols-2 gap-3 pt-3">{[0, 1, 2, 3].map((i) => <span key={i} className="shimmer block h-24 rounded-card bg-sunken" />)}</span></div>;
  if (!definition || !state) return <Alert>{error || "Le parcours de réservation est indisponible."}</Alert>;

  // Trois temps annoncés, toujours vrais quel que soit le nombre de questions ; la barre, elle, avance à chaque écran.
  const part = phase === "questions" ? "1 sur 3 : votre demande" : phase === "slots" ? "2 sur 3 : le créneau" : "3 sur 3 : vos coordonnées";
  const total = state.estimated_total + 3;
  const at = phase === "questions" ? Math.min((viewStep ? state.visited.indexOf(viewStep) : state.answered) + 1, state.estimated_total) : phase === "slots" ? total - 2 : phase === "details" ? total - 1 : total;
  const progress = phase === "done" ? 100 : (100 * at) / (total + 0.5);

  return (
    <div ref={topRef} className="scroll-mt-4">
      {phase !== "done" && (
        <div className="mb-6 flex items-center gap-3">
          <button onClick={back} disabled={first}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink-muted transition-colors hover:border-[var(--brand)] hover:text-ink disabled:hidden" aria-label="Retour"><ArrowLeft aria-hidden className="h-4 w-4" /></button>
          <div className="flex-1"><ThreadProgress value={progress} label="Progression de votre demande" /></div>
          <span className="whitespace-nowrap text-right text-xs text-ink-muted">
            {part}
          </span>
        </div>
      )}

      {resumed && phase === "questions" && !viewStep && (
        <div className="mb-4"><Alert kind="info">
          Nous avons retrouvé votre demande en cours. <button className="underline" onClick={() => { setResumed(false); localStorage.removeItem(storageKey); start(); }}>Recommencer</button>
        </Alert></div>
      )}
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}

      {phase === "questions" && shownStep && (
        <div key={shownStep.id} className={`step-${way}`}>
          {wishedName && <p className="mb-3 text-sm font-medium">Vous réservez : {wishedName}</p>}
          {state.visited.length === 0 && !viewStep && intro && <p className="mb-3 text-ink-muted">{intro}</p>}
          <StepView step={shownStep} value={answers[shownStep.id]} busy={busy} onAnswer={(v) => answer(shownStep, v)}
            uploadUrl={`${base}/files`} headers={headers} files={files} onFilesChange={setFiles} thumbs={thumbs} onThumbs={(t) => setThumbs((x) => ({ ...x, ...t }))} services={services} />
        </div>
      )}

      {phase === "slots" && (
        <div className={`step-${way} space-y-4`}>
          <h2 className="text-2xl font-semibold tracking-tight">Choisissez votre rendez-vous</h2>
          {service && <p className="text-ink-muted">{service.name} · {serviceLine(service)} · {MEETING_LABELS[service.meeting_type]}</p>}
          <PromoLine promo={service?.promo} />
          <ExtraPicker title="Envie d'ajouter quelque chose ?" hint={told.some((i) => plus.includes(i)) ? "Coché d'après vos réponses. Vous pouvez l'enlever." : undefined} offered={offered} value={plus} onChange={(v) => { setPlus(v); setHold(null); }} />
          {choice && choice.mode !== "off" && <StaffPicker slug={slug} choice={choice} value={staff} onChange={setStaff} />}
          <div hidden={choice?.mode === "required" && !staff} className="space-y-4">
            <SlotPicker key={`${staff ?? ""}${plus.join()}`} fresh={fresh} load={loadSlots} onPick={pick} busyStart={pickingStart} selected={hold?.starts_at ?? null} />
            <p className="text-xs text-ink-muted">Seuls les créneaux réellement disponibles sont affichés.</p>
          </div>
          {<WaitlistForm slug={slug} serviceKey={service?.key ?? null} tenantName={tenantName} />}
        </div>
      )}

      {phase === "details" && hold && (
        <div className={`step-${way}`}><ContactForm smsReminders={smsReminders} auto={auto} contact={contact} setContact={setContact} meetingType={service?.meeting_type ?? ""} tenantName={tenantName}
          hold={hold} timezone={timezone} onNext={() => { setError(""); setWay("next"); setPhase("recap"); }} /></div>
      )}

      {phase === "recap" && hold && (
        <div className={`step-${way} space-y-5`}>
          <h2 className="text-2xl font-semibold tracking-tight">Vérifiez votre demande</h2>
          <RecapBlock title="Rendez-vous" onEdit={() => setPhase("slots")}>
            <p className="font-medium first-letter:uppercase">{fmtDateTime(hold.starts_at, timezone)}{chosen && `, avec ${chosen}`}</p>
            {service && <p className="text-sm text-ink-muted">{service.name} · {serviceLine(service)} · {MEETING_LABELS[service.meeting_type]}</p>}
            {picked.length > 0 && <p className="text-sm text-ink-muted">Avec {names(picked)}</p>}
            <PromoLine promo={service?.promo} />
            {serviceStep && services.length > 1 && <button className="press -mb-2 inline-flex min-h-11 items-center text-sm underline underline-offset-2" onClick={() => { setViewStep(serviceStep); setPhase("questions"); }}>Changer de prestation</button>}
          </RecapBlock>
          {state.visited.some((id) => id !== serviceStep) && <RecapBlock title="Votre demande">
            <dl className="divide-y divide-line">
              {state.visited.filter((id) => id !== serviceStep).map((id) => {   /* la prestation est déjà dite au-dessus */
                const st = definition.steps.find((s) => s.id === id)!;
                return (
                  <div key={id} className="flex items-start justify-between gap-3 py-2">
                    <div><dt className="text-xs text-ink-muted">{st.title}</dt><dd className="text-sm">{st.type === "photos" && Array.isArray(answers[id]) && (answers[id] as string[]).some((f) => thumbs[f]) ? <span className="mt-1 flex flex-wrap gap-2">{(answers[id] as string[]).map((f) => thumbs[f] && <img key={f} src={thumbs[f]} alt="" className="h-16 w-16 rounded-control object-cover" />)}</span> : displayValue(st, answers[id])}</dd></div>
                    <button className="press -my-1.5 inline-flex min-h-11 shrink-0 items-center px-1 text-sm underline underline-offset-2" onClick={() => { setViewStep(id); setPhase("questions"); }}>Modifier</button>
                  </div>
                );
              })}
            </dl>
          </RecapBlock>}
          <RecapBlock title="Vos coordonnées" onEdit={() => setPhase("details")}>
            <p className="text-sm">{contact.first_name} {contact.last_name}</p>
            <p className="text-sm text-ink-muted">{contact.email}{contact.phone && ` · ${contact.phone}`}</p>
            {service?.meeting_type === "on_site" && <p className="text-sm text-ink-muted">{contact.address.line}, {contact.address.postal_code} {contact.address.city}</p>}
          </RecapBlock>
          {service?.deposit_cents ? (
            <>
              <Alert kind="info" title={`Acompte de ${euros(service.deposit_cents)} pour confirmer`}>
                Le rendez-vous est confirmé dès le paiement sécurisé par carte (Stripe). L&apos;acompte est déduit du prix de la prestation.
                Il vous est remboursé si vous annulez au moins {noticeLabel(cancelNoticeMin)} avant, ou si {tenantName} annule ;
                il reste acquis à {tenantName} en cas d&apos;annulation plus tardive ou d&apos;absence.
              </Alert>
              <Button onClick={confirm} loading={busy} variant="brand" size="lg" className="w-full">Payer {euros(service.deposit_cents)} et confirmer</Button>
            </>
          ) : <Button onClick={confirm} loading={busy} variant="brand" size="lg" className="w-full">Confirmer le rendez-vous</Button>}
        </div>
      )}

      {phase === "done" && done && <Success done={done} tenantName={tenantName} timezone={timezone} />}
    </div>
  );
}

function StaffPicker({ slug, choice, value, onChange }: { slug: string; choice: NonNullable<SlotsResponse["staff"]>; value: string | null; onChange: (id: string | null) => void }) {
  const cls = (on: boolean) => cx("flex min-h-14 items-center gap-3 rounded-card border bg-surface px-3 py-2 text-left press-soft", on ? "border-[var(--brand)] ring-1 ring-[var(--brand)]" : "border-line hover:border-[var(--brand)]");
  return (
    <div role="radiogroup" aria-label="Avec qui ?" className="space-y-2">
      <h3 className="font-semibold">Avec qui ?</h3>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {choice.mode === "optional" && (
          <button type="button" role="radio" aria-checked={value === null} onClick={() => onChange(null)} className={cls(value === null)}>
            <span className="min-w-0"><span className="block font-medium leading-tight">Peu importe</span><span className="block text-xs text-ink-muted">Le plus de choix</span></span>
          </button>
        )}
        {choice.members.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={value === m.id} onClick={() => onChange(m.id)} className={cls(value === m.id)}>
            {m.photo ? <Pic slug={slug} photo={m.photo} small alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" /> : <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--brand)] text-sm font-semibold text-[var(--brand-fg)]">{m.name.charAt(0).toUpperCase()}</span>}
            <span className="min-w-0"><span className="block truncate font-medium leading-tight">{m.name}</span>{m.job_title && <span className="block truncate text-xs text-ink-muted">{m.job_title}</span>}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Rappel de la promotion appliquée à la demande. */
function PromoLine({ promo }: { promo?: Promo | null }) {
  return promo ? <p className="text-sm font-medium">{promo.name} : {promoText(promo)}{promo.price_cents != null && ` (${promo.label})`}</p> : null;
}

function RecapBlock({ title, onEdit, children }: { title: string; onEdit?: () => void; children: React.ReactNode }) {
  return (
    <section className="rounded-card border border-line bg-surface p-4">
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        {onEdit && <button className="press -my-2 inline-flex min-h-11 items-center px-1 text-sm underline underline-offset-2" onClick={onEdit}>Modifier</button>}
      </div>
      {children}
    </section>
  );
}

function StepView({ step, value, busy, onAnswer, uploadUrl, headers, files, onFilesChange, thumbs, onThumbs, services }: {
  step: Step; value: unknown; busy: boolean; onAnswer: (v: unknown) => void; thumbs: Record<string, string>; onThumbs: (t: Record<string, string>) => void;
  uploadUrl: string; headers?: Record<string, string>;
  files: { id: string; original_name: string }[]; onFilesChange: (f: { id: string; original_name: string }[]) => void; services: Service[];
}) {
  const [draft, setDraft] = useState<unknown>(value ?? (step.type === "multi_choice" || step.type === "photos" ? [] : step.type === "slider" ? null : ""));   // un curseur part sans valeur : un chiffre que la personne n'a pas choisi serait faux
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const skip = !step.required && (
    <button className="mt-3 w-full py-2 text-sm text-ink-muted underline" disabled={busy} onClick={() => onAnswer(null)}>Passer cette question</button>
  );
  const next = (v: unknown, enabled = true) => (
    <Button variant="brand" size="lg" className="mt-5 w-full" loading={busy} disabled={!enabled} onClick={() => onAnswer(v)}>Continuer</Button>
  );

  return (
    <div>
      <h2 className="text-2xl font-semibold tracking-tight">{step.title}</h2>
      {step.help && <p className="mt-1 text-ink-muted">{step.help}</p>}
      <div className="mt-5">
        {step.type === "single_choice" && (
          <div className="grid grid-cols-2 gap-3 stagger">
            {step.options.map((o) => (
              <button key={o.value} disabled={busy} onClick={() => onAnswer(o.value)}
                className={cx("flex min-h-24 flex-col items-start justify-between rounded-card border bg-surface p-3 text-left press icon-live hover:border-[var(--brand)]",
                  value === o.value ? "border-[var(--brand)] ring-1 ring-[var(--brand)]" : "border-line")}>
                <FlowIcon name={o.icon} className="h-6 w-6 text-ink-muted" />
                <span className="font-medium leading-snug">{o.label}</span>
                {o.description && <span className="text-xs text-ink-muted">{o.description}</span>}
              </button>
            ))}
          </div>
        )}
        {step.type === "service" && (
          <div className="space-y-6">{byCategory(step.options.map((o) => ({ ...o, category: services.find((x) => x.key === o.value)?.category }))).map((g) => <section key={g.title ?? ""} aria-label={g.title ?? undefined}>
          {g.title && <h3 className="mb-2 text-sm font-semibold text-ink-muted">{g.title}</h3>}
          <ul className="stagger space-y-2">
            {g.items.map((o) => {
              const [duration, price] = (o.description ?? "").split(" · "), s = services.find((x) => x.key === o.value);
              return (
                <li key={o.value}>
                  <button disabled={busy} onClick={() => onAnswer(o.value)}
                    className={cx("flex w-full items-center justify-between gap-3 rounded-card border bg-surface px-4 py-3 text-left press-soft hover:border-[var(--brand)]",
                      value === o.value ? "border-[var(--brand)] ring-1 ring-[var(--brand)]" : "border-line")}>
                    <span>
                      <span className="block font-medium leading-snug">{o.label}<PromoTag promo={s?.promo} /></span>
                      {duration && <span className="text-sm text-ink-muted">{duration}</span>}
                    </span>
                    {price && <span className="flex shrink-0 flex-col items-end font-semibold leading-tight tabular-nums">{price}{s && <OldPrice s={s} />}</span>}
                  </button>
                </li>
              );
            })}
            {step.options.length === 0 && <li className="text-ink-muted">Aucune prestation n&apos;est réservable en ligne pour le moment.</li>}
          </ul></section>)}</div>
        )}
        {step.type === "multi_choice" && (
          <>
            <div className="grid grid-cols-2 gap-3">
              {step.options.map((o) => {
                const sel = (draft as string[]).includes(o.value);
                return (
                  <button key={o.value} aria-pressed={sel} onClick={() => setDraft(sel ? (draft as string[]).filter((v) => v !== o.value) : [...(draft as string[]), o.value])}
                    className={cx("flex min-h-20 items-start gap-2 rounded-card border bg-surface p-3 text-left press",
                      sel ? "border-[var(--brand)] ring-1 ring-[var(--brand)]" : "border-line hover:border-ink/40")}>
                    <span className={cx("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded border", sel ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-fg)]" : "border-line-strong")}>{sel && <Check aria-hidden className="h-3.5 w-3.5" strokeWidth={3} />}</span>
                    <span className="flex items-start gap-2"><FlowIcon name={o.icon} className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" /><span className="font-medium">{o.label}</span></span>
                  </button>
                );
              })}
            </div>
            {next(draft, (draft as string[]).length > 0)}
          </>
        )}
        {step.type === "yes_no" && (
          <div className="grid grid-cols-2 gap-3">
            {[true, false].map((v) => (
              <button key={String(v)} disabled={busy} onClick={() => onAnswer(v)}
                className={cx("rounded-card border bg-surface py-5 text-lg font-medium press hover:border-[var(--brand)]", value === v ? "border-[var(--brand)] ring-1 ring-[var(--brand)]" : "border-line")}>
                {v ? "Oui" : "Non"}
              </button>
            ))}
          </div>
        )}
        {(step.type === "text" || step.type === "long_text") && (
          <form onSubmit={(e) => { e.preventDefault(); onAnswer(draft); }}>
            {step.type === "text"
              ? <Input autoFocus value={draft as string} placeholder={step.placeholder} maxLength={200} onChange={(e) => setDraft(e.target.value)} />
              : <Textarea autoFocus value={draft as string} placeholder={step.placeholder} maxLength={2000} rows={4} onChange={(e) => setDraft(e.target.value)} />}
            <Button type="submit" variant="brand" size="lg" className="mt-5 w-full" loading={busy} disabled={step.required && !(draft as string).trim()}>Continuer</Button>
          </form>
        )}
        {step.type === "number" && (
          <form onSubmit={(e) => { e.preventDefault(); onAnswer(draft === "" ? null : Number(draft)); }}>
            <div className="flex items-center gap-3">
              <Input autoFocus type="number" inputMode="decimal" min={step.min} max={step.max} step={step.step ?? "any"} value={draft as string}
                onChange={(e) => setDraft(e.target.value)} className="max-w-40 text-lg" />
              {step.unit && <span className="text-ink-muted">{step.unit}</span>}
            </div>
            <Button type="submit" variant="brand" size="lg" className="mt-5 w-full" loading={busy} disabled={step.required && draft === ""}>Continuer</Button>
          </form>
        )}
        {step.type === "slider" && (
          <div>
            <p className="flex min-h-11 items-center justify-center text-center">{draft === null ? <span className="text-ink-muted">Faites glisser pour choisir</span> : <span className="text-4xl font-semibold">{String(draft)} <span className="text-lg font-normal text-ink-muted">{step.unit}</span></span>}</p>
            <input type="range" className="mt-4 w-full accent-[var(--brand)]" min={step.min} max={step.max} step={step.step ?? 1}
              value={draft === null ? Math.round(((step.min ?? 0) + (step.max ?? 100)) / 2) : Number(draft)} onChange={(e) => setDraft(Number(e.target.value))} onPointerUp={(e) => setDraft(Number(e.currentTarget.value))} aria-label={step.title} />
            <div className="flex justify-between text-xs text-ink-muted"><span>{step.min} {step.unit}</span><span>{step.max} {step.unit}</span></div>
            {next(draft, draft !== null)}
            {draft === null && skip}
          </div>
        )}
        {step.type === "date" && (
          <form onSubmit={(e) => { e.preventDefault(); onAnswer(draft); }}>
            <Input autoFocus type="date" value={draft as string} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setDraft(e.target.value)} />
            <Button type="submit" variant="brand" size="lg" className="mt-5 w-full" loading={busy} disabled={step.required && !draft}>Continuer</Button>
          </form>
        )}
        {step.type === "photos" && (
          <div>
            <label className={cx("flex cursor-pointer flex-col items-center gap-2 rounded-card border-2 border-dashed border-line bg-surface p-6 text-center hover:border-[var(--brand)]", uploading && "opacity-60")}>
              <Camera aria-hidden className="h-7 w-7 text-ink-muted" strokeWidth={1.5} />
              <span className="font-medium">Ajouter des photos ou un document</span>
              <span className="text-xs text-ink-muted">JPEG, PNG, WebP ou PDF · 10 Mo maximum · {step.max_files} fichiers maximum</span>
              <input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" disabled={uploading}
                onChange={async (e) => {
                  const list = Array.from(e.target.files ?? []);
                  e.target.value = "";
                  setUploadError("");
                  setUploading(true);
                  let ids = draft as string[];
                  const added: { id: string; original_name: string }[] = [];
                  for (const f of list) {
                    if (ids.length >= step.max_files) { setUploadError(`${step.max_files} fichiers maximum.`); break; }
                    const form = new FormData();
                    form.append("file", f);
                    try {
                      const r = await api<{ id: string; name: string }>(uploadUrl, { method: "POST", form, headers });
                      ids = [...ids, r.id];
                      added.push({ id: r.id, original_name: r.name });
                      if (f.type.startsWith("image/")) onThumbs({ [r.id]: URL.createObjectURL(f) });
                    } catch (err) { setUploadError(`${f.name} : ${errorMessage(err)}`); }
                  }
                  setDraft(ids);
                  onFilesChange([...files, ...added]);
                  setUploading(false);
                }} />
            </label>
            {uploading && <p className="mt-2 flex items-center gap-2 text-sm text-ink-muted"><Spinner /> Envoi en cours…</p>}
            {uploadError && <div className="mt-2"><Alert>{uploadError}</Alert></div>}
            <ul className="mt-3 space-y-1">
              {(draft as string[]).map((id) => (
                <li key={id} className="flex items-center justify-between rounded-control bg-surface px-3 py-2 text-sm">
                  <span className="flex min-w-0 items-center gap-3 break-all">{thumbs[id] ? <img src={thumbs[id]} alt="" className="h-14 w-14 shrink-0 rounded-control object-cover" /> : <Paperclip aria-hidden className="h-4 w-4 shrink-0 text-ink-muted" />}{files.find((f) => f.id === id)?.original_name ?? "Fichier"}</span>
                  <button className="press inline-flex min-h-11 shrink-0 items-center px-2 text-sm underline underline-offset-2" onClick={() => setDraft((draft as string[]).filter((x) => x !== id))}>Retirer</button>
                </li>
              ))}
            </ul>
            {next((draft as string[]).length ? draft : null, !uploading && (!step.required || (draft as string[]).length > 0))}
          </div>
        )}
        {skip}
      </div>
    </div>
  );
}

function ContactForm({ smsReminders, auto, contact, setContact, meetingType, tenantName, hold, timezone, onNext }: {
  contact: Contact; setContact: (c: Contact) => void; meetingType: string; tenantName: string;
  hold: NonNullable<Hold>; timezone: string; onNext: () => void; smsReminders: boolean; auto?: { reminder: boolean; review: boolean };
}) {
  const needsAddress = meetingType === "on_site";
  const needsPhone = meetingType === "on_site" || meetingType === "phone";
  const set = (k: keyof Contact) => (e: React.ChangeEvent<HTMLInputElement>) => setContact({ ...contact, [k]: e.target.value });
  const setAddr = (k: keyof Contact["address"]) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setContact({ ...contact, address: { ...contact.address, [k]: e.target.value } });
  const minutesLeft = Math.max(0, Math.round((new Date(hold.hold_expires_at).getTime() - Date.now()) / 60000));

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onNext(); }}>
      <h2 className="text-2xl font-semibold tracking-tight">Vos coordonnées</h2>
      <p className="text-sm text-ink-muted">
        Créneau réservé pour vous : <strong className="text-ink">{fmtDateTime(hold.starts_at, timezone)}</strong>
        {minutesLeft > 0 && ` (pendant encore ${minutesLeft} min)`}.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Prénom"><Input required value={contact.first_name} onChange={set("first_name")} autoComplete="given-name" /></Field>
        <Field label="Nom"><Input value={contact.last_name} onChange={set("last_name")} autoComplete="family-name" /></Field>
      </div>
      <Field label="Email" hint="Pour recevoir la confirmation et le lien de gestion du rendez-vous.">
        <Input required type="email" value={contact.email} onChange={set("email")} autoComplete="email" inputMode="email" />
      </Field>
      <Field label={needsPhone ? "Téléphone" : "Téléphone (facultatif)"}>
        <Input required={needsPhone} type="tel" value={contact.phone} onChange={set("phone")} autoComplete="tel" inputMode="tel" />
      </Field>
      {needsAddress && (
        <>
          <Field label="Adresse du rendez-vous"><Input required value={contact.address.line} onChange={setAddr("line")} autoComplete="street-address" /></Field>
          <div className="grid grid-cols-[minmax(0,13fr)_minmax(0,21fr)] gap-3">
            <Field label="Code postal"><Input required value={contact.address.postal_code} onChange={setAddr("postal_code")} autoComplete="postal-code" inputMode="numeric" /></Field>
            <Field label="Ville"><Input required value={contact.address.city} onChange={setAddr("city")} autoComplete="address-level2" /></Field>
          </div>
        </>
      )}
      {smsReminders && contact.phone && <p className="text-sm text-ink-muted">Vous recevrez un rappel par SMS la veille. Vous pourrez l&apos;arrêter depuis le lien du message.</p>}
      <p className="text-sm text-ink-muted">Par e-mail, vous recevrez la confirmation{auto?.reminder !== false && ", un rappel la veille"}{auto?.review !== false && ", puis une demande d'avis après le rendez-vous"}. <a href={withBase("/legal/confidentialite")} target="_blank" rel="noreferrer" className="underline underline-offset-2">Ce que deviennent vos données</a></p>
      <Checkbox style={{ "--check": "var(--brand)" } as React.CSSProperties} required checked={contact.accept_privacy}
        onChange={(e) => setContact({ ...contact, accept_privacy: e.target.checked })}
        label={<>J&apos;accepte que {tenantName} utilise ces informations pour organiser ce rendez-vous et me recontacter à son sujet. Elles ne sont ni revendues ni partagées avec d&apos;autres entreprises.</>} />
      <Button type="submit" variant="brand" size="lg" className="w-full">Vérifier ma demande</Button>
    </form>
  );
}

function icsFile(done: Done, tenantName: string): string {
  const fmt = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Veanio//FR", "BEGIN:VEVENT",
    `UID:${fmt(done.booking.starts_at)}-${Math.random().toString(36).slice(2)}@venio`, `DTSTAMP:${fmt(new Date().toISOString())}`,
    `DTSTART:${fmt(done.booking.starts_at)}`, `DTEND:${fmt(done.booking.ends_at)}`,
    `SUMMARY:${done.booking.service_name} — ${tenantName}`, `DESCRIPTION:Gérer le rendez-vous : ${done.manage_url}`,
    "END:VEVENT", "END:VCALENDAR"];
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join("\r\n"))}`;
}

function Success({ done, tenantName, timezone }: { done: Done; tenantName: string; timezone: string }) {
  return (
    <div className="stagger space-y-5 text-center">
      <DrawnCheck burst className="mx-auto h-20 w-20 text-success" />
      <h2 className="text-2xl font-semibold tracking-tight">Rendez-vous confirmé</h2>
      <p className="text-lg first-letter:uppercase">{fmtDateTime(done.booking.starts_at, timezone)}{done.booking.staff_name && `, avec ${done.booking.staff_name}`}</p>
      <p className="text-ink-muted">{done.booking.service_name}{!!done.booking.extras?.length && ` avec ${done.booking.extras.join(", ")}`} · {MEETING_LABELS[done.booking.meeting_type]}</p>
      {done.tenant?.address && <p>{done.tenant.address}. <a className="font-medium underline underline-offset-4" target="_blank" rel="noopener" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(done.tenant.address)}`}>Itinéraire</a></p>}
      <PromoLine promo={done.booking.promo} />
      <p className="text-sm text-ink-muted">{DEMO ? "Démonstration : aucun email n'est envoyé." : "Un email de confirmation vous est envoyé."} {tenantName} a bien reçu votre demande.</p>
      <div className="flex flex-col gap-2">
        <a href={icsFile(done, tenantName)} download="rendez-vous.ics" className={buttonClass("secondary", "lg", "w-full")}><CalendarPlus aria-hidden className="h-4 w-4" />Ajouter à mon agenda</a>
        <a href={done.manage_url} className="rounded-control py-3 text-sm underline">Reporter ou annuler</a>
      </div>
    </div>
  );
}

function noticeLabel(min: number): string {
  if (min >= 1440 && min % 1440 === 0) return `${min / 1440} jour${min >= 2880 ? "s" : ""}`;
  if (min >= 60 && min % 60 === 0) return `${min / 60} heure${min >= 120 ? "s" : ""}`;
  return `${min} minutes`;
}
