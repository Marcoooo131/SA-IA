"use client";
// Veanio Connect : ce qui est relié, ce qui peut l'être, et ce qui manque. L'état de chaque fiche vient du serveur.
import { ChevronDown, Copy, Download, Laptop, Plug, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ago } from "@/components/shell/ActivityList";
import { Alert, Badge, Button, Card, ConfirmDialog, Field, IconButton, Input, Select, Skeleton, Toggle, cx, useToast, type BadgeTone } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { announce, useVeanio } from "@/lib/veanio";

type Item = { key: string; group: string; name: string; version: string; what: string; state: "connecte" | "a_connecter" | "attente"; detail: string; href: string | null; auth: string; actions: string[]; events: string[]; sees: string; limits: string };
type Hook = { id: string; name: string; host: string; used: number; last_at: string | null; last_ok: boolean | null; last_note: string | null };
type Computer = { id: string; label: string; system: string; folders: string[]; models: string[]; online: boolean; last_seen_at: string | null };
type Data = { ready: boolean; connectors: Item[]; missing: { name: string; need: string }[]; hooks: Hook[]; computers: Computer[]; can_set: boolean };
type Model = { key: string; name: string; provider: string; place: string; strong: boolean; usd_in: number | null; usd_out: number | null; context: number | null; ms: number | null; allowed: boolean; state: "pret" | "panne"; note: string };
type Brain = { models: Model[]; mode: string; modes: { key: string; label: string }[]; providers: string[]; can_set: boolean; used: number; limit: number; spent_usd: number | null; budget_usd: number | null; last: { model: string; route: string; took_ms: number; cost_usd: number | null; created_at: string }[] };
const STATE: Record<Item["state"], [string, BadgeTone]> = { connecte: ["Relié", "good"], a_connecter: ["À relier", "neutral"], attente: ["Pas encore ouvert", "warning"] };
const usd = (n: number) => `${n.toLocaleString("fr-FR", { maximumFractionDigits: n < 0.1 ? 4 : 2 })} $`;

export function Connect() {
  const toast = useToast(), [d, setD] = useState<Data | null>(null), [error, setError] = useState("");
  const load = useCallback(() => api<Data>("/connect").then((x) => { setD(x); setError(""); }).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);
  useVeanio(load);
  const ready = !!d;
  useEffect(() => { if (ready && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: "start" }); }, [ready]);
  if (error) return <Alert>{error}</Alert>;
  if (!d) return <Skeleton className="h-96" />;
  const groups = [...new Set(d.connectors.map((c) => c.group))], act = async (f: () => Promise<unknown>, said?: string) => { try { await f(); await load(); announce(); if (said) toast(said); return true; } catch (e) { toast(errorMessage(e), "error"); return false; } };
  return (
    <div className="space-y-9">
      <p className="text-ink-muted">Ce que Veanio peut utiliser, et ce qu&apos;il en voit. L&apos;état affiché est celui de maintenant.</p>
      {groups.map((g) => <section key={g} aria-label={g}><h2 className="mb-3 text-lg font-semibold">{g}</h2><Card className="!p-0"><ul className="divide-y divide-line">{d.connectors.filter((c) => c.group === g).map((c) => <li key={c.key}><One c={c} /></li>)}</ul></Card></section>)}
      {d.ready && <Computers list={d.computers} act={act} reload={load} />}
      <Models ready={d.ready} />
      {d.ready && <Hooks d={d} act={act} reload={load} />}
      <section aria-labelledby="manque"><h2 id="manque" className="text-lg font-semibold">Pas encore reliés</h2><p className="mb-3 text-sm text-ink-muted">Souvent demandés. Voici ce qui manque pour chacun.</p>
        <Card className="!p-0"><dl className="divide-y divide-line">{d.missing.map((m) => <div key={m.name} className="px-4 py-3.5"><dt className="font-medium">{m.name}</dt><dd className="mt-0.5 text-sm text-ink-muted">{m.need}</dd></div>)}</dl></Card></section>
    </div>
  );
}

