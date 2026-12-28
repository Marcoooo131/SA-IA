"use client";
// Instagram dans l'espace d'une entreprise : publier, trouver des idées pour son métier, voir ce que ça rapporte.
import { CalendarPlus, Copy, ExternalLink, Lightbulb, RefreshCw, Shuffle } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Sheet } from "@/components/agenda/Sheet";
import { PageSkeleton } from "@/components/motion";
import { LineChart } from "@/components/pilot/LineChart";
import { type Helper, Publications, type Start } from "@/components/pilot/Publications";
import { Delta, Figure, Segmented, useLoad } from "@/components/pilot/common";
import { Alert, Badge, Button, ButtonLink, Card, CardHeader, ConfirmDialog, Field, Select, Tabs, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { percent } from "@/lib/crm";
import { fmtDateTime } from "@/lib/format";
import { BACK, type InstaData } from "@/lib/insta";
import { type Facts, type InstaIdea, brief, forJob, ownIdeas, version, week } from "@/lib/insta-ideas";
import { dayShort } from "@/lib/pilot";
import type { Publication } from "@/lib/publications";
import { type Trend, count } from "@/lib/trends";

type Ready = Extract<InstaData, { ready: true }>;
type Tab = "publier" | "idees" | "resultats";
const NET = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube" };
const num = (v: number | null) => (v === null ? "—" : v.toLocaleString("fr-FR"));
const turn = () => Math.floor(Date.now() / 604_800_000);

export function Insta() {
  const [days, setDays] = useState(28), [tab, setTab] = useState<Tab>("publier");
  const { data: d, error, load } = useLoad<InstaData>(`/instagram?jours=${days}`);
  const [wish, setWish] = useState<Start | null>(null), [items, setItems] = useState<Publication[]>([]), [plan, setPlan] = useState(false), [round, setRound] = useState(0);
  const [back, setBack] = useState<{ ok: boolean; text: string } | null>(null);
  const granted = useCallback(() => setWish(null), []);
  useEffect(() => { const r = new URLSearchParams(window.location.search).get("retour"); if (r) { setBack(BACK[r] ?? BACK.erreur); window.history.replaceState(null, "", window.location.pathname); } }, []);
  const facts = d?.ready ? d.facts : null, best = d?.ready ? d.results.best : null;
  const helper = useMemo<Helper>(() => function IdeaHelper({ caption, use }) { return facts ? <Ideas facts={facts} caption={caption} use={use} /> : null; }, [facts]);
  if (error) return <Alert>{error}</Alert>;
  if (!d) return <PageSkeleton rows={5} />;
  const head = <div><h1 className="text-2xl font-semibold tracking-tight">Instagram</h1><p className="mt-1 text-ink-muted">Préparez, publiez et voyez ce que ça vous rapporte.</p></div>;
  if (!d.ready) return <div className="space-y-6">{head}<Alert kind="info">Cette rubrique arrive dans quelques minutes : une mise à jour est en cours.</Alert></div>;
  const prepare = (i: InstaIdea, url?: string) => { setTab("publier"); setWish({ caption: i.caption, brief: brief(i, url), networks: ["instagram"] }); };
  return (
    <div className="space-y-6">
      {head}
      {back && <Alert kind={back.ok ? "success" : "warning"}>{back.text}</Alert>}
      <Account d={d} reload={load} />
      <Tabs label="Rubriques" value={tab} onChange={setTab} items={[{ value: "publier", label: "Publier" }, { value: "idees", label: "Idées" }, { value: "resultats", label: "Résultats" }]} />
      {tab === "publier" && <Publications key={round} desk={{ base: "/instagram/publications", nets: ["instagram"], edit: true, approve: true, helper, best: { instagram: best } }} wish={wish} onWish={granted} onChange={setItems}
        aside={<Button variant="secondary" icon={<CalendarPlus className="h-4 w-4" />} onClick={() => setPlan(true)}>Préparer ma semaine</Button>} />}
      {tab === "idees" && <IdeasTab d={d} onPrepare={prepare} />}
      {tab === "resultats" && <ResultsTab d={d} days={days} setDays={setDays} />}
      {plan && <WeekSheet facts={d.facts} used={items.map((p) => p.caption)} slot={best?.slot} onClose={() => setPlan(false)} onDone={() => { setPlan(false); setRound(round + 1); }} />}
    </div>
  );
}

// ------------------------------------------------------------------ compte

function Account({ d, reload }: { d: Ready; reload: () => Promise<void> }) {
  const toast = useToast(), a = d.account;
  const [sheet, setSheet] = useState(false), [ask, setAsk] = useState(false), [busy, setBusy] = useState("");
  const act = async (key: string, f: () => Promise<unknown>, msg: string) => { setBusy(key); try { await f(); toast(msg); await reload(); } catch (e) { toast(errorMessage(e), "error"); } setBusy(""); };
  if (!a) return d.available ? (
    <Card className="flex flex-wrap items-center justify-between gap-4"><div className="min-w-0 flex-1 basis-56"><h2 className="font-semibold">Reliez votre compte</h2><p className="mt-1 text-sm text-ink-muted">Vos publications partent toutes seules à l&apos;heure choisie, et vos résultats s&apos;affichent ici.</p></div><Button onClick={() => setSheet(true)}>Relier Instagram</Button>
      {sheet && <ConnectSheet onClose={() => setSheet(false)} />}</Card>
  ) : <Alert kind="info">L&apos;envoi automatique n&apos;est pas encore ouvert : Instagram doit d&apos;abord donner son accord à Veanio. En attendant, vous recevez un rappel à l&apos;heure choisie et vous partagez en deux touches.</Alert>;
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2"><a href={`https://www.instagram.com/${a.username ?? ""}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold underline-offset-2 hover:underline">@{a.username ?? "votre compte"}<ExternalLink aria-hidden className="h-3.5 w-3.5" /></a>
          <Badge tone={a.error ? "bad" : a.can_publish ? "good" : "warning"}>{a.error ? "À reconnecter" : a.can_publish ? "Envoi automatique" : "Chiffres seulement"}</Badge></div>
        <div className="flex flex-wrap gap-2">{(a.error || !a.can_publish) && d.available && <Button size="sm" onClick={() => setSheet(true)}>Reconnecter</Button>}
          {!a.error && <Button size="sm" variant="secondary" loading={busy === "sync"} icon={<RefreshCw className="h-4 w-4" />} onClick={() => act("sync", () => api("/instagram/sync", { method: "POST" }), "Chiffres à jour")}>Actualiser</Button>}</div>
      </div>
      {a.error && <p className="text-sm text-danger">{a.error} En attendant, vos publications se partagent à la main.</p>}
      <p className="text-sm text-ink-muted">{a.synced_at && `Chiffres relevés le ${fmtDateTime(a.synced_at)}. `}<button type="button" className="underline underline-offset-2" onClick={() => setAsk(true)}>Déconnecter</button></p>
      {sheet && <ConnectSheet onClose={() => setSheet(false)} />}
      <ConfirmDialog open={ask} busy={busy === "off"} title="Déconnecter Instagram ?" confirmLabel="Déconnecter" onCancel={() => setAsk(false)} onConfirm={() => act("off", () => api("/instagram", { method: "DELETE" }), "Compte déconnecté").then(() => setAsk(false))}>
        Les chiffres relevés sont effacés de Veanio. Vos publications restent sur Instagram, et celles qui sont programmées se partageront à la main.</ConfirmDialog>
    </Card>
  );
}

