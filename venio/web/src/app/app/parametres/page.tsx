"use client";
import { ChevronDown, ExternalLink, Plus, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMe } from "@/components/AppShell";
import { ComplementSettings } from "@/components/ComplementSettings";
import { WeekEditor, type Rule } from "@/components/hr/parts";
import { Calendars } from "@/components/org/Calendars";
import { SpecialDays } from "@/components/org/SpecialDays";
import { DepositSettings } from "@/components/DepositSettings";
import { ProfileView } from "@/components/ProfileView";
import { MissedCallSettings } from "@/components/MissedCallSettings";
import { ExtraEditor, type Draft } from "@/components/ExtraEditor";
import { ImageField, PriceInput } from "@/components/SettingsFields";
import { Alert, Badge, Button, Card, Checkbox, Field, Input, Select, Textarea, cx, useToast } from "@/components/ui";
import { LANGUE, PAYS } from "@/langues/langue";
import { api, errorMessage } from "@/lib/api";
import { MEETING_LABELS, durationLabel, fmtDateTime, priceLabel } from "@/lib/format";
import { differs, mayLeave, usePending } from "@/lib/retour";
import { DEMO, publicPagePath, withBase } from "@/lib/routes";
import { merge, useTexts, useVeanio } from "@/lib/veanio";
import { PageSkeleton, Pills } from "@/components/motion";

const TABS = [["page", "Page publique"], ["horaires", "Horaires"], ["prestations", "Prestations"], ["absences", "Absences"], ["agendas", "Autres agendas"], ["appels", "Appels manqués"], ["acomptes", "Acomptes"], ["planity", "Planity"], ["compte", "Mon compte"]] as const;
type Tab = (typeof TABS)[number][0];
// Acomptes et Planity : pas proposés au Portugal pour le moment ; autres agendas : pas de serveur dans la démonstration.
const SHOWN = TABS.filter(([k]) => (LANGUE === "fr" || (k !== "acomptes" && k !== "planity")) && (!DEMO || k !== "agendas"));

export default function SettingsPage() {
  const [tab, setTab] = useState<Tab>("page");
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("onglet");
    if (t === "equipe") window.location.replace(withBase("/app/employes"));
    if (t && SHOWN.some(([k]) => k === t)) setTab(t as Tab);
  }, []);
  // Assistant de configuration : l'étape « horaires » est validée quand l'entreprise les a consultés.
  useEffect(() => { if (tab === "horaires" && !DEMO) api("/onboarding", { method: "POST", body: { seen: "horaires" } }).catch(() => {}); }, [tab]);
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Paramètres</h1>
      <Pills label="Réglages" value={tab} items={SHOWN} onChange={(k) => { if (!mayLeave()) return; setTab(k); window.history.replaceState(null, "", `?onglet=${k}`); }} />
      <div key={tab} className="page-in">
      {tab === "page" && <ProfileTab />}
      {tab === "horaires" && <HoursTab />}
      {tab === "prestations" && <ServicesTab />}
      {tab === "absences" && <TimeOffTab />}
      {tab === "agendas" && <Calendars />}
      {tab === "appels" && <MissedCallSettings />}
      {tab === "acomptes" && <DepositSettings />}
      {tab === "planity" && <ComplementSettings />}
      {tab === "compte" && <ProfileView />}
      </div>
    </div>
  );
}

function useSaver() {
  const toast = useToast();
  const [state, setState] = useState<{ busy: boolean; error: string }>({ busy: false, error: "" });
  const run = async (fn: () => Promise<unknown>, ok = "Enregistré.") => {
    setState({ busy: true, error: "" });
    try { await fn(); setState({ busy: false, error: "" }); toast(ok); } catch (e) { setState({ busy: false, error: errorMessage(e) }); }
  };
  const feedback = <>{state.error && <Alert>{state.error}</Alert>}</>;
  return { busy: state.busy, run, feedback };
}

type Profile = {
  name: string; slug: string; notification_email: string; timezone: string; holidays_country: string | null;
  branding: { primary_color: string; accent_color: string; logo_url: string | null; cover_url: string | null; show_prices: boolean };
  public_profile: { tagline: string; description: string; phone: string; email: string; address: string; service_area: string; opening_hours: string; reassurance: string[] };
  settings: { postal_prefixes: string[]; cancel_notice_min: number; sms_reminders?: boolean; hide_address?: boolean };
};