function One({ c }: { c: Item }) {
  const [open, setOpen] = useState(false), line = "grid gap-0.5 sm:grid-cols-[8rem_1fr] sm:gap-3";
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="press-soft flex w-full items-center gap-3 px-4 py-3.5 text-left">
        <span className="min-w-0 flex-1"><span className="block font-medium">{c.name}</span><span className="block text-sm text-ink-muted">{c.detail}</span></span><Badge tone={STATE[c.state][1]} dot={c.state === "connecte"}>{STATE[c.state][0]}</Badge><ChevronDown aria-hidden className={cx("h-4 w-4 shrink-0 text-ink-muted transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="fade-in space-y-3 border-t border-line bg-sunken/60 px-4 py-4 text-sm"><p>{c.what}</p>
        <dl className="space-y-2"><div className={line}><dt className="text-ink-muted">Veanio peut</dt><dd>{c.actions.join(", ")}</dd></div>{c.events.length > 0 && <div className={line}><dt className="text-ink-muted">Il est prévenu</dt><dd>{c.events.join(", ")}</dd></div>}<div className={line}><dt className="text-ink-muted">Il voit</dt><dd>{c.sees}</dd></div><div className={line}><dt className="text-ink-muted">Connexion</dt><dd>{c.auth}</dd></div>{c.limits && <div className={line}><dt className="text-ink-muted">Limites</dt><dd>{c.limits}</dd></div>}</dl>
        {c.href && c.state !== "attente" && <Link href={c.href} className="press inline-flex min-h-11 items-center rounded-control border border-line-strong bg-surface px-4 font-medium">{c.state === "connecte" ? "Régler" : "Relier"}</Link>}</div>}
    </>
  );
}

type Act = (f: () => Promise<unknown>, said?: string) => Promise<boolean>;

function Computers({ list, act, reload }: { list: Computer[]; act: Act; reload: () => void }) {
  const toast = useToast(), [code, setCode] = useState<{ code: string; minutes: number } | null>(null), [drop, setDrop] = useState<Computer | null>(null), n = list.length;
  useEffect(() => { if (!code) return; const t = setInterval(reload, 4000); return () => clearInterval(t); }, [code, reload]);   // la page voit l'ordinateur arriver toute seule
  useEffect(() => { setCode(null); }, [n]);
  const start = async () => { try { setCode(await api("/connect/computers", { method: "POST" })); } catch (e) { toast(errorMessage(e), "error"); } };
  return (
    <section id="ordinateur" aria-labelledby="t-ordinateur" className="scroll-mt-24"><h2 id="t-ordinateur" className="text-lg font-semibold">Votre ordinateur</h2>
      <p className="mb-3 text-sm text-ink-muted">Veanio Local cherche un document dans les dossiers que vous choisissez, l&apos;ouvre à l&apos;écran, ou y dépose une liste. Il ne peut ni supprimer, ni remplacer, ni lancer un programme.</p>
      <div className="space-y-3">
        {list.map((c) => <Card key={c.id} className="flex items-start gap-3"><Laptop aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-ink-muted" /><div className="min-w-0 flex-1"><p className="flex flex-wrap items-center gap-2 font-medium">{c.label}<Badge tone={c.online ? "good" : "neutral"} dot={c.online}>{c.online ? "Allumé" : "Éteint"}</Badge></p>
          <p className="mt-1 break-words text-sm text-ink-muted">{c.folders.length ? `Dossiers ouverts : ${c.folders.join(", ")}.` : "Aucun dossier ouvert."} {c.models.length ? `Modèles d'IA : ${c.models.join(", ")}.` : "Aucun modèle d'IA installé."}{!c.online && c.last_seen_at ? ` Vu ${ago(c.last_seen_at)}.` : ""}</p></div>
          <IconButton label={`Retirer ${c.label}`} onClick={() => setDrop(c)}><Trash2 aria-hidden className="h-4 w-4" /></IconButton></Card>)}
        {code ? (
          <Card className="space-y-4 border border-signal/50"><p className="font-semibold">Sur l&apos;ordinateur à relier</p>
            <ol className="list-decimal space-y-2 pl-5 text-sm"><li>Téléchargez <a href="/veanio-local/veanio_local.py" download className="font-medium underline underline-offset-2">Veanio Local</a>. Il lui faut Python 3.10 ou plus récent, gratuit sur python.org.</li><li>Ouvrez-le, puis ajoutez les dossiers que Veanio peut regarder.</li><li>Entrez ce code, valable {code.minutes} minutes :</li></ol>
            <p className="select-all rounded-control bg-sunken py-4 text-center font-mono text-3xl font-semibold tracking-[0.12em]">{code.code}</p><p role="status" className="text-sm text-ink-muted">J&apos;attends l&apos;ordinateur. Cette page se mettra à jour toute seule.</p></Card>
        ) : n < 3 && <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={start}>{n ? "Relier un autre ordinateur" : "Relier un ordinateur"}</Button>}
      </div>
      <ConfirmDialog open={!!drop} safe title="Retirer cet ordinateur ?" confirmLabel="Retirer" onCancel={() => setDrop(null)} onConfirm={() => { const c = drop!; setDrop(null); act(() => api(`/connect/computers/${c.id}`, { method: "DELETE" }), "Ordinateur retiré"); }}>Veanio Local ne pourra plus rien faire sur « {drop?.label} ». Vos fichiers ne sont pas touchés.</ConfirmDialog>
    </section>
  );
}

const WHO: Record<string, { key: string; who: string }> = { Claude: { key: "claude", who: "Anthropic, une société américaine" }, OpenAI: { key: "openai", who: "OpenAI, une société américaine" }, "Autre fournisseur": { key: "autre", who: "ce fournisseur" } };

