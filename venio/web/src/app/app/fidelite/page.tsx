"use client";
import { CheckCircle2, Copy, Eye, Gift, MessageSquare, Plus, QrCode, RotateCcw, Search, Stamp, Undo2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CardFlat, LoyaltyCard3D } from "@/components/loyalty/LoyaltyCard";
import { palette, type Business, type Finish, type Pattern, type ProgramFace } from "@/components/loyalty/model";
import { QrScanner } from "@/components/loyalty/QrScanner";
import { useQuality } from "@/components/loyalty/quality";
import { Alert, Badge, Button, Card, CardHeader, Checkbox, ConfirmDialog, Field, Input, Modal, Select, Switch, Tabs, Textarea, cx, useToast } from "@/components/ui";
import { PAYS } from "@/langues/langue";
import { ApiError, api, errorMessage } from "@/lib/api";
import { useVeanio } from "@/lib/veanio";
import { PageSkeleton } from "@/components/motion";

type Program = ProgramFace & { enabled: boolean; winback_enabled: boolean; winback_days: number; join_url?: string; slug?: string; business?: Business;
  stats?: { cards: number; balance: number; sms: number }; wallet?: { google: boolean; apple: boolean } };
type Entry = { id: string; kind: string; amount_cents: number; stamps: number; note: string | null; created_at: string; author?: string | null; cancelled?: boolean; cancellable?: boolean };
type CardD = { id: string; token: string; number: string; balance_cents: number; stamps: number; visits: number; last_visit_at: string | null;
  sms_consent: boolean; first_name: string; last_name: string | null; email: string | null; phone: string | null; url: string; entries?: Entry[] };

const eur = (c: number) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const DEMO = process.env.NEXT_PUBLIC_VENIO_DEMO === "1";

export default function LoyaltyPage() {
  const toast = useToast();
  const [tab, setTab] = useState<"scan" | "cartes" | "studio">("scan");
  const [program, setProgram] = useState<Program | null>(null);
  const [card, setCard] = useState<CardD | null>(null);
  const loadProgram = useCallback(() => api<Program>("/loyalty/program").then(setProgram).catch((e) => toast(errorMessage(e), "error")), [toast]);
  useEffect(() => { loadProgram(); }, [loadProgram]);
  useVeanio(loadProgram);
  // Lien de carte ouvert depuis l'appareil photo (QR code) : /app/fidelite?c=…
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("c");
    if (c) api<CardD>(`/loyalty/scan?c=${encodeURIComponent(c)}`).then(setCard).catch((e) => toast(errorMessage(e), "error"));
  }, [toast]);
  const openCard = (id: string) => api<CardD>(`/loyalty/cards/${id}`).then(setCard).catch((e) => toast(errorMessage(e), "error"));

  if (!program) return <PageSkeleton />;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Fidélité</h1>
        {program.enabled ? <Badge tone="good">{program.mode === "cagnotte" ? `Cashback ${program.percent} %` : `${program.stamps_goal} tampons`}</Badge> : <Badge tone="warning">Non publié</Badge>}
      </div>
      {!program.enabled && <Alert kind="info">Choisissez votre mode (tampons ou cashback) dans l&apos;onglet Ma carte, puis publiez.</Alert>}
      <Tabs label="Fidélité" value={tab} onChange={(v) => { setTab(v); setCard(null); }}
        items={[{ value: "scan", label: "Scanner" }, { value: "cartes", label: "Cartes", count: program.stats?.cards }, { value: "studio", label: "Ma carte" }]} />
      {card ? <CardPanel card={card} program={program} onChange={(c) => { setCard(c); loadProgram(); }} onClose={() => setCard(null)} />
        : tab === "scan" ? <Scanner onCard={setCard} />
        : tab === "cartes" ? <><JoinCard program={program} /><Cards onOpen={openCard} onCreated={(c) => { setCard(c); loadProgram(); }} /></>
        : <Studio program={program} onSaved={setProgram} />}
    </div>
  );
}

