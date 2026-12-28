"use client";
// Réseaux sociaux : publications à préparer et à suivre, puis statistiques d'Instagram et de TikTok (connexion officielle ou saisie à la main).
import { Copy, ExternalLink, ImageUp, PencilLine, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { PageTitle, useStaff } from "@/components/crm/CrmShell";
import { LineChart } from "@/components/pilot/LineChart";
import type { Start } from "@/components/pilot/Publications";
import { InstaClients } from "@/components/pilot/InstaClients";
import { TeamPublications } from "@/components/pilot/TeamPublications";
import { Trends } from "@/components/pilot/Trends";
import { Delta, Figure, NotReady, Segmented, useLoad } from "@/components/pilot/common";
import { Alert, Badge, Button, Card, CardHeader, ConfirmDialog, Field, Input, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { percent } from "@/lib/crm";
import { CHANNELS, type Network, addDays, dayShort } from "@/lib/pilot";
import { PageSkeleton } from "@/components/motion";

type Data = { ready: boolean; today: string; networks: Network[] };
const n = (v: number | null) => (v === null ? "—" : v.toLocaleString("fr-FR"));
const BACK: Record<string, string> = { refuse: "Connexion annulée.", expire: "Le délai est dépassé. Relancez la connexion.", erreur: "Le réseau n'a pas donné l'accès. Vérifiez les identifiants sur Render et l'adresse de retour." };

export default function SocialPage() {
  const [days, setDays] = useState(28);
  const { data: d, error, load } = useLoad<Data>(`/crm/social?jours=${days}`);
  const [wish, setWish] = useState<Start | null>(null);
  const granted = useCallback(() => setWish(null), []);
  const [back, setBack] = useState<{ net: string; result: string } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("retour")) { setBack({ net: q.get("reseau") ?? "", result: q.get("retour")! }); window.history.replaceState(null, "", window.location.pathname); }
  }, []);
  if (error) return <Alert>{error}</Alert>;
  if (!d) return <PageSkeleton />;
  if (!d.ready) return <><PageTitle title="Réseaux sociaux" /><NotReady /></>;
  return (
    <div className="space-y-6">
      <PageTitle title="Réseaux sociaux" sub="Préparez vos publications et voyez ce qui marche." />
      {back && (back.result === "ok" ? <Alert kind="success">{CHANNELS[back.net]} est relié. Les chiffres se mettent à jour tout seuls, toutes les 6 heures.</Alert> : <Alert>{BACK[back.result] ?? BACK.erreur}</Alert>)}
      <TeamPublications networks={d.networks} wish={wish} onWish={granted} />
      <Trends onPrepare={setWish} />
      <InstaClients />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6"><h2 className="text-xl font-semibold">Statistiques</h2><div className="w-full sm:w-72"><Segmented label="Période" value={days} onChange={setDays} options={[[7, "7 jours"], [28, "28 jours"], [90, "90 jours"]]} /></div></div>
      {d.networks.map((x, i) => <NetworkBlock first={!i} key={x.network} x={x} days={days} today={d.today} reload={load} />)}
    </div>
  );
}

