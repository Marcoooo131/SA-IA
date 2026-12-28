"use client";
// Publications Instagram et TikTok : préparer, valider, suivre, partager depuis le téléphone.
// Le même écran sert au back-office (comptes de Veanio) et à chaque entreprise (son compte Instagram) : voir « Desk ».
import { CalendarClock, Check, Copy, Download, ExternalLink, Film, Pencil, Plus, RotateCw, Share2, Sparkles, Trash2, Upload, X } from "lucide-react";
import { type ReactNode, createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { Segmented, useLoad } from "@/components/pilot/common";
import { Alert, Badge, type BadgeTone, Button, ButtonLink, Card, Checkbox, ConfirmDialog, EmptyState, Field, IconButton, Input, Switch, Textarea, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useVeanio } from "@/lib/veanio";
import { fmtDateTime } from "@/lib/format";
import { CHANNELS, type Content, type Network } from "@/lib/pilot";
import { captionOf } from "@/lib/trends";
import { MAX_CAPTION, type Net, type PubFile, type PubState, type Publication, type Publications as List, VISIBLE, checkVideo, isVideo, mb, review, title, toJpeg, upload } from "@/lib/publications";

const STATE: Record<PubState, { label: string; tone: BadgeTone }> = {
  brouillon: { label: "Brouillon", tone: "neutral" }, programme: { label: "Programmée", tone: "info" }, envoi: { label: "Envoi en cours", tone: "info" },
  a_faire: { label: "À partager", tone: "warning" }, publie: { label: "En ligne", tone: "good" }, echec: { label: "Pas partie", tone: "bad" },
};
const say = (e: unknown) => (e instanceof Error && e.constructor === Error ? e.message : errorMessage(e));
const toShare = (p: Publication) => p.targets.some((t) => t.status === "a_faire");
const names = (l: { network: Net }[]) => l.map((t) => CHANNELS[t.network]).join(" et ");
/** Heure locale au format des champs « date et heure ». */
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export type Start = { pub?: Publication; caption?: string; brief?: string; networks?: Net[]; contentId?: string; day?: string | null };
export type Helper = (p: { caption: string; use: (text: string, brief?: string) => void }) => ReactNode;
/** Qui publie, et où : adresse de l'API, réseaux proposés, droits, aide à l'écriture, moments qui marchent. */
export type Desk = { base: string; nets: Net[]; edit: boolean; approve: boolean; helper: Helper; best: Partial<Record<Net, Network["best"]>>; team?: boolean };
const DeskContext = createContext<Desk | null>(null);
const useDesk = () => useContext(DeskContext)!;

/** « wish » : publication à commencer, demandée par une idée de vidéo. */
export function Publications(p: { desk: Desk; wish?: Start | null; onWish?: () => void; onChange?: (l: Publication[]) => void; aside?: ReactNode }) {
  return <DeskContext.Provider value={p.desk}><Board {...p} /></DeskContext.Provider>;
}

function Board({ wish, onWish, onChange, aside }: { wish?: Start | null; onWish?: () => void; onChange?: (l: Publication[]) => void; aside?: ReactNode }) {
  const desk = useDesk(), toast = useToast();
  const { data: d, error, load } = useLoad<List>(desk.base);
  useEffect(() => { if (d) onChange?.(d.items); }, [d, onChange]);
  useVeanio(load);
  const [start, setStart] = useState<Start | null>(null);
  const [share, setShare] = useState<string | null>(null);
  const [gone, setGone] = useState<Publication | null>(null);
  const [busy, setBusy] = useState("");
  const asked = useRef(false);

  // Lien reçu par e-mail (?publication=…) ou depuis le calendrier marketing (?contenu=…).
  useEffect(() => {
    if (!d?.ready || asked.current) return;
    asked.current = true;
    const q = new URLSearchParams(window.location.search), id = q.get("publication"), line = q.get("contenu");
    if (!id && !line) return;
    window.history.replaceState(null, "", window.location.pathname);
    const pub = d.items.find((p) => p.id === id);
    if (pub) { if (toShare(pub)) setShare(pub.id); else if (pub.state === "brouillon" && desk.edit) setStart({ pub }); }
    if (line && desk.team && desk.edit) api<{ items: Content[] }>("/crm/pilotage/marketing").then((m) => {
      const c = m.items.find((i) => i.id === line);
      if (c) setStart({ caption: c.notes ? captionOf(c.notes) : c.title, networks: [c.channel === "tiktok" ? "tiktok" : "instagram"], contentId: c.id, day: c.planned_on });
    }).catch(() => {});
  }, [d, desk.edit, desk.team]);

  useEffect(() => { if (wish) { setStart(wish); onWish?.(); } }, [wish, onWish]);

  const sending = !!d?.items.some((p) => p.state === "envoi" || p.muse_at);
  useEffect(() => {
    if (!sending) return;
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [sending, load]);

  if (error) return <Alert>{error}</Alert>;
  if (!d) return null;
  if (!d.ready) return <Alert kind="info">Les publications arrivent dans quelques minutes : une mise à jour est en cours.</Alert>;
  const act = async (key: string, f: () => Promise<unknown>, msg: string) => { setBusy(key); try { await f(); toast(msg); await load(); } catch (e) { toast(errorMessage(e), "error"); } setBusy(""); };
  const groups: [string, Publication[]][] = [
    ["À vous de jouer", d.items.filter((p) => p.state === "a_faire" || p.state === "echec")], ["Programmées", d.items.filter((p) => p.state === "programme" || p.state === "envoi")],
    ["Brouillons", d.items.filter((p) => p.state === "brouillon")], ["En ligne", d.items.filter((p) => p.state === "publie").reverse().slice(0, 6)]];
  const shared = d.items.find((p) => p.id === share);
  return (
    <section aria-label="Publications" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-semibold">Publications</h2><p className="mt-0.5 text-sm text-ink-muted">Rien ne part sans votre validation.</p></div>
        {desk.edit && <div className="flex flex-wrap gap-2"><Button icon={<Plus className="h-4 w-4" />} onClick={() => setStart({})}>Nouvelle publication</Button>{aside}</div>}
      </div>
      {d.items.length === 0 && <EmptyState title="Aucune publication pour l'instant" icon={<Film className="h-7 w-7" />}>Ajoutez une vidéo, choisissez un texte et une heure. Vous recevez un rappel, ou la publication part toute seule si Instagram est relié.</EmptyState>}
      {groups.filter(([, l]) => l.length).map(([name, list]) => (
        <Card key={name}><h3 className="mb-1 font-semibold">{name}</h3>
          <ul className="divide-y divide-line">{list.map((p) => (
            <li key={p.id} className="flex gap-3 py-3 last:pb-0">
              <Thumb p={p} />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm font-medium">{title(p.caption)}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted"><Badge tone={STATE[p.state].tone}>{STATE[p.state].label}</Badge>{p.state === "brouillon" && !p.files.some((f) => f.ready) && <span>{p.files_gone ? "Fichier effacé, à remettre" : "Photo ou vidéo à ajouter"}</span>}{desk.nets.length > 1 && <span>{names(p.targets)}</span>}{p.scheduled_at && p.state !== "envoi" && <span>{fmtDateTime(p.scheduled_at)}</span>}</p>
                {p.targets.filter((t) => t.error).map((t) => <p key={t.network} className="mt-1.5 text-sm text-danger">{t.error}</p>)}
                {p.muse_at && <p className="mt-1.5 text-sm">Confiée à Muse le {fmtDateTime(p.muse_at)}. Regardez sur Instagram avant de la partager vous-même.</p>}
                <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
                  {toShare(p) && desk.edit && <Button size="sm" icon={<Share2 className="h-4 w-4" />} onClick={() => setShare(p.id)}>Partager</Button>}
                  {p.state === "brouillon" && desk.edit && <Button size="sm" variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => setStart({ pub: p })}>Continuer</Button>}
                  {desk.approve && p.targets.filter((t) => t.status === "echec").map((t) => <Button key={t.network} size="sm" loading={busy === `r${p.id}`} icon={<RotateCw className="h-4 w-4" />} onClick={() => act(`r${p.id}`, () => api(`${desk.base}/${p.id}/${t.network}/reessayer`, { method: "POST" }), "Nouvel essai lancé")}>Réessayer</Button>)}
                  {desk.approve && ["programme", "a_faire", "echec"].includes(p.state) && !p.targets.some((t) => t.status === "publie") && <Button size="sm" variant="secondary" loading={busy === `b${p.id}`} icon={<Pencil className="h-4 w-4" />}
                    onClick={() => act(`b${p.id}`, async () => { const pub = await api<Publication>(`${desk.base}/${p.id}/reprendre`, { method: "POST" }); if (pub.state === "brouillon") setStart({ pub }); }, "Repassée en brouillon")}>Modifier</Button>}
                  {p.targets.filter((t) => t.url).map((t) => <ButtonLink key={t.network} size="sm" variant="secondary" href={t.url!} target="_blank" rel="noreferrer">Voir sur {CHANNELS[t.network]}<ExternalLink aria-hidden className="h-3.5 w-3.5" /></ButtonLink>)}
                </div>
              </div>
              {desk.edit && p.state !== "envoi" && (!p.validated_at || desk.approve) && <IconButton label={`Supprimer ${title(p.caption)}`} onClick={() => setGone(p)}><Trash2 className="h-4 w-4" /></IconButton>}
            </li>))}</ul></Card>))}
      {start && <Composer start={start} auto={!!d.auto?.instagram} onClose={() => { setStart(null); load(); }} onLaunched={(p) => { setStart(null); load(); if (toShare(p)) setShare(p.id); }} />}
      {shared && toShare(shared) && <ShareSheet p={shared} onClose={() => setShare(null)} reload={load} />}
      <ConfirmDialog open={!!gone} busy={busy === "off"} title="Supprimer cette publication ?" confirmLabel="Supprimer" onCancel={() => setGone(null)} onConfirm={() => act("off", () => api(`${desk.base}/${gone!.id}`, { method: "DELETE" }), "Supprimée").then(() => setGone(null))}>
        {gone?.targets.some((t) => t.status === "publie") ? "Elle disparaît d'ici avec son fichier. Ce qui est en ligne sur les réseaux y reste." : "Le texte et le fichier sont effacés."}</ConfirmDialog>
    </section>
  );
}

function Thumb({ p }: { p: Publication }) {
  const f = p.files.find((x) => x.ready && x.url), box = "h-20 w-14 shrink-0 rounded-control bg-sunken object-cover";
  if (!f) return <span className={cx(box, "grid place-items-center text-ink-subtle")}><Film aria-hidden className="h-5 w-5" /></span>;
  // eslint-disable-next-line @next/next/no-img-element
  return isVideo(f) ? <video src={`${f.url}#t=${Math.max(0.1, p.cover_ms / 1000)}`} muted playsInline preload="metadata" aria-hidden className={box} /> : <img src={f.url!} alt="" className={box} />;
}

// ------------------------------------------------------------------ préparer

function Composer({ start, auto, onClose, onLaunched }: { start: Start; auto: boolean; onClose: () => void; onLaunched: (p: Publication) => void }) {
  const desk = useDesk(), toast = useToast(), pub = start.pub, Help = desk.helper;
  const [id, setId] = useState(pub?.id ?? "");
  const [files, setFiles] = useState<PubFile[]>(pub?.files.filter((f) => f.ready) ?? []);
  const [caption, setCaption] = useState(pub?.caption ?? start.caption ?? "");
  const [brief, setBrief] = useState(pub?.brief ?? start.brief ?? "");
  const [nets, setNets] = useState<Net[]>(pub?.targets.map((t) => t.network) ?? start.networks ?? desk.nets);
  const [cover, setCover] = useState(pub?.cover_ms ?? 0);
  const [ai, setAi] = useState(pub?.ai_label ?? false);
  const [when, setWhen] = useState<"plus_tard" | "maintenant">("plus_tard");
  const [at, setAt] = useState(pub?.scheduled_at ? local(new Date(pub.scheduled_at)) : start.day ? `${start.day}T18:30` : "");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [ask, setAsk] = useState(false);
  const [helper, setHelper] = useState(false);
  const video = useRef<HTMLVideoElement>(null), picker = useRef<HTMLInputElement>(null), dirty = useRef(false);
  const touch = <T,>(set: (v: T) => void) => (v: T) => { dirty.current = true; set(v); };
  const film = files.find(isVideo), points = review(caption, nets), stop = points.some((x) => x.stop);
  const best = nets.map((x) => desk.best[x]).find(Boolean);

  const body = () => ({ caption, brief: brief || null, networks: nets, cover_ms: cover, ai_label: ai, scheduled_at: at ? new Date(at).toISOString() : null });
  const save = async (): Promise<string> => {
    if (id) await api(`${desk.base}/${id}`, { method: "PUT", body: body() });
    else {
      const p = await api<Publication>(desk.base, { method: "POST", body: { ...body(), content_id: start.contentId ?? null } });
      setId(p.id); dirty.current = false;
      return p.id;
    }
    dirty.current = false;
    return id;
  };
  const pick = async (list: FileList | null) => {
    if (!list?.length) return;
    setError("");
    try {
      const chosen = [...list], movie = chosen.find((f) => f.type.startsWith("video/"));
      if (movie && (chosen.length > 1 || files.length)) throw new Error("Une seule vidéo par publication, sans photo à côté.");
      if (film) throw new Error("Retirez d'abord la vidéo en place.");
      if (files.length + chosen.length > 10) throw new Error("10 photos au maximum par publication.");
      if (movie) await checkVideo(movie);
      setProgress(0);
      const pubId = id || (await save());
      for (const [i, f] of chosen.entries()) {
        const data = movie ? f : await toJpeg(f), mime = movie ? f.type : "image/jpeg";
        const slot = await api<{ id: string; upload_url: string }>(`${desk.base}/${pubId}/fichiers`, { method: "POST", body: { mime, bytes: data.size } });
        await upload(slot.upload_url, slot.id, data, mime, (v) => setProgress((i + v) / chosen.length));
        const p = await api<Publication>(`${desk.base}/${pubId}/fichiers/${slot.id}/recu`, { method: "POST" });
        setFiles(p.files.filter((x) => x.ready));
      }
      if (movie) setCover(0);
    } catch (e) { setError(say(e)); }
    setProgress(null);
    if (picker.current) picker.current.value = "";
  };
  const drop = async (f: PubFile) => {
    setBusy(f.id);
    try { const p = await api<Publication>(`${desk.base}/${id}/fichiers/${f.id}`, { method: "DELETE" }); setFiles(p.files.filter((x) => x.ready)); setCover(0); } catch (e) { setError(errorMessage(e)); }
    setBusy("");
  };
  const check = (): string => {
    if (progress !== null) return "Attendez la fin de l'envoi du fichier.";
    if (!files.length) return "Ajoutez une vidéo ou une photo.";
    if (!caption.trim()) return "Écrivez le texte de la publication.";
    if (stop) return points.find((x) => x.stop)!.text;
    if (when === "plus_tard" && !at) return "Choisissez une date et une heure.";
    if (when === "plus_tard" && new Date(at) < new Date()) return "Cette heure est déjà passée. Choisissez-en une autre.";
    return "";
  };
  const launch = async () => {
    setBusy("go"); setError("");
    try {
      const pubId = await save();
      const p = await api<Publication>(`${desk.base}/${pubId}/valider`, { method: "POST", body: { now: when === "maintenant" } });
      toast(p.state === "programme" ? "Publication programmée" : p.state === "a_faire" ? "Prête à partager" : "Envoi lancé");
      onLaunched(p);
    } catch (e) { setError(errorMessage(e)); setAsk(false); }
    setBusy("");
  };
  /** Fermer garde le travail : un brouillon est enregistré dès qu'il y a quelque chose dedans. */
  const leave = useCallback(async () => {
    if (dirty.current && progress === null && (id || caption.trim())) { try { await save(); toast("Brouillon enregistré"); } catch (e) { toast(errorMessage(e), "error"); } }
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, caption, nets, cover, ai, at, progress]);
  const self = nets.filter((x) => x === "instagram" && auto), hand = nets.filter((x) => !self.includes(x));
  const problem = check();
  return (
    <>
      <Sheet title={pub ? "Modifier la publication" : "Nouvelle publication"} onClose={leave} footer={<div className="space-y-2">
        {error && <Alert>{error}</Alert>}
        <div className="flex gap-2">
          <Button variant="secondary" size="lg" className="flex-1 !px-3" loading={busy === "save"} disabled={progress !== null} onClick={async () => { setBusy("save"); setError(""); try { await save(); toast("Brouillon enregistré"); onClose(); } catch (e) { setError(errorMessage(e)); setBusy(""); } }}>Brouillon</Button>
          {desk.approve && <Button size="lg" className="flex-[1.6] !px-3" disabled={progress !== null} onClick={() => { if (problem) setError(problem); else { setError(""); setAsk(true); } }}>{when === "maintenant" ? "Publier" : "Programmer"}</Button>}
        </div>
        {!desk.approve && <p className="text-center text-xs text-ink-muted">Un administrateur validera la publication.</p>}
      </div>}>
        <div className="space-y-7">
          {brief && <details open={!files.length} className="rounded-card bg-sunken px-4 py-3"><summary className="cursor-pointer font-semibold">Ce qu&apos;il faut filmer</summary><p className="mt-3 whitespace-pre-line break-words text-sm">{brief}</p></details>}
          <div className="space-y-3">
            <h3 className="font-semibold">Vidéo ou photos</h3>
            {film && <div className="space-y-2">
              {film.url ? <video ref={video} src={film.url} controls playsInline preload="metadata" className="mx-auto max-h-80 rounded-card bg-ink" /> : <p className="text-sm text-ink-muted">Vidéo reçue ({mb(film.bytes)}).</p>}
              <div className="flex flex-wrap items-center justify-center gap-2">
                {film.url && <Button size="sm" variant="secondary" icon={cover ? <Check className="h-4 w-4" /> : undefined} onClick={() => touch(setCover)(Math.round((video.current?.currentTime ?? 0) * 1000))}>{cover ? "Couverture choisie, changer" : "Couverture : l'image affichée"}</Button>}
                <Button size="sm" variant="ghost" loading={busy === film.id} onClick={() => drop(film)}>Retirer</Button></div>
              <p className="text-center text-xs text-ink-muted">Avancez la vidéo jusqu&apos;à l&apos;image voulue, puis touchez le bouton. Pour Instagram.</p></div>}
            {!film && files.length > 0 && <ul className="flex flex-wrap gap-2">{files.map((f, i) => <li key={f.id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {f.url ? <img src={f.url} alt={`Photo ${i + 1}`} className="h-28 rounded-control object-cover" /> : <span className="grid h-28 w-24 place-items-center rounded-control bg-sunken text-sm">Photo {i + 1}</span>}
              <button type="button" aria-label={`Retirer la photo ${i + 1}`} disabled={!!busy} onClick={() => drop(f)} className="absolute right-1 top-1 rounded-full bg-ink/80 p-1.5 text-white"><X className="h-3.5 w-3.5" /></button></li>)}</ul>}
            <input ref={picker} type="file" accept="video/mp4,video/quicktime,image/*" multiple className="sr-only" aria-label="Choisir une vidéo ou des photos" tabIndex={-1} onChange={(e) => pick(e.target.files)} />
            {progress !== null ? <div role="status" className="space-y-1.5"><div className="h-2 overflow-hidden rounded-full bg-sunken"><div className="h-full rounded-full bg-signal transition-[width]" style={{ width: `${Math.max(4, progress * 100)}%` }} /></div><p className="text-sm text-ink-muted">Envoi du fichier, {Math.round(progress * 100)} %. Gardez cette page ouverte.</p></div>
              : !film && files.length < 10 && <button type="button" onClick={() => picker.current?.click()} className="press flex min-h-24 w-full flex-col items-center justify-center gap-1.5 rounded-card border border-dashed border-line-strong px-4 py-5 text-sm hover:bg-sunken/60"><Upload aria-hidden className="h-5 w-5 text-ink-muted" /><span className="font-medium">{files.length ? "Ajouter une photo" : "Choisir une vidéo ou des photos"}</span><span className="text-xs text-ink-muted">Vidéo MP4 ou MOV, 50 Mo au maximum. Ou jusqu&apos;à 10 photos.</span></button>}
          </div>

          {desk.nets.length > 1 && <fieldset className="space-y-3"><legend className="mb-3 font-semibold">Où</legend>
            {desk.nets.map((x) => <Checkbox key={x} checked={nets.includes(x)} onChange={(e) => { const l = desk.nets.filter((k) => (k === x ? e.target.checked : nets.includes(k))); if (l.length) touch(setNets)(l); }} label={CHANNELS[x]}
              description={x === "instagram" && auto ? "Part tout seul à l'heure choisie" : x === "instagram" ? "Rappel à l'heure choisie, vous partagez en deux touches. Reliez Instagram plus bas pour l'envoi automatique." : "Rappel à l'heure choisie, vous partagez en deux touches"} />)}
          </fieldset>}

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3"><h3 className="font-semibold">Texte</h3><Button size="sm" variant="ghost" icon={<Sparkles className="h-4 w-4" />} aria-expanded={helper} onClick={() => setHelper(!helper)}>Proposer un texte</Button></div>
            {helper && <Help caption={caption} use={(t, plan) => { touch(setCaption)(t); if (plan) setBrief(plan); setHelper(false); }} />}
            <Field label="Texte de la publication"><Textarea rows={8} maxLength={MAX_CAPTION} value={caption} onChange={(e) => touch(setCaption)(e.target.value)} placeholder="Commencez par la phrase qui donne envie de regarder" /></Field>
            {caption.trim() && <p className="rounded-control bg-sunken px-3 py-2 text-sm"><span className="mb-1 block text-xs text-ink-muted">Ce qu&apos;on voit avant de toucher « plus »</span>{caption.trim().slice(0, VISIBLE)}{caption.trim().length > VISIBLE && <span className="text-ink-muted">… plus</span>}</p>}
            {points.map((x) => <p key={x.text} className={cx("text-sm", x.stop ? "font-medium text-danger" : "text-warning")}>{x.text}</p>)}
          </div>

          <div className="space-y-3"><h3 className="font-semibold">Quand</h3>
            <Segmented label="Quand" value={when} onChange={setWhen} options={[["plus_tard", "Choisir l'heure"], ["maintenant", "Maintenant"]]} />
            {when === "plus_tard" && <Field label="Date et heure" hint={best ? `Vos publications marchent mieux le ${best.day}, ${best.slot}.` : undefined}><Input type="datetime-local" min={local(new Date())} value={at} onChange={(e) => touch(setAt)(e.target.value)} /></Field>}
            {desk.nets.length === 1 && when === "plus_tard" && <p className="text-sm text-ink-muted">{auto ? "Elle partira toute seule à cette heure." : "Vous recevrez un rappel à cette heure, et vous partagerez depuis votre téléphone."}</p>}
          </div>
          {nets.includes("instagram") && <Switch checked={ai} onChange={touch(setAi)} label="Contenu créé avec l'IA" description={auto ? "Instagram l'indiquera sur la publication." : "À cocher aussi dans l'application au moment de partager."} />}
        </div>
      </Sheet>
      <ConfirmDialog safe open={ask} busy={busy === "go"} title={when === "maintenant" ? "Publier maintenant ?" : "Programmer cette publication ?"} confirmLabel={when === "maintenant" ? "Publier" : "Programmer"} onCancel={() => setAsk(false)} onConfirm={launch}>
        <div className="space-y-2 text-sm">
          <p className="font-medium text-ink">« {title(caption)} »</p>
          {when === "plus_tard" && at && <p className="flex items-center gap-2"><CalendarClock aria-hidden className="h-4 w-4 shrink-0" />{fmtDateTime(new Date(at).toISOString())}</p>}
          {self.length > 0 && <p><strong>Instagram</strong> : {when === "maintenant" ? "elle part tout de suite, visible par tous." : "elle partira toute seule, sans autre confirmation."}</p>}
          {hand.length > 0 && <p><strong>{hand.map((x) => CHANNELS[x]).join(" et ")}</strong> : {when === "maintenant" ? "vous la partagez juste après, depuis ce téléphone." : "vous recevrez un e-mail à l'heure dite pour la partager."}</p>}
        </div>
      </ConfirmDialog>
    </>
  );
}

// ------------------------------------------------------------------ partager à la main

const APPS: Record<Net, string> = { instagram: "https://www.instagram.com/", tiktok: "https://www.tiktok.com/upload" };

function ShareSheet({ p, onClose, reload }: { p: Publication; onClose: () => void; reload: () => Promise<void> }) {
  const desk = useDesk(), toast = useToast(), left = p.targets.filter((t) => t.status === "a_faire");
  const [files, setFiles] = useState<File[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [url, setUrl] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  // Les fichiers sont préparés d'avance : le menu de partage du téléphone doit s'ouvrir dès l'appui.
  useEffect(() => {
    let live = true;
    Promise.all(p.files.filter((f) => f.ready).map(async (f, i) => {
      const r = await fetch(f.url!);
      if (!r.ok) throw new Error("fichier");
      return new File([await r.blob()], `veanio-${i + 1}.${f.mime === "image/jpeg" ? "jpg" : f.mime === "video/quicktime" ? "mov" : "mp4"}`, { type: f.mime });
    })).then((l) => { if (live) setFiles(l); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id]);
  const copy = () => navigator.clipboard.writeText(p.caption).then(() => toast("Texte copié")).catch(() => toast("Copie impossible", "error"));
  const can = !!files && typeof navigator.canShare === "function" && navigator.canShare({ files });
  const send = async () => {
    copy();
    try { await navigator.share({ files: files! }); } catch (e) { if ((e as Error).name !== "AbortError") toast("Le partage ne s'est pas ouvert. Téléchargez le fichier.", "error"); }
  };
  const download = () => files?.forEach((f) => { const a = document.createElement("a"), u = URL.createObjectURL(f); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 30_000); });
  const done = async (t: Net) => {
    setBusy(t);
    try { await api(`${desk.base}/${p.id}/${t}/publie`, { method: "POST", body: { url: url[t] || null } }); toast("Publiée, bravo"); if (left.length === 1) onClose(); await reload(); } catch (e) { toast(errorMessage(e), "error"); }
    setBusy("");
  };
  return (
    <Sheet title={`Partager sur ${names(left)}`} subtitle={title(p.caption)} onClose={onClose}>
      <ol className="space-y-6">
        <li className="space-y-3"><h3 className="font-semibold">1. Envoyez le fichier</h3>
          {failed ? <Alert>Le fichier n&apos;a pas pu être préparé. Fermez, puis rouvrez cette page.</Alert> : <>
            {(can || !files) && <Button size="lg" className="w-full" disabled={!files} icon={<Share2 className="h-5 w-5" />} onClick={send}>{files ? "Partager" : "Préparation du fichier"}</Button>}
            <div className="grid grid-cols-2 gap-2"><Button variant="secondary" disabled={!files} icon={<Download className="h-4 w-4" />} onClick={download}>Télécharger</Button><Button variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={copy}>Copier le texte</Button></div>
            <p className="text-sm text-ink-muted">{can ? `Le menu de votre téléphone s'ouvre : choisissez ${names(left)}. Le texte est copié en même temps.` : files ? "Téléchargez le fichier, copiez le texte, puis ouvrez l'application." : "Quelques secondes."}</p></>}
          {!can && files && <div className="flex flex-wrap gap-2">{left.map((t) => <ButtonLink key={t.network} size="sm" variant="secondary" href={APPS[t.network]} target="_blank" rel="noreferrer">Ouvrir {CHANNELS[t.network]}<ExternalLink aria-hidden className="h-3.5 w-3.5" /></ButtonLink>)}</div>}
        </li>
        <li className="space-y-3"><h3 className="font-semibold">2. Collez le texte</h3><p className="max-h-44 overflow-y-auto whitespace-pre-line rounded-control bg-sunken px-3 py-2 text-sm">{p.caption}</p>{p.ai_label && <p className="text-sm text-ink-muted">Pensez à activer la mention « créé avec l&apos;IA » dans les réglages de la publication.</p>}</li>
        <li className="space-y-4"><h3 className="font-semibold">3. Dites-nous quand c&apos;est en ligne</h3>
          {left.map((t) => <div key={t.network} className="space-y-2"><Field label={`Lien ${CHANNELS[t.network]}`} optional><Input type="url" inputMode="url" maxLength={500} placeholder="https://" value={url[t.network] ?? ""} onChange={(e) => setUrl({ ...url, [t.network]: e.target.value })} /></Field>
            <Button variant="secondary" className="w-full" loading={busy === t.network} icon={<Check className="h-4 w-4" />} onClick={() => done(t.network)}>C&apos;est en ligne sur {CHANNELS[t.network]}</Button></div>)}</li>
      </ol>
    </Sheet>
  );
}
