"use client";
// Carte de fidélité du client : /fidelite?c=<jeton> (lien personnel, sans connexion).
import { CalendarPlus, Check, ChevronLeft, Gift, Layers, Maximize2, QrCode, RotateCcw, Wallet } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RewardReveal } from "@/components/loyalty/Celebration";
import { LoyaltyCard3D } from "@/components/loyalty/LoyaltyCard";
import { cardNumber, entryText, eur, palette, progress, progressText, type PublicCard, type PublicEntry } from "@/components/loyalty/model";
import { saveCard, savedCards } from "@/components/loyalty/myCards";
import { useQuality, type QualityChoice } from "@/components/loyalty/quality";
import { Alert, Button, Modal, Skeleton, cx } from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";
import { DEMO, withBase } from "@/lib/routes";

type State = { balance_cents: number; stamps: number; visits: number; last_visit_at: string | null; entries: PublicEntry[] };
const POLL_MS = 2500, POLL_FOR_MS = 5 * 60_000;

/** Compteur qui monte jusqu'à la valeur reçue du serveur. */
function useCount(target: number, animate: boolean) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (!animate || from.current === target) { from.current = target; setV(target); return; }
    const a = from.current, t0 = performance.now(); let raf = 0;
    const step = (now: number) => { const t = Math.min((now - t0) / 900, 1), e = 1 - (1 - t) ** 3; setV(Math.round(a + (target - a) * e)); if (t < 1) raf = requestAnimationFrame(step); else from.current = target; };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); from.current = target; };
  }, [target, animate]);
  return v;
}