function Scanner({ onCard }: { onCard: (c: CardD) => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const lookup = async (value: string): Promise<string | void> => {
    try { const c = await api<CardD>(`/loyalty/scan?c=${encodeURIComponent(value)}`); setTimeout(() => onCard(c), 380); }
    catch (e) { return errorMessage(e); }
  };
  return (
    <Card>
      <CardHeader title="Scanner une carte" description="Le client présente le QR code de sa carte. Rien n'est crédité tant que vous n'avez pas validé." />
      <QrScanner onCode={lookup} hint="Visez le QR code de la carte du client." />
      <form className="mt-6 max-w-sm space-y-1.5" onSubmit={async (e) => { e.preventDefault(); setError((await lookup(code.trim())) || ""); }}>
        <label htmlFor="numero-carte" className="text-sm font-medium text-ink">Ou tapez le numéro de carte</label>
        <div className="flex gap-2">
          <Input id="numero-carte" inputMode="numeric" autoComplete="off" placeholder="1234 5678" value={code} onChange={(e) => { setCode(e.target.value); setError(""); }} invalid={!!error} />
          <Button type="submit" variant="secondary" className="h-auto!" disabled={!code.trim()} icon={<Search className="h-4 w-4" />}>Ouvrir</Button>
        </div>
        {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      </form>
    </Card>
  );
}

function Cards({ onOpen, onCreated }: { onOpen: (id: string) => void; onCreated: (c: CardD) => void }) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [cards, setCards] = useState<CardD[] | null>(null);
  const [form, setForm] = useState<{ first_name: string; last_name: string; phone: string; email: string; sms_consent: boolean } | null>(null), [seen, setSeen] = useState(0);
  useVeanio(() => setSeen((n) => n + 1));
  useEffect(() => {
    const t = setTimeout(() => api<{ cards: CardD[] }>(`/loyalty/cards${q ? `?q=${encodeURIComponent(q)}` : ""}`).then((r) => setCards(r.cards)).catch(() => setCards([])), 250);
    return () => clearTimeout(t);
  }, [q, seen]);
  const create = async () => {
    if (!form) return;
    try { onCreated(await api<CardD>("/loyalty/cards", { method: "POST", body: { ...form, email: form.email || null, phone: form.phone || null } })); toast("Carte créée"); }
    catch (e) { toast(errorMessage(e), "error"); }
  };
  return (
    <div className="space-y-4">
      {form ? (
        <Card>
          <CardHeader title="Nouvelle carte de fidélité" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Prénom"><Input value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} /></Field>
            <Field label="Nom"><Input value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} /></Field>
            <Field label="Mobile"><Input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="Email"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          </div>
          {PAYS === "FR" && <div className="mt-3"><Checkbox label="Le client accepte de recevoir un SMS s'il n'est pas revenu depuis longtemps (désinscription possible depuis sa carte)"
            checked={form.sms_consent} onChange={(e) => setForm({ ...form, sms_consent: e.target.checked })} /></div>}
          <div className="mt-4 flex gap-2"><Button onClick={create}>Créer la carte</Button><Button variant="secondary" onClick={() => setForm(null)}>Annuler</Button></div>
        </Card>
      ) : <Button icon={<Plus className="h-4 w-4" />} onClick={() => setForm({ first_name: "", last_name: "", phone: "", email: "", sms_consent: false })}>Nouvelle carte</Button>}
      <Input aria-label="Rechercher une carte" placeholder="Nom, téléphone, email ou numéro de carte" value={q} onChange={(e) => setQ(e.target.value)} />
      {!cards ? <PageSkeleton rows={3} /> : cards.length === 0 ? <p className="text-sm text-ink-muted">Aucune carte pour l&apos;instant.</p> : (
        <ul className="divide-y divide-line rounded-card bg-surface shadow-card">
          {cards.map((c) => (
            <li key={c.id}><button type="button" onClick={() => onOpen(c.id)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-sunken">
              <span><span className="block font-medium text-ink">{c.first_name} {c.last_name ?? ""}</span>
                <span className="block text-sm text-ink-muted">N° {c.number} · {c.visits} passage{c.visits > 1 ? "s" : ""}</span></span>
              <span className="tabular text-right text-sm font-semibold text-ink">{c.balance_cents ? eur(c.balance_cents) : `${c.stamps} tampon${c.stamps > 1 ? "s" : ""}`}</span>
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

type Op = { path: "earn" | "redeem"; body: Record<string, unknown>; ok: (c: Credited) => string };
type Credited = CardD & { credited_cents?: number };

function CardPanel({ card, program, onChange, onClose }: { card: CardD; program: Program; onChange: (c: CardD) => void; onClose: () => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [landing, setLanding] = useState<number | null>(null);
  const [retry, setRetry] = useState<Op | null>(null);      // réseau coupé : même demande, jamais comptée deux fois
  const [again, setAgain] = useState<Op | null>(null);      // déjà créditée il y a moins d'une minute
  const [spend, setSpend] = useState(false);
  const [undo, setUndo] = useState<Entry | null>(null);
  const cents = Math.round(parseFloat(amount.replace(/\s/g, "").replace(",", ".")) * 100);
  const run = async (op: Op) => {
    setBusy(true); setRetry(null); setAgain(null);
    try {
      const c = await api<Credited>(`/loyalty/cards/${card.id}/${op.path}`, { method: "POST", body: op.body });
      setLanding(op.path === "earn" && program.mode === "tampons" ? Math.min(c.stamps, program.stamps_goal) - 1 : null);
      onChange(c); setAmount(""); setDone(op.ok(c)); navigator.vibrate?.(35);
    } catch (e) {
      if (e instanceof ApiError && e.code === "recent_credit") setAgain({ ...op, body: { ...op.body, confirm: true } });
      else if (e instanceof ApiError && (e.status === 0 || e.status >= 500)) setRetry(op);
      else toast(errorMessage(e), "error");
    } finally { setBusy(false); }
  };
  const id = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`);
  const earn = () => run({ path: "earn", body: { request_id: id(), ...(program.mode === "cagnotte" ? { amount_cents: cents } : {}) },
    ok: (c) => (program.mode === "cagnotte" ? `${eur(c.credited_cents ?? 0)} ajoutés à la cagnotte` : `Tampon ajouté : ${c.stamps} / ${program.stamps_goal}`) });
  const redeem = () => { setSpend(false); run({ path: "redeem", body: { request_id: id() }, ok: () => (program.mode === "cagnotte" ? "Cagnotte utilisée" : `Récompense remise : ${program.reward_label}`) }); };
  const cancel = async () => {
    if (!undo) return;
    setBusy(true);
    try { onChange(await api<CardD>(`/loyalty/cards/${card.id}/entries/${undo.id}/cancel`, { method: "POST" })); setLanding(null); setDone(""); toast("Opération annulée"); }
    catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(false); setUndo(null); }
  };
  const share = `Votre carte de fidélité : ${card.url}`;
  const goal = program.stamps_goal, canSpend = program.mode === "cagnotte" ? card.balance_cents > 0 : card.stamps >= goal;
  return (
    <div className="space-y-4">
      <button type="button" className="min-h-11 text-sm font-medium text-ink-muted" onClick={onClose}>← Carte suivante</button>
      <Card>
        <div className="grid items-center gap-5 md:grid-cols-[minmax(0,13fr)_minmax(0,21fr)]">
          <div className="mx-auto w-full max-w-[340px]"><CardFlat business={program.business ?? { name: "", logo_url: null, color: null }} program={program} card={card} landing={landing} /></div>
          <div>
            <p className="text-xl font-semibold text-ink">{card.first_name} {card.last_name ?? ""}</p>
            <p className="text-sm text-ink-muted">N° {card.number.slice(0, 4)} {card.number.slice(4)} · {card.visits} passage{card.visits > 1 ? "s" : ""}{card.phone && ` · ${card.phone}`}</p>
            <div className="mt-4 grid gap-2.5" aria-live="polite">
              {done && <p key={done} className="lc-pop flex items-center gap-2 rounded-control bg-success-soft px-3 py-2.5 font-semibold text-success"><CheckCircle2 aria-hidden className="h-5 w-5 shrink-0" />{done}</p>}
              {retry && <Alert kind="warning" title="Pas de réponse du serveur">Vous pouvez réessayer sans risque : ce passage ne sera jamais compté deux fois.<Button size="sm" variant="secondary" className="mt-2 h-11!" loading={busy} onClick={() => run(retry)} icon={<RotateCcw className="h-4 w-4" />}>Réessayer</Button></Alert>}
              {!program.enabled && <Alert kind="info">Publiez votre programme dans l&apos;onglet Ma carte pour créditer des passages.</Alert>}
              {!done && program.mode === "cagnotte" && <Field label={`Montant de l'achat (${program.percent} % crédités)`}><Input inputMode="decimal" placeholder="45,00" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>}
              {retry ? null : !done ? <Button size="lg" loading={busy} disabled={!program.enabled || (program.mode === "cagnotte" && !(cents > 0))} onClick={earn} icon={<Stamp className="h-5 w-5" />}>
                {program.mode === "cagnotte" ? (cents > 0 ? `Créditer ${eur(Math.floor(cents * program.percent / 100))}` : "Créditer la cagnotte") : "Ajouter un tampon"}</Button>
                : <Button size="lg" onClick={onClose}>Terminé</Button>}
              <Button size="lg" variant="secondary" disabled={busy || !canSpend} icon={<Gift className="h-5 w-5" />} onClick={() => setSpend(true)}>
                {program.mode === "cagnotte" ? `Utiliser la cagnotte (${eur(card.balance_cents)})` : canSpend ? `Remettre : ${program.reward_label}` : `Récompense à ${goal} tampons`}</Button>
            </div>
          </div>
        </div>
      </Card>
      <Modal open={!!again} onClose={() => setAgain(null)} title="Créditer une seconde fois ?" size="sm"
        footer={<><Button variant="secondary" onClick={() => setAgain(null)}>Non, ne rien ajouter</Button><Button loading={busy} onClick={() => again && run(again)}>Oui, créditer encore</Button></>}>
        Cette carte vient d&apos;être créditée il y a moins d&apos;une minute.
      </Modal>
      <Modal open={spend} onClose={() => setSpend(false)} title={program.mode === "cagnotte" ? "Utiliser la cagnotte ?" : "Remettre la récompense ?"} size="sm"
        footer={<><Button variant="secondary" onClick={() => setSpend(false)}>Annuler</Button><Button loading={busy} onClick={redeem}>Confirmer</Button></>}>
        {program.mode === "cagnotte" ? `${eur(card.balance_cents)} seront déduits de la carte de ${card.first_name}. Pensez à les retirer du montant à payer.` : `${program.reward_label} pour ${card.first_name} : ${goal} tampons seront retirés de sa carte.`}
      </Modal>
      <ConfirmDialog open={!!undo} onCancel={() => setUndo(null)} onConfirm={cancel} busy={busy} title="Annuler cette opération ?" confirmLabel="Annuler l'opération">
        « {undo?.note} » sera compensée par une opération inverse. Les deux restent visibles dans l&apos;historique.
      </ConfirmDialog>
      <Card>
        <CardHeader title="Envoyer la carte au client" description="Il l'ouvre sur son téléphone et peut l'ajouter à Google Wallet ou Apple Wallet." />
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={() => { navigator.clipboard?.writeText(card.url); toast("Lien copié"); }}>Copier le lien</Button>
          {card.phone && <a className="inline-flex items-center gap-1.5 rounded-control border border-line-strong bg-surface px-3 py-2 text-sm font-medium" href={`sms:${card.phone}?body=${encodeURIComponent(share)}`}><MessageSquare className="h-4 w-4" />Par SMS</a>}
          {card.email && <a className="inline-flex items-center gap-1.5 rounded-control border border-line-strong bg-surface px-3 py-2 text-sm font-medium" href={`mailto:${card.email}?subject=${encodeURIComponent("Votre carte de fidélité")}&body=${encodeURIComponent(share)}`}>Par email</a>}
          <a className="inline-flex items-center gap-1.5 rounded-control border border-line-strong bg-surface px-3 py-2 text-sm font-medium" href={card.url} target="_blank" rel="noreferrer"><QrCode className="h-4 w-4" />Voir la carte</a>
        </div>
        {PAYS === "FR" && <div className="mt-4"><Switch checked={card.sms_consent} disabled={DEMO}
          onChange={async (v) => { try { onChange(await api<CardD>(`/loyalty/cards/${card.id}`, { method: "PATCH", body: { sms_consent: v } })); } catch (e) { toast(errorMessage(e), "error"); } }}
          label="SMS de relance" description="Le client a accepté d'être relancé par SMS s'il ne revient pas." /></div>}
      </Card>
      {!!card.entries?.length && (
        <Card>
          <CardHeader title="Historique" description="Chaque opération garde son auteur. Une erreur se corrige pendant 24 h." />
          <ul className="divide-y divide-line text-sm">{card.entries.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 py-2.5"><span className="min-w-0"><span className={cx(e.cancelled && "line-through opacity-70")}>{e.note}</span><span className="block text-xs text-ink-muted">{new Date(e.created_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}{e.author && ` · ${e.author}`}{e.cancelled && " · annulé"}</span></span>
              <span className="flex shrink-0 items-center gap-1"><span className="tabular font-medium">{e.amount_cents ? `${e.amount_cents > 0 ? "+" : ""}${eur(e.amount_cents)}` : e.stamps ? `${e.stamps > 0 ? "+" : ""}${e.stamps} tampon${Math.abs(e.stamps) > 1 ? "s" : ""}` : ""}</span>
                {e.cancellable && <button type="button" onClick={() => setUndo(e)} aria-label={`Annuler : ${e.note}`} title="Annuler" className="grid h-11 w-11 place-items-center rounded-control text-ink-muted hover:bg-sunken"><Undo2 aria-hidden className="h-4 w-4" /></button>}</span></li>
          ))}</ul>
        </Card>
      )}
    </div>
  );
}

const COLORS = ["#14213D", "#1F4E5F", "#1F6B4A", "#7A1F3D", "#5B3A8C", "#8A4B16", "#2B2B2E", "#E9DFCF"];
const FINISHES: { value: Finish; label: string; text: string }[] = [
  { value: "mat", label: "Mat", text: "Sobre, grain fin" }, { value: "metal", label: "Métal brossé", text: "Reflets satinés" }, { value: "verre", label: "Verre", text: "Bords lumineux" }];
const PATTERNS: { value: Pattern; label: string }[] = [{ value: "fil", label: "Le fil" }, { value: "lignes", label: "Lignes" }, { value: "aucun", label: "Aucun" }];
const FIELDS = ["enabled", "mode", "percent", "stamps_goal", "reward_label", "winback_enabled", "winback_days", "card_title", "card_finish", "card_color", "card_pattern", "terms"] as const;
const pick = (p: Program) => Object.fromEntries(FIELDS.map((k) => [k, p[k] ?? (k === "card_finish" ? "mat" : k === "card_pattern" ? "fil" : "")])) as unknown as Pick<Program, (typeof FIELDS)[number]>;

/** Studio de la carte : tout se règle à gauche, l'aperçu (le même composant que chez le client) suit en direct. */
function Studio({ program, onSaved }: { program: Program; onSaved: (p: Program) => void }) {
  const toast = useToast();
  const { quality } = useQuality();
  const saved = useMemo(() => pick(program), [program]);
  const [f, setF] = useState(saved);
  const [flipped, setFlipped] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setF(saved); }, [saved]);
  const dirty = JSON.stringify(f) !== JSON.stringify(saved);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const publish = async (enabled: boolean) => {
    if (f.mode === "tampons" && !(f.stamps_goal >= 2 && f.stamps_goal <= 50)) { toast("Choisissez entre 2 et 50 tampons.", "error"); return; }
    if (f.mode === "cagnotte" && !(f.percent >= 1 && f.percent <= 50)) { toast("Choisissez un pourcentage entre 1 et 50.", "error"); return; }
    if (!f.reward_label.trim()) { toast("Indiquez la récompense.", "error"); return; }
    setBusy(true);
    try { onSaved({ ...program, ...(await api<Program>("/loyalty/program", { method: "PUT", body: { ...f, enabled } })) }); toast(enabled ? "Carte publiée" : "Programme mis en pause"); }
    catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(false); }
  };
  const business = program.business ?? { name: "Votre commerce", logo_url: null, color: null };
  const color = (f.card_color || business.color || "#14213D").toUpperCase();
  const adjusted = palette(business, { ...f, card_color: color }).bg.toUpperCase() !== color;
  const goal = Number(f.stamps_goal) || 2;
  const demo = { number: "12345678", first_name: "Camille", stamps: Math.max(1, Math.round(goal * 0.6)), balance_cents: 1250 };
  const step = (n: number, title: string, children: React.ReactNode) => (
    <section className="border-t border-line pt-5 first:border-0 first:pt-0"><h3 className="mb-3 flex items-center gap-2.5 font-semibold text-ink"><span aria-hidden className="grid h-6 w-6 place-items-center rounded-full bg-ink text-xs text-white">{n}</span>{title}</h3><div className="grid gap-4">{children}</div></section>
  );
  const tile = (on: boolean) => cx("min-h-14 rounded-card border px-3 py-2 text-left text-sm transition-colors", on ? "border-ink bg-sunken ring-1 ring-ink" : "border-line-strong bg-surface hover:border-ink/50");
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,21fr)_minmax(0,13fr)]">
      <div className="lg:order-2"><div className="lg:sticky lg:top-6">
        <div className="mx-auto max-w-[380px] rounded-[1.4rem] border border-line bg-paper px-5 pb-2 pt-4">
          <div className="mb-3 flex min-h-11 items-center justify-between gap-2"><span className="inline-flex items-center gap-1.5 text-sm font-medium text-ink"><Eye aria-hidden className="h-4 w-4" />Aperçu client</span>
            <Button size="sm" variant="secondary" className="h-10!" icon={<RotateCcw aria-hidden className="h-4 w-4" />} onClick={() => setFlipped(!flipped)}>{flipped ? "Recto" : "Verso"}</Button></div>
          <LoyaltyCard3D business={business} program={{ ...f, stamps_goal: goal }} card={demo} quality={quality} flipped={flipped} onFlip={setFlipped}
            qr={<span className="lc-qr-example"><QrCode aria-hidden className="mx-auto h-1/2 w-1/2" />Exemple : chaque client a son propre QR code</span>} />
          <p className="pb-3 text-center text-xs text-ink-muted">Client et progression fictifs, pour l&apos;aperçu.</p>
        </div>
      </div></div>
      <Card className="lg:order-1">
        <div className="grid gap-6">
          {step(1, "Nom et logo", <>
            <Field label="Nom de la carte" optional hint="Affiché sous le nom de votre commerce."><Input maxLength={40} value={f.card_title ?? ""} onChange={(e) => set("card_title", e.target.value)} placeholder="Carte de fidélité" /></Field>
            <p className="text-sm text-ink-muted">{business.logo_url ? "Votre logo vient de Ma page." : "Aucun logo pour le moment."} <a className="font-medium text-ink underline" href="/app/ma-page">{business.logo_url ? "Changer le logo" : "Ajouter un logo"}</a></p>
          </>)}
          {step(2, "Apparence", <>
            <div role="group" aria-label="Couleur de la carte"><p className="mb-2 text-sm font-medium text-ink">Couleur</p>
              <div className="flex flex-wrap items-center gap-2.5">
                {COLORS.map((c) => <button key={c} type="button" aria-label={`Couleur ${c}`} aria-pressed={color === c} onClick={() => set("card_color", c)} className={cx("h-11 w-11 rounded-full border border-black/15", color === c && "ring-2 ring-ink ring-offset-2")} style={{ background: c }} />)}
                <label className="relative grid h-11 cursor-pointer place-items-center rounded-full border border-line-strong px-4 text-sm font-medium">Autre<input type="color" aria-label="Autre couleur" value={color.toLowerCase()} onChange={(e) => set("card_color", e.target.value.toUpperCase())} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" /></label>
                {f.card_color && business.color && <button type="button" className="min-h-11 text-sm font-medium text-ink-muted underline" onClick={() => set("card_color", "")}>Couleur de ma page</button>}
              </div>
              {adjusted && <p className="mt-2 text-xs text-ink-muted">Teinte légèrement foncée pour que le texte reste lisible.</p>}</div>
            <div role="group" aria-label="Matière"><p className="mb-2 text-sm font-medium text-ink">Matière</p>
              <div className="grid grid-cols-3 gap-2">{FINISHES.map((x) => <button key={x.value} type="button" aria-pressed={f.card_finish === x.value} onClick={() => set("card_finish", x.value)} className={tile(f.card_finish === x.value)}><span className="block font-medium text-ink">{x.label}</span><span className="block text-xs text-ink-muted">{x.text}</span></button>)}</div></div>
            <div role="group" aria-label="Motif"><p className="mb-2 text-sm font-medium text-ink">Motif</p>
              <div className="grid grid-cols-3 gap-2">{PATTERNS.map((x) => <button key={x.value} type="button" aria-pressed={f.card_pattern === x.value} onClick={() => set("card_pattern", x.value)} className={cx(tile(f.card_pattern === x.value), "min-h-11! font-medium text-ink")}>{x.label}</button>)}</div></div>
          </>)}
          {step(3, "Règle et avantage", <>
            <Field label="Fonctionnement"><Select value={f.mode} onChange={(e) => set("mode", e.target.value as Program["mode"])}>
              <option value="tampons">Tampons : une récompense au bout de N passages</option><option value="cagnotte">Cashback : un pourcentage de chaque achat crédité en euros</option></Select></Field>
            {f.mode !== saved.mode && !!program.stats?.cards && <Alert kind="warning">Vos {program.stats.cards} cartes gardent leurs tampons et cagnottes actuels, mais seul le nouveau mode sera affiché et crédité.</Alert>}
            {f.mode === "tampons" ? <div className="grid gap-4 sm:grid-cols-[144px_1fr]">
              <Field label="Tampons"><Input type="number" inputMode="numeric" min={2} max={50} value={f.stamps_goal || ""} onChange={(e) => set("stamps_goal", Number(e.target.value))} /></Field>
              <Field label="Récompense"><Input maxLength={80} value={f.reward_label} onChange={(e) => set("reward_label", e.target.value)} placeholder="Une coupe offerte" /></Field></div>
              : <Field label="Pourcentage crédité (%)" hint={`Exemple : ${f.percent || 0} % d'un achat de 40 € = ${eur(40 * (f.percent || 0))} dans la cagnotte.`}><Input type="number" inputMode="numeric" min={1} max={50} value={f.percent || ""} onChange={(e) => set("percent", Number(e.target.value))} /></Field>}
            <Field label="Conditions" optional hint="Visibles par le client sous sa carte."><Textarea maxLength={300} value={f.terms ?? ""} onChange={(e) => set("terms", e.target.value)} placeholder="Un tampon par visite, non cumulable avec les promotions." /></Field>
          </>)}
          {/* Relance payée par les crédits SMS de Veanio : pas proposée hors de France. */}
          {PAYS === "FR" && step(4, "Faire revenir vos clients", <>
            <Switch checked={f.winback_enabled} onChange={(v) => set("winback_enabled", v)} label="Relance par SMS" description="Le client qui a une cagnotte ou des tampons et ne revient pas reçoit un SMS (une fois, en journée, hors dimanche, s'il l'a accepté). Consomme vos crédits SMS." />
            {f.winback_enabled && <Field label="Relancer après (jours sans visite)"><Input type="number" inputMode="numeric" min={14} max={365} value={f.winback_days || ""} onChange={(e) => set("winback_days", Number(e.target.value))} /></Field>}
          </>)}
          <p className="text-xs text-ink-muted">Wallet : Google {program.wallet?.google ? "activé" : "bientôt disponible"} · Apple {program.wallet?.apple ? "activé" : "bientôt disponible"}. Sans Wallet, la carte s&apos;ouvre par son lien.</p>
          <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap items-center justify-between gap-3 rounded-b-card border-t border-line bg-surface px-5 py-3.5">
            <Badge dot tone={dirty ? "warning" : program.enabled ? "good" : "neutral"}>{dirty ? "Modifications non publiées" : program.enabled ? "Carte en ligne" : "Pas encore publiée"}</Badge>
            <div className="flex flex-wrap gap-2">
              {dirty && <Button variant="ghost" onClick={() => setF(saved)}>Tout annuler</Button>}
              {program.enabled && !dirty && <Button variant="secondary" loading={busy} onClick={() => publish(false)}>Mettre en pause</Button>}
              {(dirty || !program.enabled) && <Button loading={busy} onClick={() => publish(true)}>{program.enabled ? "Publier les modifications" : "Publier la carte"}</Button>}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

function JoinCard({ program }: { program: Program }) {
  const toast = useToast();
  if (!program.enabled || !program.join_url || !program.slug) return null;
  const qr = `/api/public/loyalty/join/${encodeURIComponent(program.slug)}/qr.svg`;
  return (
    <Card>
      <CardHeader title="Vos clients créent leur carte eux-mêmes" description="Affichez ce QR code en caisse ou partagez le lien : le client remplit son prénom et son mobile, sa carte s'ouvre sur son téléphone." />
      <div className="flex flex-wrap items-center gap-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {!DEMO && <img src={qr} alt="QR code d'inscription à la carte de fidélité" className="h-36 w-36 rounded-control border border-line bg-white" />}
        <div className="flex flex-col gap-2">
          <Button variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={() => { navigator.clipboard?.writeText(program.join_url!); toast("Lien copié"); }}>Copier le lien d&apos;inscription</Button>
          {!DEMO && <a className="text-sm font-medium underline" href={`${qr}?download=1`}>Télécharger le QR code</a>}
        </div>
      </div>
    </Card>
  );
}