type RawProfile = Omit<Profile, "branding" | "public_profile" | "settings"> & {
  branding: Partial<Profile["branding"]>; public_profile: Partial<Profile["public_profile"]>; settings: Partial<Profile["settings"]>;
};

function ProfileTab() {
  const [p, setP] = useState<Profile | null>(null), [first, setFirst] = useState<Profile | null>(null);
  const { busy, run, feedback } = useSaver();
  usePending(!!first && differs(p, first));
  useEffect(() => {
    api<RawProfile>("/settings/profile").then((r) => ({
      ...r,
      branding: { primary_color: "#14213D", accent_color: "#F28C28", logo_url: null, cover_url: null, show_prices: true, ...r.branding },
      public_profile: { tagline: "", description: "", phone: "", email: "", address: "", service_area: "", opening_hours: "", reassurance: [], ...r.public_profile },
      settings: { postal_prefixes: [], cancel_notice_min: 120, ...r.settings },
    })).then((r) => { setP(r); setFirst(r); }).catch(() => {});
  }, []);
  useTexts(p?.public_profile, (t) => setP((now) => now && { ...now, public_profile: { ...now.public_profile, ...t } }));
  if (!p) return <PageSkeleton />;
  const pp = p.public_profile;
  const setPP = (k: keyof Profile["public_profile"]) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setP({ ...p, public_profile: { ...pp, [k]: e.target.value } });

  return (
    <form className="grid gap-5 lg:grid-cols-2" onSubmit={(e) => { e.preventDefault(); run(() => api("/settings/profile", { method: "PUT", body: p }).then(() => setFirst(p))); }}>
      <Card className="space-y-4 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Apparence de votre page</h2>
          <a className="press inline-flex min-h-11 items-center gap-1 text-sm underline" href={withBase(publicPagePath(p.slug))} target="_blank" rel="noreferrer">
            Voir ma page<ExternalLink aria-hidden className="h-3.5 w-3.5" />
          </a>
        </div>
        <div className="grid gap-5 md:grid-cols-[233px_1fr]">
          <ImageField label="Logo" hint="Carré de préférence, PNG ou JPEG." value={p.branding.logo_url} maxW={320} maxH={320}
            onChange={(v) => setP({ ...p, branding: { ...p.branding, logo_url: v } })} square />
          <div className="space-y-4">
            <p className="text-sm text-ink-muted">Modèle, couleurs, police, photos et animations se règlent dans le studio, avec l&apos;aperçu en direct.</p>
            <a href={withBase("/app/ma-page/studio")} className="inline-flex h-10 items-center rounded-control bg-ink px-4 text-sm font-medium text-white">Ouvrir le studio</a>
            <Checkbox checked={p.branding.show_prices} onChange={(e) => setP({ ...p, branding: { ...p.branding, show_prices: e.target.checked } })}
              label="Afficher les prix des prestations" />
          </div>
        </div>
      </Card>
      <Card className="space-y-4">
        <h2 className="font-semibold">Entreprise</h2>
        <Field label="Nom affiché"><Input required value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></Field>
        <Field label="Accroche" hint="Une phrase sous votre nom, ex. « Coiffure femme, homme et enfant à Boulogne »."><Input maxLength={120} value={pp.tagline} onChange={setPP("tagline")} /></Field>
        <Field label="Présentation"><Textarea maxLength={1500} value={pp.description} onChange={setPP("description")} /></Field>
        <Field label="Points forts" hint="Un par ligne (6 maximum), uniquement des engagements réels : « Devis gratuit », « Artisan RGE »…">
          <Textarea rows={3} value={pp.reassurance.join("\n")} onChange={(e) => setP({ ...p, public_profile: { ...pp, reassurance: e.target.value.split("\n").map((x) => x.slice(0, 60)).filter(Boolean).slice(0, 6) } })} />
        </Field>
      </Card>
      <Card className="space-y-4">
        <h2 className="font-semibold">Coordonnées et zone</h2>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Téléphone"><Input value={pp.phone} onChange={setPP("phone")} /></Field>
          <Field label="Email public"><Input type="email" value={pp.email} onChange={setPP("email")} /></Field>
        </div>
        <Field label="Adresse" hint={p.settings.hide_address ? undefined : "Visible par tous sur votre page."}><Input value={pp.address} onChange={setPP("address")} /></Field>
        <Checkbox checked={!!p.settings.hide_address} onChange={(e) => setP({ ...p, settings: { ...p.settings, hide_address: e.target.checked } })} label="Donner mon adresse seulement après la réservation" description="Votre page ne la montre plus. Vos clients la reçoivent avec leur confirmation." />
        <Field label="Horaires affichés" hint="Ex. « Du mardi au samedi, 9 h – 19 h ». Les créneaux réservables se règlent dans l'onglet Horaires.">
          <Textarea rows={2} maxLength={300} value={pp.opening_hours} onChange={setPP("opening_hours")} />
        </Field>
        <Field label="Zone d'intervention (affichée)"><Input value={pp.service_area} onChange={setPP("service_area")} placeholder="Boulogne, Issy, Paris 15e…" /></Field>
        <Field label="Codes postaux acceptés pour les rendez-vous sur place" hint="Débuts de codes postaux séparés par des virgules (ex. 92, 75015). Vide = partout.">
          <Input value={p.settings.postal_prefixes.join(", ")} onChange={(e) => setP({ ...p, settings: { ...p.settings, postal_prefixes: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) } })} />
        </Field>
        <Field label="Email qui reçoit les nouvelles demandes"><Input required type="email" value={p.notification_email} onChange={(e) => setP({ ...p, notification_email: e.target.value })} /></Field>
        <Field label="Délai minimum pour annuler ou déplacer en ligne (heures)">
          <Input type="number" min={0} max={168} value={p.settings.cancel_notice_min / 60} onChange={(e) => setP({ ...p, settings: { ...p.settings, cancel_notice_min: Math.round(Number(e.target.value) * 60) } })} />
        </Field>
        <Checkbox checked={!!p.holidays_country} onChange={(e) => setP({ ...p, holidays_country: e.target.checked ? PAYS : null })}
          label="Fermé les jours fériés (France)" />
        {PAYS === "FR" && <Checkbox checked={!!p.settings.sms_reminders} onChange={(e) => setP({ ...p, settings: { ...p.settings, sms_reminders: e.target.checked } })}
          label="Rappel par SMS la veille du rendez-vous"
          description="En plus de l'e-mail. Réduit fortement les oublis. 1 SMS = 1 crédit de votre forfait (abonnement payé requis)." />}
      </Card>
      <div className="space-y-3 lg:col-span-2">{feedback}<Button type="submit" loading={busy}>Enregistrer</Button></div>
    </form>
  );
}