export default function LoyaltyCardPage() {
  const [token, setToken] = useState("");
  const [d, setD] = useState<PublicCard | null>(null);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const [ios, setIos] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [full, setFull] = useState(false);
  const [landing, setLanding] = useState<number | null>(null);
  const [news, setNews] = useState("");
  const [reward, setReward] = useState(false);
  const { quality, choice, choose } = useQuality();
  const cur = useRef<PublicCard | null>(null); cur.current = d;

  const load = useCallback(async (c: string) => {
    setError("");
    try { const v = await api<PublicCard>(`/public/loyalty/${encodeURIComponent(c)}`); setD(v); setStale(false); saveCard(c, v); }
    catch (e) {
      // Réseau coupé : on montre la dernière carte connue en le disant clairement, jamais une erreur vide.
      const kept = e instanceof ApiError && e.status === 404 ? null : savedCards().find((x) => x.token === c);
      if (kept && !cur.current) setD(kept.view);
      if (kept || cur.current) setStale(true); else setError(errorMessage(e));
    }
  }, []);
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("c") ?? "";
    setIos(/iPhone|iPad|iPod/.test(navigator.userAgent));
    if (!c) { window.location.replace(withBase("/cartes")); return; }
    setToken(c); load(c);
  }, [load]);

  /** Compare avec l'état confirmé par le serveur ; c'est la seule source des animations de validation. */
  const apply = useCallback((s: State) => {
    const v = cur.current;
    if (!v) return;
    const known = new Set((v.entries ?? []).map((e) => e.id));
    const fresh = s.entries.filter((e) => !known.has(e.id));
    setStale(false);
    if (!fresh.length && s.stamps === v.card.stamps && s.balance_cents === v.card.balance_cents) return;
    const next = { ...v, card: { ...v.card, balance_cents: s.balance_cents, stamps: s.stamps, visits: s.visits, last_visit_at: s.last_visit_at }, entries: s.entries };
    const last = fresh[0], before = progress(v.program, v.card).rewards, after = progress(v.program, next.card).rewards;
    setFull(false); setFlipped(false); saveCard(token, next);
    const earned = last?.kind === "earn";
    const show = () => {
      setD(next);
      if (!last) return;
      if (earned && v.program.mode === "tampons") setLanding(Math.min(s.stamps, v.program.stamps_goal) - 1); else setLanding(null);
      const t = entryText(last, v.program);
      setNews(earned ? `Passage validé : ${t.value}` : `${t.label} : ${t.value}`);
      navigator.vibrate?.(earned ? [25, 60, 35] : 25);
      if (after > before) setTimeout(() => setReward(true), quality === "eco" ? 200 : 1500);
    };
    if (quality === "eco") show(); else setTimeout(show, 650);   // le temps que la carte revienne côté recto
  }, [quality, token]);

  // Pendant que le QR code est présenté : on attend la validation réelle du professionnel.
  const presenting = flipped || full;
  useEffect(() => {
    if (!token || !presenting) return;
    const until = Date.now() + POLL_FOR_MS; let alive = true, t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (!alive) return;
      if (document.visibilityState === "visible") {
        try { const s = await api<State>(`/public/loyalty/${encodeURIComponent(token)}/state`); if (alive) apply(s); }
        catch (e) { if (alive && e instanceof ApiError && e.status === 0) setStale(true); }
      }
      if (alive && Date.now() < until) t = setTimeout(tick, POLL_MS);
    };
    t = setTimeout(tick, POLL_MS);
    let lock: { release: () => Promise<void> } | null = null;   // l'écran reste allumé en caisse
    (navigator as Navigator & { wakeLock?: { request: (k: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen").then((l) => { if (alive) lock = l; else l.release(); }).catch(() => {});
    return () => { alive = false; clearTimeout(t); lock?.release().catch(() => {}); };
  }, [token, presenting, apply]);
  useEffect(() => {
    if (!token) return;
    const on = () => { if (document.visibilityState === "visible" && cur.current) api<State>(`/public/loyalty/${encodeURIComponent(token)}/state`).then(apply).catch(() => {}); };
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, [token, apply]);

  const optout = async () => {
    try { await api(`/public/loyalty/${encodeURIComponent(token)}/sms-optout`, { method: "POST" }); setD((x) => x && { ...x, card: { ...x.card, sms_consent: false } }); }
    catch (e) { setNews(errorMessage(e)); }
  };
  const colors = useMemo(() => { const p = d && palette(d.business, d.program); return p ? [p.bg, "#f28c28", p.rim, "#ffd9ac"] : ["#f28c28"]; }, [d]);
  const balance = useCount(d?.card.balance_cents ?? 0, quality !== "eco");

  if (error) return <main className="mx-auto max-w-md space-y-4 p-6"><Alert title="Carte introuvable">{error}</Alert><Button className="w-full" size="lg" onClick={() => load(token)}>Réessayer</Button><a className="block text-center text-sm underline" href={withBase("/cartes")}>Mes cartes</a></main>;
  if (!d) return <main className="mx-auto max-w-md space-y-5 px-5 pt-16" aria-busy="true"><Skeleton className="aspect-[1.586] w-full rounded-[1.4rem]!" /><Skeleton className="mx-auto h-6 w-2/3" /><span className="sr-only" role="status">Chargement de votre carte…</span></main>;

  const { program, business } = d, card = { ...d.card, balance_cents: balance }, p = progress(program, d.card);
  const api_ = `/api/public/loyalty/${encodeURIComponent(token)}`;
  const qr = DEMO ? <span className="lc-qr-example"><QrCode className="mx-auto h-1/2 w-1/2" aria-hidden />QR code absent de la démonstration</span>
    // eslint-disable-next-line @next/next/no-img-element
    : <img src={`${api_}/qr.svg`} alt="QR code de votre carte, à présenter en caisse" draggable={false} />;
  return (
    <main className="mx-auto max-w-md px-5 pb-10 pt-4">
      <div className="mb-4 flex items-center justify-between">
        <a href={withBase("/cartes")} className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-control px-2 text-sm font-medium text-ink-muted"><ChevronLeft aria-hidden className="h-5 w-5" />Mes cartes</a>
        <button type="button" onClick={() => setFlipped(!flipped)} className="inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-sm font-medium text-ink-muted"><RotateCcw aria-hidden className="h-4 w-4" />Retourner</button>
      </div>
      {stale && <Alert kind="warning" className="mb-4"><span className="inline-flex flex-wrap items-center gap-x-2">Pas de connexion : ces informations datent de votre dernière visite. <button type="button" className="min-h-8 font-semibold underline" onClick={() => load(token)}>Réessayer</button></span></Alert>}

      <LoyaltyCard3D business={business} program={program} card={card} qr={qr} quality={quality} flipped={flipped} onFlip={setFlipped} landing={landing} />

      <p role="status" aria-live="polite" className={cx("min-h-0 text-center", news && "mb-3")}>
        {news && <span key={news} className="lc-pop inline-flex items-center gap-2 rounded-full bg-success-soft px-4 py-2 text-sm font-semibold text-success"><Check aria-hidden className="h-4 w-4" />{news}</span>}
      </p>
      <section className={cx("text-center", quality === "eco" && "mt-6")} aria-label="Où vous en êtes">
        <h1 className="text-xl font-semibold tracking-tight text-ink">{progressText(program, d.card)}</h1>
        <p className="mt-1 text-sm text-ink-muted">{program.mode === "cagnotte" ? "Votre cagnotte se déduit lors d'un prochain passage." : p.ready ? "Demandez-la lors de votre passage en caisse." : `${d.card.stamps} sur ${program.stamps_goal} · un tampon par passage`}</p>
      </section>

      <div className="mt-5 grid gap-2.5">
        <Button size="lg" icon={<QrCode aria-hidden className="h-5 w-5" />} onClick={() => setFull(true)} className="h-14!">Présenter mon QR code</Button>
        <a href={business.booking_url} className="inline-flex h-12 items-center justify-center gap-2 rounded-control border border-line-strong bg-surface px-4 font-medium text-ink"><CalendarPlus aria-hidden className="h-5 w-5" />Prendre rendez-vous</a>
        {d.wallet.google && !ios && <a href={`${api_}/google`} className="inline-flex h-12 items-center justify-center gap-2 rounded-control bg-black px-4 font-semibold text-white"><Wallet aria-hidden className="h-5 w-5" />Ajouter à Google Wallet</a>}
        {d.wallet.apple && <a href={`${api_}/apple.pkpass`} className="inline-flex h-12 items-center justify-center gap-2 rounded-control bg-black px-4 font-semibold text-white"><Wallet aria-hidden className="h-5 w-5" />Ajouter à Apple Wallet</a>}
      </div>

      <section className="mt-8">
        <h2 className="font-semibold text-ink">Mon avantage</h2>
        <div className="mt-2.5 flex items-center gap-4 rounded-card border border-line bg-surface p-4">
          <span className={cx("grid h-12 w-12 shrink-0 place-items-center rounded-full", p.ready ? "bg-signal text-ink" : "bg-sunken text-ink-muted")}><Gift aria-hidden className="h-6 w-6" /></span>
          <div className="min-w-0 flex-1">
            <p className="font-medium text-ink">{program.mode === "tampons" ? program.reward_label : `${program.percent} % de chaque achat`}</p>
            <p className="text-sm text-ink-muted">{program.mode === "tampons" ? `Au bout de ${program.stamps_goal} passages` : "Crédités sur votre cagnotte, en euros"}</p>
          </div>
          <span className={cx("shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold", p.ready ? "bg-success-soft text-success" : "bg-sunken text-ink-muted")}>{p.ready ? (p.rewards > 1 ? `${p.rewards} disponibles` : "Disponible") : program.mode === "tampons" ? "À débloquer" : "Cagnotte vide"}</span>
        </div>
        {program.terms && <p className="mt-2 text-sm text-ink-muted"><span className="font-medium text-ink">Conditions : </span>{program.terms}</p>}
        {!program.enabled && <Alert kind="info" className="mt-3">Ce programme est en pause : aucun nouveau passage n&apos;est crédité pour le moment.</Alert>}
      </section>

      {!!d.entries?.length && (
        <section className="mt-8">
          <h2 className="font-semibold text-ink">Historique</h2>
          <ul className="mt-2.5 divide-y divide-line rounded-card border border-line bg-surface">
            {d.entries.map((e) => { const t = entryText(e, program); return (
              <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0"><span className={cx("block font-medium text-ink", e.cancelled && "line-through opacity-70")}>{t.label}</span><span className="block text-ink-muted">{new Date(e.created_at).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}{e.cancelled && " · annulé"}</span></span>
                <span className={cx("tabular shrink-0 font-semibold", e.kind === "earn" && !e.cancelled ? "text-success" : "text-ink-muted")}>{t.value}</span>
              </li>); })}
          </ul>
        </section>
      )}

      <section className="mt-8 space-y-3 text-sm text-ink-muted">
        {d.card.sms_consent && <p>Vous pouvez recevoir un SMS de {business.name} si vous n&apos;êtes pas revenu depuis longtemps. <button type="button" onClick={optout} className="min-h-8 font-medium text-ink underline">Ne plus recevoir de SMS</button></p>}
        <label className="flex items-center justify-between gap-3"><span className="inline-flex items-center gap-2"><Layers aria-hidden className="h-4 w-4" />Animations</span>
          <select value={choice} onChange={(e) => choose(e.target.value as QualityChoice)} className="h-11 rounded-control border border-line-strong bg-surface px-3 text-ink">
            <option value="auto">Automatiques</option><option value="premium">Complètes</option><option value="standard">Légères</option><option value="eco">Aucune</option>
          </select></label>
        {!d.wallet.google && !d.wallet.apple && <p>Astuce : dans le menu de votre navigateur, « Ajouter à l&apos;écran d&apos;accueil » ouvre vos cartes en un geste.</p>}
        <p className="text-center text-xs"><a href={withBase(`/app/fidelite?c=${encodeURIComponent(token)}`)} className="underline">Espace pro : créditer cette carte</a> · Propulsé par Veanio</p>
      </section>

      <Modal open={full} onClose={() => setFull(false)} title={business.name} size="sm">
        <div className="text-center">
          <div className="mx-auto grid aspect-square w-full max-w-72 place-items-center bg-white [&_img]:h-full [&_img]:w-full [&_svg]:h-32 [&_svg]:w-32">{qr}</div>
          <p className="tabular mt-3 text-lg font-semibold text-ink">{cardNumber(d.card.number)}</p>
          <p className="mt-1 text-ink-muted">Montrez cet écran en caisse. Il se met à jour dès que le professionnel valide.</p>
          <p className="mt-3 inline-flex items-center gap-2 text-xs text-ink-muted"><Maximize2 aria-hidden className="h-3.5 w-3.5" />Montez la luminosité si la lecture est difficile</p>
        </div>
      </Modal>
      <RewardReveal open={reward} onClose={() => setReward(false)} label={program.reward_label} colors={colors} quality={quality} />
    </main>
  );
}
