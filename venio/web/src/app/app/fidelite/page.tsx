"use client";
import { Camera, Copy, Gift, MessageSquare, Plus, QrCode, Search, Stamp } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, Card, CardHeader, Checkbox, Field, Input, Select, Spinner, Switch, Tabs, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

type Program = { enabled: boolean; mode: "cagnotte" | "tampons"; percent: number; stamps_goal: number; reward_label: string;
  winback_enabled: boolean; winback_days: number; join_url?: string; slug?: string; stats?: { cards: number; balance: number; sms: number }; wallet?: { google: boolean; apple: boolean } };
type Entry = { kind: string; amount_cents: number; stamps: number; note: string | null; created_at: string };
type CardD = { id: string; token: string; number: string; balance_cents: number; stamps: number; visits: number; last_visit_at: string | null;
  sms_consent: boolean; first_name: string; last_name: string | null; email: string | null; phone: string | null; url: string; entries?: Entry[] };

const eur = (c: number) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const DEMO = process.env.NEXT_PUBLIC_VENIO_DEMO === "1";

export default function LoyaltyPage() {
  const toast = useToast();
  const [tab, setTab] = useState<"scan" | "cartes" | "reglages">("scan");
  const [program, setProgram] = useState<Program | null>(null);
  const [card, setCard] = useState<CardD | null>(null);
  const loadProgram = useCallback(() => api<Program>("/loyalty/program").then(setProgram).catch((e) => toast(errorMessage(e), "error")), [toast]);
  useEffect(() => { loadProgram(); }, [loadProgram]);
  // Lien de carte ouvert depuis l'appareil photo (QR code) : /app/fidelite?c=…
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("c");
    if (c) api<CardD>(`/loyalty/scan?c=${encodeURIComponent(c)}`).then(setCard).catch((e) => toast(errorMessage(e), "error"));
  }, [toast]);
  const openCard = (id: string) => api<CardD>(`/loyalty/cards/${id}`).then(setCard).catch((e) => toast(errorMessage(e), "error"));

  if (!program) return <Spinner />;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Fidélité</h1>
        {program.enabled ? <Badge tone="good">{program.mode === "cagnotte" ? `Cashback ${program.percent} %` : `${program.stamps_goal} tampons`}</Badge> : <Badge tone="warning">Désactivé</Badge>}
      </div>
      {!program.enabled && <Alert kind="info">Choisissez votre mode (tampons ou cashback) dans l&apos;onglet Réglages et activez le programme.</Alert>}
      <Tabs label="Fidélité" value={tab} onChange={(v) => { setTab(v); setCard(null); }}
        items={[{ value: "scan", label: "Scanner" }, { value: "cartes", label: "Cartes", count: program.stats?.cards }, { value: "reglages", label: "Réglages" }]} />
      {card ? <CardPanel card={card} program={program} onChange={(c) => { setCard(c); loadProgram(); }} onClose={() => setCard(null)} />
        : tab === "scan" ? <Scanner onCard={setCard} />
        : tab === "cartes" ? <><JoinCard program={program} /><Cards onOpen={openCard} onCreated={(c) => { setCard(c); loadProgram(); }} /></>
        : <Settings program={program} onSaved={setProgram} />}
    </div>
  );
}