type Resource = { id: string; name: string; is_active: boolean; rules: Rule[] };

function HoursTab() {
  const [resources, setResources] = useState<Resource[] | null>(null);
  const { busy, run, feedback } = useSaver();
  const saved = useRef<Resource[] | null>(null);   // ce que le serveur connaît : le reste est en cours de saisie
  const load = useCallback(() => api<Resource[]>("/settings/resources").then((r) => { const was = saved.current; saved.current = r; setResources((now) => merge(now, was, r)); }), []);
  useEffect(() => { load(); }, [load]);
  useVeanio(load);
  usePending(!!resources && differs(resources.map((r) => r.rules), saved.current?.map((r) => r.rules)));
  const [failed, setFailed] = useState("");   // la personne dont les horaires ont été refusés : l'explication s'affiche sur sa carte
  if (!resources) return <PageSkeleton />;

  const update = (rid: string, rules: Resource["rules"]) => setResources(resources.map((r) => (r.id === rid ? { ...r, rules } : r)));

  return (
    <div className="space-y-5">
      <SpecialDays people={resources.filter((r) => r.is_active)} />
      {resources.map((r) => (
        <Card key={r.id} className="space-y-3">
          <h2 className="font-semibold">{r.name}</h2>
          <WeekEditor rules={r.rules} onChange={(rules) => update(r.id, rules)} />
          {failed === r.id && feedback}
          <Button loading={busy} onClick={() => { setFailed(r.id); run(() => api(`/settings/resources/${r.id}/availability`, { method: "PUT", body: { rules: r.rules, was: saved.current?.find((x) => x.id === r.id)?.rules } }).then(() => { saved.current = saved.current?.map((x) => (x.id === r.id ? r : x)) ?? null; return load(); }), "Horaires enregistrés."); }}>Enregistrer les horaires</Button>
        </Card>
      ))}
    </div>
  );
}