function Models({ ready }: { ready: boolean }) {
  const toast = useToast(), [b, setB] = useState<Brain | null>(null), [ask, setAsk] = useState<{ key: string; name: string; who: string } | null>(null);
  const load = useCallback(() => api<Brain>("/assistant/brain").then(setB).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  const save = async (providers: string[], mode: string) => { try { await api("/assistant/brain", { method: "PUT", body: { providers, mode } }); await load(); announce(); toast("Réglage enregistré"); } catch (e) { toast(errorMessage(e), "error"); } };
  if (!b) return null;
  const makers = [...new Set(b.models.filter((m) => WHO[m.provider]).map((m) => m.provider))], local = b.models.filter((m) => !WHO[m.provider]);
  return (
    <section id="ia" aria-labelledby="t-ia" className="scroll-mt-24"><h2 id="t-ia" className="text-lg font-semibold">Modèles d&apos;IA</h2>
      <p className="mb-3 text-sm text-ink-muted">Rendez-vous, prix, stock, automatisations : Veanio les comprend sans IA et sans rien envoyer. Un modèle ne sert qu&apos;aux questions libres, avec l&apos;accord du propriétaire.</p>
      <Card className="space-y-5">
        {b.models.length === 0 && <p className="text-sm">Aucun modèle n&apos;est branché sur ce serveur. Veanio répond avec ses règles, sans IA.</p>}
        {makers.map((name) => { const list = b.models.filter((m) => m.provider === name), w = WHO[name], on = list[0].allowed; return (
          <div key={name}><div className="flex items-start gap-3"><p className="min-w-0 flex-1"><span className="block font-medium">{name}</span><span className="block text-sm text-ink-muted">{list[0].place || "Fournisseur choisi par Veanio"}</span></p><Toggle checked={on} disabled={!b.can_set || !ready} label={`Autoriser ${name}`} onChange={(v) => (v ? setAsk({ key: w.key, name, who: w.who }) : save(b.providers.filter((x) => x !== w.key), b.mode))} /></div>
            <ul className="mt-2 space-y-1.5">{list.map((m) => <Line key={m.key} m={m} />)}</ul></div>); })}
        {local.length > 0 && <div><p className="font-medium">Sur votre ordinateur</p><p className="text-sm text-ink-muted">La question ne sort pas de chez vous. Gratuit, souvent plus lent.</p><ul className="mt-2 space-y-1.5">{local.map((m) => <Line key={m.key} m={m} />)}</ul></div>}
        {(local.length > 0 || b.mode !== "auto") && <Field label="Dans quel ordre"><Select value={b.mode} disabled={!b.can_set} onChange={(e) => save(b.providers, e.target.value)}>{b.modes.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</Select></Field>}
        {b.models.length > 0 && <p className="border-t border-line pt-4 text-sm text-ink-muted">Ce mois-ci : {b.used} question{b.used > 1 && "s"} sur {b.limit}{b.spent_usd != null && b.budget_usd != null && <>, {usd(b.spent_usd)} sur {usd(b.budget_usd)} de budget, pris en charge par Veanio</>}. Les réponses peuvent contenir des erreurs.</p>}
        {b.last.length > 0 && <details className="text-sm"><summary className="min-h-9 cursor-pointer font-medium">Mes dernières questions libres</summary><ul className="mt-2 space-y-2 text-ink-muted">{b.last.map((x, i) => <li key={i}>{x.model.split(":").slice(1).join(":")}, {(x.took_ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s{x.cost_usd != null && `, ${usd(x.cost_usd)}`}. Choisi pour : {x.route}.</li>)}</ul></details>}
      </Card>
      <ConfirmDialog open={!!ask} safe title={`Autoriser ${ask?.name} ?`} confirmLabel="Autoriser" onCancel={() => setAsk(null)} onConfirm={() => { const a = ask!; setAsk(null); save([...(b.providers.filter((x) => x !== a.key)), a.key], b.mode); }}>
        Vos questions libres, les prénoms de vos clients avec l&apos;initiale du nom, et vos horaires sont traités par {ask?.who}. Les numéros de téléphone, les adresses e-mail et vos notes privées ne lui sont pas transmis, sauf si vous les écrivez vous-même dans une question. Vous pouvez revenir en arrière à tout moment.
      </ConfirmDialog>
    </section>
  );
}

const Line = ({ m }: { m: Model }) => (
  <li className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 rounded-control bg-sunken px-3 py-2 text-sm"><span className="break-all font-medium">{m.name}</span><span className="text-ink-muted">{m.strong ? "Demandes complexes" : m.usd_in === 0 ? "Gratuit" : "Demandes simples"}{m.usd_in ? `, ${usd(m.usd_in)} et ${usd(m.usd_out!)} par million de jetons` : m.usd_in == null ? ", tarif inconnu" : ""}{m.ms ? `, ${(m.ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s en moyenne` : ""}</span>{m.state === "panne" && <Badge tone="bad">En panne, écarté quelques minutes</Badge>}</li>
);

function Hooks({ d, act, reload }: { d: Data; act: Act; reload: () => void }) {
  const toast = useToast(), [open, setOpen] = useState(false), [name, setName] = useState(""), [url, setUrl] = useState(""), [busy, setBusy] = useState(false), [fresh, setFresh] = useState<{ name: string; secret: string } | null>(null), [drop, setDrop] = useState<Hook | null>(null);
  const add = async (e: FormEvent) => { e.preventDefault(); setBusy(true); try { const h = await api<Hook & { secret: string }>("/connect/hooks", { method: "POST", body: { name, url } }); setFresh({ name: h.name, secret: h.secret }); setOpen(false); setName(""); setUrl(""); reload(); } catch (x) { toast(errorMessage(x), "error"); } setBusy(false); };
  const test = async (h: Hook) => { try { const r = await api<{ ok: boolean; note: string }>(`/connect/hooks/${h.id}/test`, { method: "POST" }); toast(r.note, r.ok ? undefined : "error"); reload(); } catch (e) { toast(errorMessage(e), "error"); } };
  return (
    <section id="personnalise" aria-labelledby="t-hook" className="scroll-mt-24"><h2 id="t-hook" className="text-lg font-semibold">Connecteur personnalisé</h2>
      <p className="mb-3 text-sm text-ink-muted">L&apos;adresse d&apos;un autre service (Make, Zapier, n8n ou le vôtre). Ensuite, dites par exemple : «&nbsp;Quand un nouveau client arrive, envoie-le à Make&nbsp;». Il reçoit le nom du client, la prestation et la date, jamais le téléphone ni l&apos;e-mail.</p>
      <div className="space-y-3">
        {d.hooks.map((h) => <Card key={h.id} className="flex flex-wrap items-center gap-3"><Plug aria-hidden className="h-5 w-5 shrink-0 text-ink-muted" /><p className="min-w-0 flex-1 basis-40"><span className="block font-medium">{h.name}</span><span className="block break-all text-sm text-ink-muted">{h.host}, {h.used} automatisation{h.used > 1 && "s"}{h.last_at && `. ${h.last_note} (${ago(h.last_at)})`}</span></p>
          {d.can_set && <><Button size="sm" variant="secondary" onClick={() => test(h)}>Envoyer un essai</Button><IconButton label={`Supprimer ${h.name}`} onClick={() => setDrop(h)}><Trash2 aria-hidden className="h-4 w-4" /></IconButton></>}</Card>)}
        {fresh && <Card className="space-y-3 border border-signal/50"><p className="font-semibold">Clé de « {fresh.name} », montrée une seule fois</p><p className="text-sm text-ink-muted">Elle permet à l&apos;autre service de vérifier que le message vient bien de Veanio (en-tête X-Veanio-Signature). Facultatif pour Make et Zapier.</p><p className="select-all break-all rounded-control bg-sunken px-4 py-3 font-mono text-sm">{fresh.secret}</p>
          <div className="flex gap-2"><Button size="sm" variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={async () => { try { await navigator.clipboard.writeText(fresh.secret); toast("Clé copiée"); } catch { toast("Copie impossible", "error"); } }}>Copier</Button><Button size="sm" variant="ghost" onClick={() => setFresh(null)}>C&apos;est noté</Button></div></Card>}
        {!d.can_set ? <p className="text-sm text-ink-muted">Seul un responsable peut ajouter un connecteur.</p> : open ? (
          <Card><form onSubmit={add} className="space-y-4"><Field label="Nom, tel que vous le direz"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required placeholder="Make" /></Field><Field label="Adresse du webhook"><Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={1000} required placeholder="https://hook.eu2.make.com/…" /></Field>
            <div className="flex gap-2"><Button type="submit" loading={busy}>Ajouter</Button><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button></div></form></Card>
        ) : d.hooks.length < 5 && <Button variant="secondary" icon={<Plug className="h-4 w-4" />} onClick={() => setOpen(true)}>Ajouter un connecteur</Button>}
      </div>
      <ConfirmDialog open={!!drop} safe title="Supprimer ce connecteur ?" confirmLabel="Supprimer" onCancel={() => setDrop(null)} onConfirm={() => { const h = drop!; setDrop(null); act(() => api(`/connect/hooks/${h.id}`, { method: "DELETE" }), "Connecteur supprimé"); }}>{drop?.used ? `Les ${drop.used} automatisations qui l'utilisent seront supprimées aussi.` : "Il ne recevra plus rien."}</ConfirmDialog>
    </section>
  );
}