function NetworkBlock({ x, days, today, reload, first }: { x: Network; days: number; today: string; reload: () => Promise<void>; first: boolean }) {
  const staff = useStaff(), toast = useToast(), name = CHANNELS[x.network];
  const [busy, setBusy] = useState("");
  const [sheet, setSheet] = useState<"manual" | "setup" | null>(null);
  const [ask, setAsk] = useState(false);
  const act = async (key: string, f: () => Promise<unknown>, msg?: string) => { setBusy(key); try { await f(); if (msg) toast(msg); await reload(); } catch (e) { toast(errorMessage(e), "error"); } setBusy(""); };
  const connect = async () => {
    if (!x.configured) { setSheet("setup"); return; }
    setBusy("connect");
    try { window.location.assign((await api<{ url: string }>(`/crm/social/${x.network}/connect`, { method: "POST" })).url); } catch (e) { toast(errorMessage(e), "error"); setBusy(""); }
  };
  const c = x.current, p = x.previous, before = `${days} j d'avant`;
  const followers = x.days.filter((r) => r.followers !== null).map((r) => ({ day: r.day, value: r.followers! }));
  const any = x.days.length > 0 || x.posts.length > 0;
  const reactions = (s: Network["current"]) => (s.likes ?? 0) + (s.comments ?? 0) + (s.shares ?? 0);
  return (
    <section aria-label={name} className={cx("space-y-4", !first && "border-t border-line pt-6")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3"><h3 className="text-lg font-semibold">{name}</h3><a href={x.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-ink-muted underline underline-offset-2">@{x.handle}<ExternalLink aria-hidden className="h-3.5 w-3.5" /></a>
          <Badge tone={x.error ? "bad" : x.connected ? "good" : "neutral"}>{x.error ? "À reconnecter" : x.connected ? "Relié" : "Saisie à la main"}</Badge></div>
        <div className="flex flex-wrap gap-2">
          {staff.can.edit && <Button size="sm" variant="secondary" icon={<PencilLine className="h-4 w-4" />} onClick={() => setSheet("manual")}>Saisir les chiffres</Button>}
          {x.connected && staff.can.edit && <Button size="sm" variant="secondary" loading={busy === "sync"} icon={<RefreshCw className="h-4 w-4" />} onClick={() => act("sync", () => api(`/crm/social/${x.network}/sync`, { method: "POST" }), "Chiffres à jour")}>Actualiser</Button>}
          {staff.can.manage_access && (!x.connected || x.error) && <Button size="sm" loading={busy === "connect"} onClick={connect}>{x.connected ? "Reconnecter" : `Relier ${name}`}</Button>}
        </div>
      </div>
      {x.error && <Alert>{x.error}</Alert>}
      {x.network === "instagram" && x.connected && !x.can_publish && !x.error && <Alert kind="warning">Les chiffres arrivent, mais Veanio n&apos;a pas le droit de publier. {staff.can.manage_access && <button type="button" className="font-medium underline underline-offset-2" onClick={connect}>Reconnectez Instagram</button>} en laissant l&apos;autorisation de publier cochée.</Alert>}
      {!any ? <Card><p className="text-sm text-ink-muted">Pas encore de chiffres. {x.configured ? `Reliez le compte pour les recevoir tout seuls` : `Reliez le compte`}, ou saisissez-les une fois par semaine : abonnés et vues suffisent pour suivre la progression.</p></Card> : <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Figure label="Abonnés" value={n(c.followers)}>{c.gained !== null && <span className={cx("font-medium", c.gained > 0 ? "text-success" : c.gained < 0 && "text-danger")}>{c.gained > 0 ? "+" : c.gained < 0 ? "−" : ""}{Math.abs(c.gained)} sur la période</span>}</Figure>
          <Figure label="Vues" value={n(c.views)}>{c.views !== null && p.views !== null && <Delta value={c.views} previous={p.views} suffix={before} />}</Figure>
          <Figure label="Réactions" value={n(c.likes === null && c.comments === null ? null : reactions(c))}>J&apos;aime, commentaires, partages</Figure>
          <Figure label="Publications" value={c.posts}><Delta value={c.posts} previous={p.posts} suffix={before} /></Figure>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card><LineChart title="Abonnés" points={followers} />{x.best && <p className="mt-3 rounded-control bg-signal-soft px-3 py-2 text-sm">Vos publications font le plus de vues <strong>le {x.best.day}</strong> et <strong>{x.best.slot}</strong> (sur {x.best.posts} publications).</p>}</Card>
          <Card><CardHeader title="Meilleures publications" description="Classées par vues" />
            {x.posts.length === 0 ? <p className="text-sm text-ink-muted">{x.connected ? "Aucune publication sur la période." : "Le détail de chaque publication s'affiche une fois le compte relié."}</p>
              : <ol className="-my-1 divide-y divide-line">{x.posts.slice(0, 6).map((q) => <li key={q.external_id} className="py-2.5"><div className="flex items-start justify-between gap-3">{q.url ? <a href={q.url} target="_blank" rel="noreferrer" className="line-clamp-2 text-sm font-medium hover:underline">{q.caption ?? "Sans légende"}</a> : <span className="line-clamp-2 text-sm font-medium">{q.caption ?? "Sans légende"}</span>}<span className="tabular shrink-0 text-sm font-semibold">{n(q.views)} vues</span></div>
                <p className="mt-0.5 text-xs text-ink-muted">{dayShort(q.posted_at)}{q.kind && `, ${q.kind}`}{q.likes !== null && `, ${n(q.likes)} j'aime`}{q.comments !== null && `, ${n(q.comments)} commentaire${q.comments > 1 ? "s" : ""}`}{q.engagement !== null && `, ${percent(q.engagement)} de réactions`}</p></li>)}</ol>}</Card>
        </div>
      </>}
      {!x.connected && any && <p className="text-xs text-ink-muted">Chiffres saisis à la main : les totaux sont répartis à parts égales sur les jours de la période donnée.</p>}
      {x.connected && <p className="text-xs text-ink-muted">{x.synced_at ? `Dernier relevé : ${fmtDateTime(x.synced_at)}. ` : ""}{staff.can.manage_access && <button type="button" className="underline underline-offset-2" onClick={() => setAsk(true)}>Déconnecter</button>}</p>}
      {sheet === "manual" && <ManualSheet x={x} today={today} onClose={() => setSheet(null)} onDone={() => { setSheet(null); toast("Chiffres enregistrés"); reload(); }} />}
      {sheet === "setup" && <SetupSheet x={x} onClose={() => setSheet(null)} />}
      <ConfirmDialog open={ask} busy={busy === "off"} title={`Déconnecter ${name} ?`} confirmLabel="Déconnecter" onCancel={() => setAsk(false)} onConfirm={() => act("off", () => api(`/crm/social/${x.network}`, { method: "DELETE" }), "Compte déconnecté").then(() => setAsk(false))}>Les chiffres déjà relevés restent. Le relevé automatique s&apos;arrête.</ConfirmDialog>
    </section>
  );
}

type Read = { state: "reading" } | { state: "done"; found: number; rounded: boolean; period: boolean } | { state: "failed"; text: string };
const FIELDS = [["followers", "Abonnés", "Nombre total le dernier jour"], ["views", "Vues", ""], ["likes", "J'aime", ""], ["comments", "Commentaires", ""], ["shares", "Partages", ""]] as const;

function ManualSheet({ x, today, onClose, onDone }: { x: Network; today: string; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState<Record<string, string>>({ start: addDays(today, -6), day: today }), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [read, setRead] = useState<Read | null>(null);
  const save = async () => {
    setBusy(true); setError("");
    const body = Object.fromEntries(FIELDS.map(([k]) => [k, v[k] ? Number(v[k]) : null]));
    try { await api(`/crm/social/${x.network}/releve`, { method: "PUT", body: { start: v.start, day: v.day, ...body } }); onDone(); } catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  // Capture ou PDF : lu ici même, dans le navigateur. On vérifie toujours avant d'enregistrer.
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setRead({ state: "reading" }); setError("");
    try {
      const { readFigures } = await import("@/lib/figures"), r = await readFigures(file, today), found = Object.keys(r.values).length;
      if (!found) { setRead({ state: "failed", text: "Aucun chiffre reconnu. Donnez une capture nette de vos statistiques, ou remplissez les cases." }); return; }
      setV((o) => ({ ...Object.fromEntries(Object.entries(r.values).map(([k, n]) => [k, String(n)])), start: r.start ?? o.start, day: r.end ?? o.day }));
      setRead({ state: "done", found, rounded: r.rounded, period: !!r.start });
    } catch (e) { setRead({ state: "failed", text: e instanceof Error && /^(Ce |La lecture)/.test(e.message) ? e.message : "La lecture n'a pas marché sur cet appareil. Remplissez les cases à la main." }); }
  };
  const reading = read?.state === "reading";
  return (
    <Sheet title={`Chiffres ${CHANNELS[x.network]}`} onClose={onClose} footer={<div className="space-y-2">{error && <Alert>{error}</Alert>}<Button form="man" type="submit" size="lg" className="w-full" loading={busy} disabled={reading}>Enregistrer</Button></div>}>
      <form id="man" className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="rounded-card border border-dashed border-line-strong p-4">
          <label className={cx("relative flex min-h-11 cursor-pointer items-center gap-3 focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-ink", reading && "pointer-events-none")}>
            <ImageUp aria-hidden className="h-6 w-6 shrink-0" />
            <span><span className="block font-medium">{reading ? "Lecture en cours…" : read?.state === "done" ? "Donner un autre fichier" : "Donner une capture ou un PDF"}</span><span className="block text-sm text-ink-muted">{reading ? "Quelques secondes." : "Veanio lit vos chiffres et remplit les cases."}</span></span>
            <input type="file" accept="image/*,application/pdf" disabled={reading} aria-label="Donner une capture ou un PDF" className="absolute inset-0 cursor-pointer opacity-0" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </div>
        <div aria-live="polite">
          {read?.state === "done" && <Alert kind="success">{read.found === 1 ? "1 chiffre lu" : `${read.found} chiffres lus`}. Vérifiez{read.period ? "" : " aussi les dates"} avant d&apos;enregistrer.{read.rounded && ` ${CHANNELS[x.network]} arrondit les grands nombres : « 7,1 K » devient 7 100.`}</Alert>}
          {read?.state === "failed" && <Alert kind="warning">{read.text}</Alert>}
        </div>
        <p className="text-sm text-ink-muted">Ou à la main. {x.network === "tiktok" ? "Dans TikTok : Profil, menu, TikTok Studio, Données analytiques." : "Dans Instagram : Profil, Tableau de bord professionnel."} Choisissez « 7 derniers jours », une fois par semaine.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Du"><Input type="date" required max={v.day} min={addDays(v.day || today, -91)} value={v.start} onChange={(e) => setV({ ...v, start: e.target.value })} /></Field>
          <Field label="Au"><Input type="date" required max={today} value={v.day} onChange={(e) => setV({ ...v, day: e.target.value, start: e.target.value && e.target.value < v.start ? e.target.value : v.start })} /></Field>
        </div>
        {FIELDS.map(([k, label, hint]) => <Field key={k} label={label} hint={hint || undefined} optional={k !== "followers"}><Input type="number" inputMode="numeric" min={0} value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>)}
      </form>
    </Sheet>
  );
}

const SETUP = {
  instagram: { site: "https://developers.facebook.com/apps", name: "Meta for Developers", keys: ["VENIO_INSTAGRAM_APP_ID", "VENIO_INSTAGRAM_APP_SECRET"], steps: [
    "Dans l'app Instagram, passez le compte en professionnel : Paramètres, Type de compte et outils.",
    "Sur Meta for Developers, créez une application de type Business et ajoutez le produit Instagram.",
    "Ouvrez « API setup with Instagram login » et vérifiez que l'autorisation instagram_business_content_publish est ajoutée : c'est elle qui permet de publier.",
    "Ajoutez votre compte Instagram, puis ouvrez « Set up Instagram business login ».",
    "Collez l'adresse de retour ci-dessous dans « OAuth redirect URIs »."] },
  tiktok: { site: "https://developers.tiktok.com/apps", name: "TikTok for Developers", keys: ["VENIO_TIKTOK_CLIENT_KEY", "VENIO_TIKTOK_CLIENT_SECRET"], steps: [
    "Sur TikTok for Developers, ouvrez Manage apps et créez une application.",
    "Passez l'interrupteur sur Sandbox, créez un bac à sable et ajoutez votre compte dans Target users.",
    "Ajoutez le produit Login Kit et les autorisations user.info.profile, user.info.stats et video.list.",
    "Collez l'adresse de retour ci-dessous dans Login Kit, Redirect URI, version Web."] },
};
function SetupSheet({ x, onClose }: { x: Network; onClose: () => void }) {
  const s = SETUP[x.network], toast = useToast();
  const copy = (t: string) => navigator.clipboard.writeText(t).then(() => toast("Copié")).catch(() => toast("Copie impossible", "error"));
  const Line = ({ t }: { t: string }) => <div className="flex items-center gap-2 rounded-control bg-sunken px-3 py-2"><code className="min-w-0 flex-1 break-all text-xs">{t}</code><button type="button" aria-label="Copier" onClick={() => copy(t)} className="rounded p-1.5 hover:bg-surface"><Copy className="h-4 w-4" /></button></div>;
  return (
    <Sheet title={`Relier ${CHANNELS[x.network]}`} subtitle="À faire une seule fois, plutôt sur ordinateur" onClose={onClose}>
      <ol className="list-decimal space-y-3 pl-5 text-sm">{s.steps.map((t) => <li key={t}>{t}</li>)}</ol>
      <div className="mt-3"><Line t={x.redirect_uri} /></div>
      <p className="mt-6 text-sm">Copiez ensuite l&apos;identifiant et le secret de l&apos;application sur <strong>Render</strong>, service API, onglet Environment, sous ces deux noms :</p>
      <div className="mt-3 space-y-2">{s.keys.map((k) => <Line key={k} t={k} />)}</div>
      <p className="mt-4 text-sm text-ink-muted">Ne les envoyez à personne, ni par message. Une fois Render redémarré, revenez ici et touchez « Relier {CHANNELS[x.network]} ».</p>
      <a href={s.site} target="_blank" rel="noreferrer" className="mt-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium underline underline-offset-2">Ouvrir {s.name}<ExternalLink aria-hidden className="h-4 w-4" /></a>
    </Sheet>
  );
}