type Service = { id: string; key: string; name: string; description: string | null; meeting_type: string; duration_min: number; buffer_before_min: number;
  buffer_after_min: number; slot_interval_min: number; min_notice_min: number; max_horizon_days: number; price_display: string | null;
  price_cents: number | null; price_from: boolean; is_active: boolean; resource_ids: string[]; category?: string | null; extras?: Draft[] | null };

const serviceKey = (name: string, taken: string[]) => {
  const base = ("p_" + name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")).slice(0, 36);
  let key = base;
  for (let i = 2; taken.includes(key); i++) key = `${base}_${i}`;
  return key;
};

function ServicesTab() {
  const [services, setServices] = useState<Service[] | null>(null);
  const [adding, setAdding] = useState({ name: "", duration: 30, price: "" });
  const { busy, run, feedback } = useSaver();
  const saved = useRef<Service[] | null>(null);
  const load = useCallback(() => api<Service[]>("/settings/services").then((r) => { const was = saved.current; saved.current = r; setServices((now) => merge(now, was, r)); }), []);
  useEffect(() => { load(); }, [load]);
  useVeanio(load);
  usePending(!!services && differs(services, saved.current));
  const [failed, setFailed] = useState(""), [open, setOpen] = useState<string | null>(null), [fresh, setFresh] = useState(false);
  if (!services) return <PageSkeleton />;
  const set = (id: string, patch: Partial<Service>) => setServices(services.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const num = (id: string, k: keyof Service, factor = 1) => (e: React.ChangeEvent<HTMLInputElement>) => set(id, { [k]: Math.round(Number(e.target.value) * factor) } as Partial<Service>);
  const cents = (v: string) => (v.trim() === "" ? null : Math.round(Number(v.replace(",", ".")) * 100));

  const gaps = new Set(services.filter((s) => s.is_active).map((s) => s.buffer_after_min)), gap = gaps.size === 1 ? [...gaps][0] : null;
  const space = (minutes: number) => run(async () => {
    await api("/settings/battement", { method: "PUT", body: { minutes } });
    const put = (l: Service[] | null) => l?.map((s) => (s.is_active ? { ...s, buffer_after_min: minutes } : s)) ?? null;
    saved.current = put(saved.current); setServices(put);
  }, "Enregistré pour toutes vos prestations. Les rendez-vous déjà pris ne bougent pas.");

  const save = async (s: Service) => {
    const kept = s.extras?.filter((x) => x.name.trim());
    await api(`/settings/services/${s.id}`, { method: "PUT", body: s });
    const extras = kept && differs(kept, saved.current?.find((x) => x.id === s.id)?.extras ?? []) ? await api<Draft[]>(`/services/${s.id}/extras`, { method: "PUT", body: kept }) : kept ?? s.extras;
    const now = { ...s, extras };
    saved.current = saved.current?.map((x) => (x.id === s.id ? now : x)) ?? null;
    setServices((l) => l?.map((x) => (x.id === s.id ? now : x)) ?? l);
  };
  const add = () => run(async () => {
    const resources = await api<{ id: string }[]>("/settings/resources");
    const price = cents(adding.price);
    if (price !== null && (Number.isNaN(price) || price < 0)) throw new Error("Prix invalide.");
    await api("/settings/services", { method: "POST", body: {
      key: serviceKey(adding.name, services.map((s) => s.key)), name: adding.name.trim(), meeting_type: services[0]?.meeting_type ?? "at_location",
      duration_min: adding.duration, slot_interval_min: 15, buffer_after_min: services[0]?.buffer_after_min ?? 0, min_notice_min: 60, price_cents: price, price_from: false,
      resource_ids: resources.map((r) => r.id),
    } });
    setAdding({ name: "", duration: 30, price: "" }); setFresh(false);
    await load();
  }, "Prestation ajoutée : elle est proposée tout de suite aux clients.");

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-ink-muted">Touchez une prestation pour changer son prix, sa durée ou son nom.</p>
        <Button className="shrink-0" variant={fresh ? "secondary" : "primary"} aria-expanded={fresh} onClick={() => setFresh(!fresh)}>{fresh ? "Fermer" : <><Plus aria-hidden className="h-4 w-4" />Ajouter</>}</Button>
      </div>
      {fresh && <Card>
        <form aria-label="Ajouter une prestation" className="grid items-end gap-3 sm:grid-cols-[1fr_120px_120px_auto]" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <Field label="Nom"><Input required minLength={2} maxLength={120} value={adding.name} placeholder="Ex. Première visite" onChange={(e) => setAdding({ ...adding, name: e.target.value })} /></Field>
          <Field label="Durée (min)"><Input required type="number" min={5} max={600} step={5} value={adding.duration} onChange={(e) => setAdding({ ...adding, duration: Number(e.target.value) })} /></Field>
          <Field label="Prix (€)"><Input inputMode="decimal" value={adding.price} placeholder="35" onChange={(e) => setAdding({ ...adding, price: e.target.value })} /></Field>
          <Button type="submit" loading={busy}>Ajouter la prestation</Button>
        </form>
      </Card>}
      {services.some((s) => s.is_active) && <Card className="grid items-center gap-3 !py-4 sm:grid-cols-[1fr_auto]">
        <label htmlFor="battement"><span className="block font-semibold">Temps entre deux rendez-vous</span><span className="block text-sm text-ink-muted">Rangement, trajet : gardé libre après chaque rendez-vous, pour toutes vos prestations.</span></label>
        <Select id="battement" value={gap === null ? "" : String(gap)} onChange={(e) => space(Number(e.target.value))}>
          {gap === null && <option value="" disabled>Différent selon la prestation</option>}
          {[...new Set([0, 5, 10, 15, 20, 30, 45, 60, ...(gap === null ? [] : [gap])])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n ? durationLabel(n) : "Aucun"}</option>)}
        </Select>
      </Card>}
      <datalist id="rubriques">{[...new Set(services.map((s) => s.category).filter(Boolean))].map((c) => <option key={c} value={c!} />)}</datalist>
      <ul className="space-y-3">{services.map((s) => {
        const on = open === s.id, before = saved.current?.find((x) => x.id === s.id), dirty = !!before && differs(s, before);
        return (
        <li key={s.id} className="rounded-card bg-surface shadow-card">
          <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : s.id)} className="press-soft flex min-h-16 w-full items-center gap-3 rounded-card px-5 py-3 text-left">
            <span className="min-w-0 flex-1"><span className={cx("block font-semibold leading-snug", !s.is_active && "text-ink-muted")}>{s.name}</span><span className="block text-sm text-ink-muted">{durationLabel(s.duration_min)}{priceLabel(s) ? `, ${priceLabel(s)}` : ", prix non affiché"}</span></span>
            {dirty && !on ? <Badge tone="warning">À enregistrer</Badge> : !s.is_active && <Badge>Masquée</Badge>}
            <ChevronDown aria-hidden className={cx("h-5 w-5 shrink-0 text-ink-muted transition-transform", on && "rotate-180")} />
          </button>
          {on && <div className="space-y-4 border-t border-line p-5">
          <div className="flex items-center justify-between gap-3">
            <Input className="max-w-md font-semibold" value={s.name} onChange={(e) => set(s.id, { name: e.target.value })} aria-label="Nom de la prestation" />
            <Checkbox checked={s.is_active} onChange={(e) => set(s.id, { is_active: e.target.checked })} label="En ligne" className="shrink-0" />
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Field label="Durée (min)"><Input type="number" min={5} max={600} step={5} value={s.duration_min} onChange={num(s.id, "duration_min")} /></Field>
            <Field label="Prix (€)"><PriceInput cents={s.price_cents} onChange={(c) => set(s.id, { price_cents: c })} /></Field>
            <div className="col-span-2 flex items-end pb-2">
              <Checkbox checked={s.price_from} onChange={(e) => set(s.id, { price_from: e.target.checked })} label="Prix « à partir de » (varie selon la demande)" />
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-[1fr_233px]"><Field label="Description"><Input value={s.description ?? ""} onChange={(e) => set(s.id, { description: e.target.value })} /></Field>
            <Field label="Rubrique" hint="Pour ranger vos prestations par famille sur votre page." optional><Input list="rubriques" maxLength={60} value={s.category ?? ""} onChange={(e) => set(s.id, { category: e.target.value || null })} /></Field></div>
          {s.extras && <ExtraEditor list={s.extras} onChange={(extras) => set(s.id, { extras })} />}
          <details className="rounded-control border border-line p-3">
            <summary className="cursor-pointer text-sm font-medium">Réglages avancés</summary>
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
              <Field label="Type">
                <Select value={s.meeting_type} onChange={(e) => set(s.id, { meeting_type: e.target.value })}>
                  {Object.entries(MEETING_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </Select>
              </Field>
              <Field label="Battement après (min)" hint="Trajet, rangement…"><Input type="number" min={0} max={240} value={s.buffer_after_min} onChange={num(s.id, "buffer_after_min")} /></Field>
              <Field label="Intervalle des créneaux (min)"><Input type="number" min={5} max={240} value={s.slot_interval_min} onChange={num(s.id, "slot_interval_min")} /></Field>
              <Field label="Délai minimum (heures)"><Input type="number" min={0} value={s.min_notice_min / 60} onChange={num(s.id, "min_notice_min", 60)} /></Field>
              <Field label="Réservable jusqu'à (jours)"><Input type="number" min={1} max={365} value={s.max_horizon_days} onChange={num(s.id, "max_horizon_days")} /></Field>
              <Field label="Mention sans montant" hint="Si aucun prix : « Gratuit », « Sur devis »…"><Input value={s.price_display ?? ""} onChange={(e) => set(s.id, { price_display: e.target.value || null })} /></Field>
            </div>
          </details>
          {failed === s.id && feedback}
          <Button loading={busy} onClick={() => { setFailed(s.id); run(() => save(s), "Prestation enregistrée."); }}>Enregistrer</Button>
          </div>}
        </li>); })}</ul>
      <p className="text-sm text-ink-muted">Si votre parcours commence par « Quelle prestation souhaitez-vous ? », vos clients choisissent dans cette liste. Sinon, la prestation dépend de leurs réponses. Une prestation masquée ne se réserve plus.</p>
      {!failed && <div className="sticky bottom-4">{feedback}</div>}
    </div>
  );
}