function ConnectSheet({ onClose }: { onClose: () => void }) {
  const toast = useToast(), [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); try { window.location.assign((await api<{ url: string }>("/instagram/connect", { method: "POST" })).url); } catch (e) { toast(errorMessage(e), "error"); setBusy(false); } };
  return (
    <Sheet title="Relier Instagram" subtitle="Deux minutes, une seule fois" onClose={onClose} footer={<Button size="lg" className="w-full" loading={busy} onClick={go}>Continuer</Button>}>
      <ol className="list-decimal space-y-3 pl-5 text-sm"><li>Votre compte doit être professionnel, c&apos;est gratuit : dans Instagram, Paramètres, puis Type de compte et outils.</li><li>La page de Meta s&apos;ouvre. Connectez-vous avec Instagram ou Facebook, comme vous préférez. Veanio ne voit jamais votre mot de passe.</li><li>Si Meta vous le demande, créez le compte de votre entreprise (« portefeuille business »), puis choisissez un seul compte Instagram.</li><li>Laissez les autorisations cochées : elles servent à publier et à lire vos chiffres.</li></ol>
      <p className="mt-6 text-sm text-ink-muted">Veanio publie seulement ce que vous avez validé. Vos messages privés et vos abonnés ne sont pas lus. Vous pouvez tout déconnecter quand vous voulez.</p>
    </Sheet>
  );
}