function Scanner({ onCard }: { onCard: (c: CardD) => void }) {
  const toast = useToast();
  const video = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [code, setCode] = useState("");
  const supported = typeof window !== "undefined" && "BarcodeDetector" in window;
  const lookup = useCallback(async (value: string) => {
    try { onCard(await api<CardD>(`/loyalty/scan?c=${encodeURIComponent(value)}`)); }
    catch (e) { toast(errorMessage(e), "error"); }
  }, [onCard, toast]);
  useEffect(() => {
    if (!on) return;
    let stream: MediaStream | null = null, stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!video.current) return;
        video.current.srcObject = stream; await video.current.play();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const detector = new (window as any).BarcodeDetector({ formats: ["qr_code"] });
        while (!stop) {
          const codes = await detector.detect(video.current).catch(() => []);
          if (codes.length) { stop = true; setOn(false); await lookup(codes[0].rawValue); break; }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch { toast("Caméra indisponible : autorisez l'accès à la caméra ou saisissez le numéro de carte.", "error"); setOn(false); }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [on, lookup, toast]);
  return (
    <Card>
      <CardHeader title="Scanner une carte" description="Le client présente sa carte (Google Wallet, Apple Wallet ou lien) : scannez son QR code pour la créditer." />
      {supported ? (
        on ? <div className="space-y-3"><video ref={video} playsInline muted className="aspect-square w-full max-w-sm rounded-card bg-black object-cover" />
          <Button variant="secondary" onClick={() => setOn(false)}>Arrêter</Button></div>
          : <Button size="lg" icon={<Camera className="h-5 w-5" />} onClick={() => setOn(true)}>Scanner le QR code</Button>
      ) : <Alert kind="info">Sur ce téléphone, ouvrez l&apos;appareil photo et visez le QR code de la carte : le lien s&apos;ouvre, touchez « Espace pro ».</Alert>}
      <form className="mt-5 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) lookup(code.trim()); }}>
        <Input aria-label="Numéro de carte" inputMode="numeric" placeholder="Ou numéro de carte (8 chiffres)" value={code} onChange={(e) => setCode(e.target.value)} />
        <Button type="submit" variant="secondary" icon={<Search className="h-4 w-4" />}>Ouvrir</Button>
      </form>
    </Card>
  );
}

function Cards({ onOpen, onCreated }: { onOpen: (id: string) => void; onCreated: (c: CardD) => void }) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [cards, setCards] = useState<CardD[] | null>(null);
  const [form, setForm] = useState<{ first_name: string; last_name: string; phone: string; email: string; sms_consent: boolean } | null>(null);
  useEffect(() => {
    const t = setTimeout(() => api<{ cards: CardD[] }>(`/loyalty/cards${q ? `?q=${encodeURIComponent(q)}` : ""}`).then((r) => setCards(r.cards)).catch(() => setCards([])), 250);
    return () => clearTimeout(t);
  }, [q]);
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
          <div className="mt-3"><Checkbox label="Le client accepte de recevoir un SMS s'il n'est pas revenu depuis longtemps (désinscription possible depuis sa carte)"
            checked={form.sms_consent} onChange={(e) => setForm({ ...form, sms_consent: e.target.checked })} /></div>
          <div className="mt-4 flex gap-2"><Button onClick={create}>Créer la carte</Button><Button variant="secondary" onClick={() => setForm(null)}>Annuler</Button></div>
        </Card>
      ) : <Button icon={<Plus className="h-4 w-4" />} onClick={() => setForm({ first_name: "", last_name: "", phone: "", email: "", sms_consent: false })}>Nouvelle carte</Button>}
      <Input aria-label="Rechercher une carte" placeholder="Nom, téléphone, email ou numéro de carte" value={q} onChange={(e) => setQ(e.target.value)} />
      {!cards ? <Spinner /> : cards.length === 0 ? <p className="text-sm text-ink-muted">Aucune carte pour l&apos;instant.</p> : (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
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

function CardPanel({ card, program, onChange, onClose }: { card: CardD; program: Program; onChange: (c: CardD) => void; onClose: () => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const cents = Math.round(parseFloat(amount.replace(",", ".")) * 100);
  const act = async (path: string, body: object, msg: (c: CardD & { credited_cents?: number }) => string) => {
    setBusy(true);
    try { const c = await api<CardD & { credited_cents?: number }>(`/loyalty/cards/${card.id}/${path}`, { method: "POST", body }); onChange(c); setAmount(""); toast(msg(c)); }
    catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(false); }
  };
  const share = `Votre carte de fidélité : ${card.url}`;
  const goal = program.stamps_goal;
  return (
    <div className="space-y-4">
      <button type="button" className="text-sm text-ink-muted underline" onClick={onClose}>← Retour</button>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xl font-semibold text-ink">{card.first_name} {card.last_name ?? ""}</p>
            <p className="text-sm text-ink-muted">Carte n° {card.number} · {card.visits} passage{card.visits > 1 ? "s" : ""}{card.phone && ` · ${card.phone}`}</p>
          </div>
          <div className="text-right">
            {program.mode === "cagnotte"
              ? <><p className="text-sm text-ink-muted">Cagnotte</p><p className="tabular text-3xl font-semibold text-ink">{eur(card.balance_cents)}</p></>
              : <><p className="text-sm text-ink-muted">Tampons</p><p className="tabular text-3xl font-semibold text-ink">{card.stamps} / {goal}</p></>}
          </div>
        </div>
        {program.mode === "tampons" && (
          <div className="mt-4 flex flex-wrap gap-1.5" aria-hidden>
            {Array.from({ length: goal }, (_, i) => <span key={i} className={`grid h-8 w-8 place-items-center rounded-full border ${i < card.stamps ? "border-signal bg-signal text-ink" : "border-line-strong"}`}>{i < card.stamps && <Stamp className="h-4 w-4" />}</span>)}
          </div>
        )}
        <div className="mt-5 grid gap-3">
          {program.mode === "cagnotte" ? (
            <div className="flex flex-wrap items-end gap-2">
              <Field label={`Montant de l'achat (${program.percent} % crédités)`}><Input inputMode="decimal" placeholder="45,00" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
              <Button loading={busy} disabled={!(cents > 0)} onClick={() => act("earn", { amount_cents: cents }, (c) => `${eur(c.credited_cents ?? 0)} ajoutés à la cagnotte`)}>Créditer</Button>
              <Button variant="secondary" disabled={busy || card.balance_cents === 0} icon={<Gift className="h-4 w-4" />}
                onClick={() => act("redeem", {}, () => "Cagnotte utilisée")}>Utiliser {eur(card.balance_cents)}</Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button size="lg" loading={busy} icon={<Stamp className="h-5 w-5" />} onClick={() => act("earn", {}, (c) => `Tampon ajouté (${c.stamps} / ${goal})`)}>Ajouter un tampon</Button>
              <Button size="lg" variant="secondary" disabled={busy || card.stamps < goal} icon={<Gift className="h-5 w-5" />}
                onClick={() => act("redeem", {}, () => `Récompense utilisée : ${program.reward_label}`)}>Utiliser : {program.reward_label}</Button>
            </div>
          )}
        </div>
      </Card>
      <Card>
        <CardHeader title="Envoyer la carte au client" description="Il l'ouvre sur son téléphone et peut l'ajouter à Google Wallet ou Apple Wallet." />
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={() => { navigator.clipboard?.writeText(card.url); toast("Lien copié"); }}>Copier le lien</Button>
          {card.phone && <a className="inline-flex items-center gap-1.5 rounded-control border border-line-strong bg-surface px-3 py-2 text-sm font-medium" href={`sms:${card.phone}?body=${encodeURIComponent(share)}`}><MessageSquare className="h-4 w-4" />Par SMS</a>}
          {card.email && <a className="inline-flex items-center gap-1.5 rounded-control border border-line-strong bg-surface px-3 py-2 text-sm font-medium" href={`mailto:${card.email}?subject=${encodeURIComponent("Votre carte de fidélité")}&body=${encodeURIComponent(share)}`}>Par email</a>}
          <a className="inline-flex items-center gap-1.5 rounded-control border border-line-strong bg-surface px-3 py-2 text-sm font-medium" href={card.url} target="_blank" rel="noreferrer"><QrCode className="h-4 w-4" />Voir la carte</a>
        </div>
        <div className="mt-4"><Switch checked={card.sms_consent} disabled={DEMO}
          onChange={async (v) => { try { onChange(await api<CardD>(`/loyalty/cards/${card.id}`, { method: "PATCH", body: { sms_consent: v } })); } catch (e) { toast(errorMessage(e), "error"); } }}
          label="SMS de relance" description="Le client a accepté d'être relancé par SMS s'il ne revient pas." /></div>
      </Card>
      {!!card.entries?.length && (
        <Card>
          <CardHeader title="Historique" />
          <ul className="divide-y divide-line text-sm">{card.entries.map((e, i) => (
            <li key={i} className="flex justify-between gap-3 py-2"><span>{e.note}<span className="block text-xs text-ink-muted">{new Date(e.created_at).toLocaleString("fr-FR")}</span></span>
              <span className="tabular font-medium">{e.amount_cents ? `${e.amount_cents > 0 ? "+" : ""}${eur(e.amount_cents)}` : e.stamps ? `${e.stamps > 0 ? "+" : ""}${e.stamps} tampon${Math.abs(e.stamps) > 1 ? "s" : ""}` : ""}</span></li>
          ))}</ul>
        </Card>
      )}
    </div>
  );
}

function Settings({ program, onSaved }: { program: Program; onSaved: (p: Program) => void }) {
  const toast = useToast();
  const [f, setF] = useState(program);
  const save = async () => {
    try { const { stats: _s, wallet: _w, ...body } = f; onSaved({ ...(await api<Program>("/loyalty/program", { method: "PUT", body })), stats: program.stats, wallet: program.wallet }); toast("Programme enregistré"); }
    catch (e) { toast(errorMessage(e), "error"); }
  };
  return (
    <Card>
      <CardHeader title="Votre programme de fidélité" />
      <div className="grid gap-4">
        <Switch checked={f.enabled} onChange={(v) => setF({ ...f, enabled: v })} label="Programme activé" />
        <Field label="Mode">
          <Select value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as Program["mode"] })}>
            <option value="tampons">Tampons : une récompense au bout de N passages</option>
            <option value="cagnotte">Cashback : un pourcentage de chaque achat crédité en euros</option>
          </Select>
        </Field>
        {f.mode === "tampons" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nombre de tampons"><Input type="number" min={2} max={50} value={f.stamps_goal} onChange={(e) => setF({ ...f, stamps_goal: Number(e.target.value) })} /></Field>
            <Field label="Récompense"><Input value={f.reward_label} onChange={(e) => setF({ ...f, reward_label: e.target.value })} placeholder="Une coupe offerte" /></Field>
          </div>
        ) : (
          <Field label="Pourcentage crédité (%)" hint="Exemple : 5 % d'un achat de 40 € = 2 € dans la cagnotte."><Input type="number" min={1} max={50} value={f.percent} onChange={(e) => setF({ ...f, percent: Number(e.target.value) })} /></Field>
        )}
        <Switch checked={f.winback_enabled} onChange={(v) => setF({ ...f, winback_enabled: v })} label="Relance par SMS"
          description="Le client qui a une cagnotte ou des tampons et ne revient pas reçoit un SMS (une fois, en journée, hors dimanche). Consomme vos crédits SMS." />
        {f.winback_enabled && <Field label="Relancer après (jours sans visite)"><Input type="number" min={14} max={365} value={f.winback_days} onChange={(e) => setF({ ...f, winback_days: Number(e.target.value) })} /></Field>}
        <div><Button onClick={save}>Enregistrer</Button></div>
        <p className="text-xs text-ink-muted">Wallet : Google {program.wallet?.google ? "activé" : "bientôt disponible"} · Apple {program.wallet?.apple ? "activé" : "bientôt disponible"}. Sans Wallet, la carte s&apos;ouvre par son lien et s&apos;ajoute à l&apos;écran d&apos;accueil du téléphone.</p>
      </div>
    </Card>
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