type TimeOff = { id: string; resource_id: string | null; resource_name?: string | null; hr?: boolean; starts_at: string; ends_at: string; reason: string | null };

function TimeOffTab() {
  const me = useMe();
  const [rows, setRows] = useState<TimeOff[] | null>(null);
  const [form, setForm] = useState({ start: "", end: "", reason: "" });
  const { busy, run, feedback } = useSaver();
  const load = useCallback(() => api<TimeOff[]>("/settings/time-off").then(setRows), []);
  useEffect(() => { load(); }, [load]);
  useVeanio(load);

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <h2 className="font-semibold">Fermer l&apos;entreprise</h2>
        <p className="mb-3 mt-1 text-sm text-ink-muted">Pour tout le monde. Le congé d&apos;une seule personne se note dans <a className="underline" href={withBase("/app/employes?onglet=planning")}>Employés</a>.</p>
        <form className="space-y-3" onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await api("/settings/time-off", { method: "POST", body: { starts_at: new Date(form.start).toISOString(), ends_at: new Date(form.end).toISOString(), reason: form.reason || null } });
            setForm({ start: "", end: "", reason: "" });
            await load();
          }, "Période bloquée : aucun créneau ne sera proposé.");
        }}>
          <Field label="Début"><Input required type="datetime-local" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></Field>
          <Field label="Fin"><Input required type="datetime-local" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} /></Field>
          <Field label="Motif (interne)"><Input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Congés, chantier…" /></Field>
          {feedback}
          <Button type="submit" loading={busy}>Bloquer</Button>
        </form>
      </Card>
      <Card>
        <h2 className="mb-3 font-semibold">Périodes à venir</h2>
        {!rows ? <PageSkeleton rows={3} /> : rows.length === 0 ? <p className="text-sm text-ink-muted">Aucune.</p> : (
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span><span className="block font-medium">{r.resource_id ? r.resource_name ?? "Une personne" : "Toute l'entreprise"}</span><span className="first-letter:uppercase">{fmtDateTime(r.starts_at, me.tenant.timezone)}</span> → {fmtDateTime(r.ends_at, me.tenant.timezone)}{r.reason && <span className="text-ink-muted"> · {r.reason}</span>}</span>
                {r.hr ? <a className="press inline-flex min-h-11 shrink-0 items-center px-2 underline underline-offset-2" href={withBase("/app/employes?onglet=planning")}>Gérer</a> : <Button variant="ghost" onClick={() => run(async () => { await api(`/settings/time-off/${r.id}`, { method: "DELETE" }); await load(); }, "Période supprimée.")}>Supprimer</Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