// ------------------------------------------------------------------ idées

/** Choix rapide d'un texte, dans la fenêtre d'une publication. */
function Ideas({ facts, caption, use }: { facts: Facts; caption: string; use: (text: string, plan?: string) => void }) {
  const list = ownIdeas(facts, turn()), [key, setKey] = useState(list[0].key), i = list.find((x) => x.key === key) ?? list[0];
  return (
    <div className="space-y-3 rounded-card bg-sunken p-3">
      <Field label="Idée"><Select value={key} onChange={(e) => setKey(e.target.value)}>{list.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</Select></Field>
      <p className="whitespace-pre-line text-sm">{i.caption}</p>
      <Button size="sm" onClick={() => use(i.caption, brief(i))}>{caption.trim() ? "Remplacer mon texte" : "Utiliser ce texte"}</Button>
    </div>
  );
}

function IdeasTab({ d, onPrepare }: { d: Ready; onPrepare: (i: InstaIdea, url?: string) => void }) {
  const own = ownIdeas(d.facts, turn()), videos = forJob(d.trends, d.facts.vertical);
  const [open, setOpen] = useState<{ idea: InstaIdea; from?: Trend } | null>(null), [all, setAll] = useState(false);
  return (
    <div className="space-y-8">
      <section aria-label="Pour votre métier" className="space-y-3"><div><h2 className="text-xl font-semibold">Pour votre métier</h2><p className="mt-0.5 text-sm text-ink-muted">Avec ce qu&apos;il faut filmer et le texte déjà écrit.</p></div>
        <ul className="overflow-hidden rounded-card bg-surface shadow-card">{own.map((i) => <li key={i.key} className="border-b border-line last:border-b-0"><button type="button" onClick={() => setOpen({ idea: i })} className="flex w-full items-start gap-3 px-4 py-3.5 text-left hover:bg-sunken/70">
          <Lightbulb aria-hidden className="mt-0.5 h-[18px] w-[18px] shrink-0 text-ink-muted" /><span className="min-w-0"><span className="block font-medium">{i.label}</span><span className="mt-0.5 block text-sm text-ink-muted">{i.why}</span></span></button></li>)}</ul></section>
      {videos.length > 0 && <section aria-label="Vidéos qui marchent" className="space-y-3"><div><h2 className="text-xl font-semibold">Vidéos qui marchent</h2><p className="mt-0.5 text-sm text-ink-muted">Repérées par Veanio, avec votre version de chaque idée.</p></div>
        <Card><ol className="divide-y divide-line">{(all ? videos : videos.slice(0, 5)).map((t) => { const i = version(t, d.facts); return (
          <li key={t.id} className="py-4 first:pt-0 last:pb-0"><p className="font-medium">{t.title}</p>
            <p className="mt-1 text-sm text-ink-muted">{NET[t.network]}{t.author ? `, ${t.author}` : ""}{t.views !== null ? <strong className="font-medium text-ink">, {count(t.views)} vues</strong> : t.likes !== null && <strong className="font-medium text-ink">, {count(t.likes)} j&apos;aime</strong>}</p>
            <p className="mt-2 text-sm">{i.why}</p>
            <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" icon={<Lightbulb className="h-4 w-4" />} onClick={() => setOpen({ idea: i, from: t })}>Ma version</Button><ButtonLink size="sm" variant="secondary" href={t.url} target="_blank" rel="noreferrer">Voir la vidéo<ExternalLink aria-hidden className="h-3.5 w-3.5" /></ButtonLink></div></li>); })}</ol>
          {videos.length > 5 && <Button variant="ghost" className="mt-3 w-full" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Voir moins" : `Voir les ${videos.length} vidéos`}</Button>}</Card>
        <p className="text-sm text-ink-muted">Reprenez l&apos;idée, jamais les images, la musique ou les répliques. Chiffres publics approximatifs{videos.some((t) => t.source === "youtube") && ", vues YouTube fournies par YouTube"}.</p></section>}
      {open && <IdeaSheet idea={open.idea} from={open.from} onClose={() => setOpen(null)} onPrepare={() => { setOpen(null); onPrepare(open.idea, open.from?.url); }} />}
    </div>
  );
}

function IdeaSheet({ idea: i, from, onClose, onPrepare }: { idea: InstaIdea; from?: Trend; onClose: () => void; onPrepare: () => void }) {
  const toast = useToast();
  const copy = () => navigator.clipboard.writeText(`${brief(i, from?.url)}\n\n${i.caption}`).then(() => toast("Plan et texte copiés")).catch(() => toast("Copie impossible", "error"));
  return (
    <Sheet title={i.label} subtitle={from ? `D'après « ${from.title} »` : undefined} onClose={onClose} footer={<div className="flex gap-2"><Button variant="secondary" size="lg" className="flex-1 !px-3" icon={<Copy className="h-4 w-4" />} onClick={copy}>Copier</Button><Button size="lg" className="flex-[1.4] !px-3" onClick={onPrepare}>Préparer</Button></div>}>
      <div className="space-y-6">
        <div className="rounded-card bg-sunken p-4"><h3 className="text-sm text-ink-muted">Accroche, dans les deux premières secondes</h3><p className="mt-1 text-lg font-semibold">{i.hook}</p></div>
        <div><h3 className="font-semibold">Ce qu&apos;il faut filmer</h3><ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">{i.shots.map((s) => <li key={s}>{s}</li>)}</ol></div>
        {i.care && <Alert kind="warning">{i.care}</Alert>}
        <div><h3 className="font-semibold">Texte de la publication</h3><p className="mt-2 whitespace-pre-line rounded-control bg-sunken px-3 py-2 text-sm">{i.caption}</p>{/\[/.test(i.caption) && <p className="mt-2 text-sm text-ink-muted">Les passages entre crochets sont à compléter avec vos mots.</p>}</div>
      </div>
    </Sheet>
  );
}

function WeekSheet({ facts, used, slot, onClose, onDone }: { facts: Facts; used: string[]; slot?: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast(), all = useMemo(() => ownIdeas(facts, turn()), [facts]);
  const [list, setList] = useState(() => week(all, used, slot)), [busy, setBusy] = useState(false);
  const swap = (k: number) => { const pool = all.filter((i) => i.key !== "place" && !list.some((x) => x.idea.key === i.key)); if (pool.length) setList(list.map((x, n) => (n === k ? { ...x, idea: pool[(all.findIndex((i) => i.key === x.idea.key) + 1) % pool.length] } : x))); };
  const save = async () => {
    setBusy(true);
    let done = 0;
    try { for (const x of list) { await api("/instagram/publications", { method: "POST", body: { caption: x.idea.caption, brief: brief(x.idea), scheduled_at: x.at.toISOString() } }); done++; } toast("Votre semaine est prête, il reste à filmer"); onDone(); }
    catch (e) { toast(errorMessage(e), "error"); if (done) onDone(); else setBusy(false); }
  };
  return (
    <Sheet title="Préparer ma semaine" subtitle="Trois idées, déjà datées" onClose={onClose} footer={<Button size="lg" className="w-full" loading={busy} disabled={!list.length} onClick={save}>Ajouter à mes brouillons</Button>}>
      {list.length === 0 && <p className="text-sm">Vous avez déjà préparé toutes les idées du moment. De nouvelles arrivent avec vos prestations et vos promotions.</p>}
      <ol className="space-y-3">{list.map((x, k) => <li key={x.idea.key} className="rounded-card border border-line p-4"><p className="text-sm text-ink-muted">{x.at.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}, {x.at.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</p><p className="mt-1 font-medium">{x.idea.label}</p><p className="mt-1 text-sm">{x.idea.why}</p>
        <Button size="sm" variant="ghost" className="-ml-3 mt-1" icon={<Shuffle className="h-4 w-4" />} onClick={() => swap(k)}>Une autre idée</Button></li>)}</ol>
      {list.length > 0 && <p className="mt-5 text-sm text-ink-muted">Rien ne part sans vous : ajoutez une photo ou une vidéo à chaque brouillon, relisez le texte, puis programmez. Si une photo manque le jour même, vous recevez un rappel.</p>}
    </Sheet>
  );
}

// ------------------------------------------------------------------ résultats

function ResultsTab({ d, days, setDays }: { d: Ready; days: number; setDays: (n: number) => void }) {
  const me = useMe(), toast = useToast(), r = d.results, c = r.current, p = r.previous, before = `${days} j d'avant`, other = !!me.tenant.complement?.enabled;
  const copy = () => navigator.clipboard.writeText(d.link).then(() => toast("Lien copié")).catch(() => toast("Copie impossible", "error"));
  const followers = r.days.filter((x) => x.followers !== null).map((x) => ({ day: x.day, value: x.followers! }));
  return (
    <div className="space-y-6">
      <div className="sm:w-72"><Segmented label="Période" value={days} onChange={setDays} options={[[7, "7 jours"], [28, "28 jours"], [90, "90 jours"]]} /></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {!other && <Figure label="Rendez-vous venus d'Instagram" value={r.bookings.current}><Delta value={r.bookings.current} previous={r.bookings.previous} suffix={before} /></Figure>}
        {d.connected && <>
          <Figure label="Abonnés" value={num(c.followers)}>{c.gained !== null && <span className={cx("font-medium", c.gained > 0 ? "text-success" : c.gained < 0 && "text-danger")}>{c.gained > 0 ? "+" : c.gained < 0 ? "−" : ""}{Math.abs(c.gained)} sur la période</span>}</Figure>
          <Figure label="Vues" value={num(c.views)}>{c.views !== null && p.views !== null && <Delta value={c.views} previous={p.views} suffix={before} />}</Figure>
          <Figure label="Personnes touchées" value={num(c.reach)}>Total des jours, une même personne peut compter plusieurs fois</Figure></>}
      </div>
      <Card><h2 className="font-semibold">Le lien à mettre dans votre bio</h2><p className="mt-1 text-sm text-ink-muted">{other ? "C'est lui qui transforme vos vues en rendez-vous." : "Il mène à votre page de réservation, et permet de compter les rendez-vous venus d'Instagram."}</p>
        <div className="mt-3 flex items-center gap-2 rounded-control bg-sunken px-3 py-2"><code className="min-w-0 flex-1 break-all text-xs">{d.link}</code><button type="button" aria-label="Copier le lien" onClick={copy} className="rounded p-1.5 hover:bg-surface"><Copy className="h-4 w-4" /></button></div>
        <p className="mt-3 text-sm text-ink-muted">Dans Instagram : votre profil, Modifier le profil, Liens, Ajouter un lien externe.</p></Card>
      {!d.connected ? <Alert kind="info">{d.available ? "Reliez votre compte pour voir ici vos abonnés, vos vues et vos meilleures publications." : "Vos abonnés, vos vues et vos meilleures publications s'afficheront ici quand la connexion à Instagram sera ouverte."}</Alert> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card><LineChart title="Abonnés" points={followers} />{r.best && <p className="mt-3 rounded-control bg-signal-soft px-3 py-2 text-sm">Vos publications font le plus de vues <strong>le {r.best.day}</strong> et <strong>{r.best.slot}</strong> (sur {r.best.posts} publications).</p>}</Card>
          <Card><CardHeader title="Meilleures publications" description="Classées par vues" />
            {r.posts.length === 0 ? <p className="text-sm text-ink-muted">Aucune publication sur la période.</p> : <ol className="-my-1 divide-y divide-line">{r.posts.slice(0, 6).map((q) => <li key={q.external_id} className="py-2.5"><div className="flex items-start justify-between gap-3">{q.url ? <a href={q.url} target="_blank" rel="noreferrer" className="line-clamp-2 text-sm font-medium hover:underline">{q.caption ?? "Sans légende"}</a> : <span className="line-clamp-2 text-sm font-medium">{q.caption ?? "Sans légende"}</span>}<span className="tabular shrink-0 text-sm font-semibold">{num(q.views)} vues</span></div>
              <p className="mt-0.5 text-xs text-ink-muted">{dayShort(q.posted_at)}{q.likes !== null && `, ${num(q.likes)} j'aime`}{q.comments !== null && `, ${num(q.comments)} commentaire${q.comments > 1 ? "s" : ""}`}{q.engagement !== null && `, ${percent(q.engagement)} de réactions`}</p></li>)}</ol>}</Card>
        </div>)}
    </div>
  );
}
