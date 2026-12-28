"use client";
// Vidéos qui marchent dans nos métiers, et notre version de chacune : accroche, plan de tournage, texte.
import { CalendarPlus, Copy, ExternalLink, Lightbulb, Link2, RefreshCw, Star, X } from "lucide-react";
import { useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { useStaff } from "@/components/crm/CrmShell";
import type { Start } from "@/components/pilot/Publications";
import { useLoad } from "@/components/pilot/common";
import { Alert, Badge, Button, ButtonLink, Card, Field, IconButton, Input, Select, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { TRADES } from "@/lib/publications";
import { typo } from "@/lib/typo";
import { HUNTS, type Trend, type Trends as Data, count, hunt, idea, notes } from "@/lib/trends";

const NET = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube" };
const figures = (t: Trend) => [t.views !== null && `${count(t.views)} vues`, t.likes !== null && `${count(t.likes)} j'aime`].filter(Boolean).join(", ");
const when = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });

export function Trends({ onPrepare }: { onPrepare: (s: Start) => void }) {
  const staff = useStaff(), toast = useToast();
  const { data: d, error, load } = useLoad<Data>("/crm/tendances");
  const [open, setOpen] = useState<Trend | null>(null);
  const [sheet, setSheet] = useState<"lien" | "cle" | null>(null);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState("");
  if (error) return <Alert>{error}</Alert>;
  if (!d) return null;
  if (!d.ready) return null;
  const mark = async (t: Trend, status: Trend["status"], msg: string) => { setBusy(t.id); try { await api(`/crm/tendances/${t.id}`, { method: "PUT", body: { status } }); toast(msg); await load(); } catch (e) { toast(errorMessage(e), "error"); } setBusy(""); };
  const renew = async () => { setBusy("renew"); try { const r = await api<{ found: number }>("/crm/tendances/actualiser", { method: "POST" }); toast(r.found ? `${r.found} vidéos trouvées` : "Rien de nouveau cette semaine"); await load(); } catch (e) { toast(errorMessage(e), "error"); } setBusy(""); };
  const shown = all ? d.items : d.items.slice(0, 5), youtube = d.items.some((t) => t.source === "youtube");
  return (
    <section aria-label="Vidéos qui marchent" className="space-y-4 border-t border-line pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-semibold">Vidéos qui marchent</h2><p className="mt-0.5 text-sm text-ink-muted">Repérées dans nos métiers, avec notre version de chaque idée.</p></div>
        {staff.can.edit && <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" icon={<Link2 className="h-4 w-4" />} onClick={() => setSheet("lien")}>Ajouter un lien</Button>
          {d.auto && staff.can.manage_access && <Button size="sm" variant="secondary" loading={busy === "renew"} icon={<RefreshCw className="h-4 w-4" />} onClick={renew}>Actualiser</Button>}</div>}
      </div>
      {!d.auto && staff.can.manage_access && <Alert kind="info">Pour recevoir dix nouvelles vidéos chaque semaine, il manque une clé YouTube gratuite. <button type="button" className="font-medium underline underline-offset-2" onClick={() => setSheet("cle")}>Voir les étapes</button></Alert>}
      <Card>
        {d.items.length === 0 && <p className="text-sm text-ink-muted">La liste est vide. Ajoutez le lien d&apos;une vidéo qui vous plaît.</p>}
        <ol className="divide-y divide-line">{shown.map((t, i) => (
          <li key={t.id} className="flex gap-3 py-4 first:pt-0 last:pb-0">
            <span aria-hidden className="tabular w-6 shrink-0 text-lg font-semibold text-ink-subtle">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">{t.title}</p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted"><Badge tone="neutral">{TRADES[t.trade]?.label ?? TRADES.tous.label}</Badge><span>{NET[t.network]}{t.author ? `, ${t.author}` : ""}</span>{figures(t) && <span className="font-medium text-ink">{figures(t)}</span>}</p>
              <p className="mt-2 text-sm">{idea(t.theme, t.trade).why}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2"><Button size="sm" icon={<Lightbulb className="h-4 w-4" />} onClick={() => setOpen(t)}>Notre version</Button>
                <ButtonLink size="sm" variant="secondary" href={t.url} target="_blank" rel="noreferrer">Voir la vidéo<ExternalLink aria-hidden className="h-3.5 w-3.5" /></ButtonLink>
                {staff.can.edit && <span className="ml-auto flex"><IconButton label={t.status === "gardee" ? `Ne plus garder ${t.title}` : `Garder et montrer aux clients ${t.title}`} disabled={busy === t.id} onClick={() => mark(t, t.status === "gardee" ? "nouvelle" : "gardee", t.status === "gardee" ? "Retirée des vidéos gardées" : "Gardée, et montrée à vos clients")}><Star className="h-4 w-4" fill={t.status === "gardee" ? "currentColor" : "none"} /></IconButton>
                  <IconButton label={`Écarter ${t.title}`} disabled={busy === t.id} onClick={() => mark(t, "ecartee", "Écartée")}><X className="h-4 w-4" /></IconButton></span>}</div>
            </div>
          </li>))}</ol>
        {d.items.length > 5 && <Button variant="ghost" className="mt-3 w-full" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Voir moins" : `Voir les ${d.items.length} vidéos`}</Button>}
      </Card>
      <p className="text-sm text-ink-muted">Vos clients voient notre sélection et les vidéos gardées d&apos;une étoile, avec une version pour leur métier. On reprend l&apos;idée, jamais les images, la musique ou les répliques. {d.items.length > 0 && <>Chiffres publics approximatifs, relevés le {when(d.items.reduce((m, t) => (t.seen_at > m ? t.seen_at : m), d.items[0].seen_at))}{youtube && ", vues YouTube fournies par YouTube"}.</>}</p>
      <div className="flex flex-wrap items-center gap-2"><span className="text-sm text-ink-muted">Chercher sur TikTok :</span>{HUNTS.map(([label, words]) => <a key={label} href={hunt(words)} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center rounded-full border border-line px-3 text-sm hover:bg-sunken">{label}</a>)}</div>
      {open && <IdeaSheet t={open} onClose={() => setOpen(null)} onPrepare={(s) => { setOpen(null); onPrepare(s); }} />}
      {sheet === "lien" && <LinkSheet onClose={() => setSheet(null)} onAdded={() => { setSheet(null); load(); }} />}
      {sheet === "cle" && <KeySheet onClose={() => setSheet(null)} />}
    </section>
  );
}

function IdeaSheet({ t, onClose, onPrepare }: { t: Trend; onClose: () => void; onPrepare: (s: Start) => void }) {
  const staff = useStaff(), toast = useToast();
  const [trade, setTrade] = useState(TRADES[t.trade] ? t.trade : "tous");
  const [busy, setBusy] = useState(false);
  const i = idea(t.theme, trade);
  const copy = () => navigator.clipboard.writeText(notes(i, t.url)).then(() => toast("Plan et texte copiés")).catch(() => toast("Copie impossible", "error"));
  const plan = async () => {
    setBusy(true);
    try { await api("/crm/pilotage/contenus", { method: "POST", body: { title: `${i.label} : ${i.hook}`.slice(0, 160), channel: "tiktok", status: "a_faire", notes: notes(i, t.url) } }); toast("Ajoutée au calendrier marketing"); onClose(); } catch (e) { toast(errorMessage(e), "error"); }
    setBusy(false);
  };
  return (
    <Sheet title={i.label} subtitle={`D'après « ${t.title} »`} onClose={onClose} footer={staff.can.edit && <div className="flex gap-2">
      <Button variant="secondary" size="lg" className="flex-1 !px-3" loading={busy} icon={<CalendarPlus className="h-4 w-4" />} onClick={plan}>Calendrier</Button>
      <Button size="lg" className="flex-[1.4] !px-3" onClick={() => onPrepare({ caption: i.caption, networks: ["instagram", "tiktok"] })}>Préparer</Button></div>}>
      <div className="space-y-6">
        <Field label="Métier"><Select value={trade} onChange={(e) => setTrade(e.target.value)}>{Object.entries(TRADES).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</Select></Field>
        <div><h3 className="font-semibold">Pourquoi ça marche</h3><p className="mt-1 text-sm">{i.why}</p></div>
        <div className="rounded-card bg-sunken p-4"><h3 className="text-sm text-ink-muted">Accroche, dans les deux premières secondes</h3><p className="mt-1 text-lg font-semibold">{i.hook}</p></div>
        <div><h3 className="font-semibold">Plan de tournage</h3><ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">{i.shots.map((s) => <li key={s}>{s}</li>)}</ol></div>
        <div><h3 className="font-semibold">Texte de la publication</h3><p className="mt-2 whitespace-pre-line rounded-control bg-sunken px-3 py-2 text-sm">{i.caption}</p></div>
        <Button variant="ghost" className="w-full" icon={<Copy className="h-4 w-4" />} onClick={copy}>Copier le plan et le texte</Button>
      </div>
    </Sheet>
  );
}

function LinkSheet({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const toast = useToast();
  const [url, setUrl] = useState(""), [title, setTitle] = useState(""), [trade, setTrade] = useState("");
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try { await api("/crm/tendances", { method: "POST", body: { url, title: title.trim() || null, trade: trade || null } }); toast("Vidéo ajoutée"); onAdded(); } catch (x) { setError(errorMessage(x)); setBusy(false); }
  };
  return (
    <Sheet title="Ajouter une vidéo" subtitle="TikTok, Instagram ou YouTube" onClose={onClose}>
      <form onSubmit={save} className="space-y-5">
        <Field label="Lien de la vidéo" hint="Dans l'application : Partager, puis Copier le lien."><Input type="url" inputMode="url" required maxLength={500} placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
        <Field label="Ce qui s'y passe" optional hint="Obligatoire pour Instagram, qui ne donne pas le titre. Exemple : une cliente arrive en retard."><Input maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Métier"><Select value={trade} onChange={(e) => setTrade(e.target.value)}><option value="">À deviner d&apos;après le titre</option>{Object.entries(TRADES).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</Select></Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" size="lg" className="w-full" loading={busy}>Ajouter</Button>
      </form>
    </Sheet>
  );
}

const STEPS = typo(["Ouvrez Google Cloud avec votre compte Google et créez un projet, par exemple « Veanio vidéos ».", "Cherchez « YouTube Data API v3 » et touchez « Activer ».", "Dans « Identifiants », créez une clé API. Limitez-la à « YouTube Data API v3 ».", "Copiez la clé sur Render, service API, onglet Environment, sous le nom ci-dessous."]);
function KeySheet({ onClose }: { onClose: () => void }) {
  const toast = useToast(), name = "VENIO_YOUTUBE_KEY";
  return (
    <Sheet title="Dix nouvelles vidéos par semaine" subtitle="À faire une seule fois, gratuit" onClose={onClose}>
      <p className="mb-5 text-sm">Seul YouTube donne accès aux vidéos les plus vues des autres comptes. Beaucoup de vidéos courtes y sont aussi publiées. Pour TikTok et Instagram, collez les liens qui vous plaisent.</p>
      <ol className="list-decimal space-y-3 pl-5 text-sm">{STEPS.map((t) => <li key={t}>{t}</li>)}</ol>
      <div className="mt-4 flex items-center gap-2 rounded-control bg-sunken px-3 py-2"><code className="min-w-0 flex-1 break-all text-xs">{name}</code><button type="button" aria-label="Copier" onClick={() => navigator.clipboard.writeText(name).then(() => toast("Copié")).catch(() => toast("Copie impossible", "error"))} className="rounded p-1.5 hover:bg-surface"><Copy className="h-4 w-4" /></button></div>
      <p className="mt-4 text-sm text-ink-muted">N&apos;envoyez la clé à personne. Une fois Render redémarré, la recherche se lance toute seule, puis chaque semaine.</p>
      <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noreferrer" className="mt-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium underline underline-offset-2">Ouvrir Google Cloud<ExternalLink aria-hidden className="h-4 w-4" /></a>
    </Sheet>
  );
}
