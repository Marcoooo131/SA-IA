"use client";
// Prospection LinkedIn : Veanio dit qui contacter et prépare le texte, la personne de l'équipe l'envoie depuis son compte et note l'étape.
import { Check, ChevronDown, Copy, ExternalLink, MapPin, MessageSquareText, UserPlus, UserSearch } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { PageTitle, useStaff } from "@/components/crm/CrmShell";
import { PageSkeleton } from "@/components/motion";
import { Alert, Badge, Button, Card, CardHeader, Checkbox, ConfirmDialog, EmptyState, Field, Input, Select, Tabs, Textarea, buttonClass, cx, useToast } from "@/components/ui";
import type { BadgeTone } from "@/components/ui/feedback";
import { api, errorMessage } from "@/lib/api";
import { sinceLabel } from "@/lib/crm";

type View = "a_inviter" | "invites" | "a_ecrire" | "suivi";
type Template = "decouverte" | "avis";
type Outcome = "interesse" | "plus_tard" | "non";
type Contact = { id: string; full_name: string; company: string | null; trade_label: string; city: string | null; url: string | null; search_url: string; step: string; outcome: Outcome | null; message: string | null;
  memo: string | null; owner_name: string | null; mine: boolean; invited_at: string | null; written_at: string | null; followed_up_at: string | null; replied_at: string | null; emailed_at: string | null; due: boolean;
  note: string; texts: Record<Template | "relance", string> };
type Data = { counts: Record<View | "relances", number>; today: number; daily: number; note_max: number; contacts: Contact[]; templates: { key: Template; label: string }[]; trades: { key: string; label: string }[] };
type Step = { to: "invite" | "a_ecrire" | "ecrit" | "relance" | "repondu" | "ecarte" | "a_inviter"; message?: string; outcome?: Outcome };

const PATH = "/crm/linkedin";
const TEMPLATE_KEY = "veanio.linkedin.modele", OPENED_KEY = "veanio.linkedin.ouvert", DRAFT_KEY = "veanio.linkedin.brouillon";
const OUTCOME: Record<Outcome, [string, BadgeTone]> = { interesse: ["Intéressé", "good"], plus_tard: ["Plus tard", "warning"], non: ["Pas intéressé", "neutral"] };
const quiet = "inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-signal-strong underline underline-offset-2";
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

export default function LinkedinPage() {
  const me = useStaff(), toast = useToast();
  const [view, setView] = useState<View>("a_inviter");
  const [d, setD] = useState<Data | null>(null);
  const [shown, setShown] = useState<View | null>(null);   // l'onglet dont la liste est affichée
  const [error, setError] = useState("");
  const [last, setLast] = useState<{ id: string; text: string } | null>(null);   // dernier geste, qu'on peut annuler
  const load = useCallback((v: View) => api<Data>(`${PATH}?vue=${v}`).then((r) => { setD(r); setShown(v); setError(""); }).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(view); }, [load, view]);
  const move = async (c: Contact, step: Step, undo?: string) => {
    try { await api(`${PATH}/${c.id}/step`, { method: "POST", body: step }); setLast(undo ? { id: c.id, text: undo } : null); await load(view); return true; } catch (e) { toast(errorMessage(e), "error"); await load(view); return false; }
  };
  const undo = async () => { try { await api(`${PATH}/${last!.id}/step`, { method: "POST", body: { to: "a_inviter" } }); setLast(null); await load(view); } catch (e) { toast(errorMessage(e), "error"); } };
  const go = (v: View) => { setLast(null); setView(v); };
  if (error && !d) return <><PageTitle title="LinkedIn" /><Alert>{error}</Alert></>;
  if (!d) return <PageSkeleton rows={4} />;
  const p = { d, canEdit: me.can.edit, move, reload: () => load(view) }, n = d.counts;
  return (
    <div className="space-y-6">
      <PageTitle title="LinkedIn" sub="Veanio trouve les dirigeants et écrit le message. Vous l'envoyez depuis votre compte LinkedIn, et vous suivez les réponses ici." />
      {me.can.edit && <AddPeople trades={d.trades} empty={!n.a_inviter && !n.invites && !n.a_ecrire && !n.suivi} added={(v) => { if (v === view) load(v); else go(v); }} />}
      <Tabs label="Étapes" value={view} onChange={go} items={[{ value: "a_inviter", label: "À inviter", count: n.a_inviter }, { value: "invites", label: "Invités", count: n.invites }, { value: "a_ecrire", label: "À écrire", count: n.a_ecrire },
        { value: "suivi", label: "Suivi", count: n.suivi }]} />
      {last && <p className="flex flex-wrap items-center gap-x-3 text-sm text-ink-muted" role="status">{last.text}<button type="button" className={quiet} onClick={undo}>Annuler</button></p>}
      {shown !== view ? <PageSkeleton rows={2} /> : view === "a_inviter" ? <ToInvite {...p} /> : view === "invites" ? <Invited {...p} /> : view === "a_ecrire" ? <ToWrite {...p} /> : <Followed {...p} />}
      <p className="text-xs text-ink-muted">Veanio ne se connecte pas à LinkedIn : le site interdit les robots et peut bloquer les comptes qui en utilisent. Dirigeants issus de la base publique SIRENE. « Ne plus contacter » efface la personne ici et dans les mails.</p>
    </div>
  );
}

type Props = { d: Data; canEdit: boolean; move: (c: Contact, step: Step, undo?: string) => Promise<boolean>; reload: () => Promise<void> };

// ------------------------------------------------------------------ trouver des personnes

function AddPeople({ trades, empty, added }: { trades: Data["trades"]; empty: boolean; added: (v: View) => void }) {
  const [how, setHow] = useState<"" | "secteur" | "profil">(empty ? "secteur" : "");
  return (
    <Card>
      <CardHeader title="Ajouter des personnes" />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={how === "secteur" ? "primary" : "secondary"} aria-expanded={how === "secteur"} icon={<MapPin className="h-4 w-4" />} onClick={() => setHow(how === "secteur" ? "" : "secteur")}>Par code postal</Button>
        <Button size="sm" variant={how === "profil" ? "primary" : "secondary"} aria-expanded={how === "profil"} icon={<UserPlus className="h-4 w-4" />} onClick={() => setHow(how === "profil" ? "" : "profil")}>Coller un profil</Button>
      </div>
      {how === "secteur" && <Area trades={trades} added={added} />}
      {how === "profil" && <Profile trades={trades} added={(v) => { setHow(""); added(v); }} />}
    </Card>
  );
}

function Area({ trades, added }: { trades: Data["trades"]; added: (v: View) => void }) {
  const toast = useToast();
  const [cp, setCp] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const run = async () => {
    setBusy(true); setResult("");
    try {
      const r = await api<{ added: number; companies: number; more: boolean }>(`${PATH}/search`, { method: "POST", body: { postal_code: cp, trades: picked } });
      setResult(r.added ? `${plural(r.added, "personne ajoutée", "personnes ajoutées")}.${r.more ? " Il en reste : relancez la recherche quand vous aurez fini celles-ci." : ""}`
        : r.companies ? "Personne de nouveau ici. Essayez un autre métier ou un autre code postal." : "Aucune entreprise trouvée pour ce métier dans ce code postal.");
      if (r.added) added("a_inviter");
    } catch (e) { toast(errorMessage(e), "error"); }
    setBusy(false);
  };
  return (
    <div className="mt-5 grid gap-4">
      <Field label="Code postal"><Input inputMode="numeric" maxLength={5} value={cp} onChange={(e) => setCp(e.target.value.replace(/\D/g, ""))} placeholder="35310" /></Field>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">Métiers</legend>
        <div className="flex flex-wrap gap-2">{trades.filter((t) => t.key !== "autre").map((t) => {
          const on = picked.includes(t.key);
          return <button key={t.key} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((k) => k !== t.key) : [...picked, t.key])}
            className={cx("rounded-full border px-3 py-1.5 text-sm", on ? "border-ink bg-ink text-white" : "border-line-strong bg-surface text-ink hover:bg-sunken")}>{t.label}</button>;
        })}</div>
        <p className="mt-2 text-sm text-ink-muted">Tout le monde n&apos;est pas sur LinkedIn. Commencez par les agences immobilières, les garages et les crèches : un artisan seul y est plus rarement.</p>
      </fieldset>
      <div><Button loading={busy} icon={<UserSearch className="h-4 w-4" />} disabled={cp.length !== 5 || !picked.length} onClick={run}>Trouver les dirigeants</Button></div>
      {result && <p role="status" className="text-sm font-medium">{result}</p>}
    </div>
  );
}

function Profile({ trades, added }: { trades: Data["trades"]; added: (v: View) => void }) {
  const toast = useToast();
  const [f, setF] = useState({ url: "", full_name: "", company: "", city: "", trade: "", connected: false });
  const [busy, setBusy] = useState(false);
  const set = (v: Partial<typeof f>) => setF({ ...f, ...v });
  const save = async () => {
    setBusy(true);
    try { await api(PATH, { method: "POST", body: f }); toast(`${f.full_name.trim()} ajouté à la liste`); added(f.connected ? "a_ecrire" : "a_inviter"); } catch (e) { toast(errorMessage(e), "error"); setBusy(false); }
  };
  return (
    <form className="mt-5 grid gap-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <Field label="Lien du profil" hint="Dans LinkedIn, ouvrez le profil, touchez les trois points, puis « Partager » et « Copier le lien »." className="md:col-span-2"><Input required value={f.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://www.linkedin.com/in/…" /></Field>
      <Field label="Prénom et nom"><Input required minLength={2} value={f.full_name} onChange={(e) => set({ full_name: e.target.value })} /></Field>
      <Field label="Métier"><Select required value={f.trade} onChange={(e) => set({ trade: e.target.value })}><option value="" disabled>Choisir</option>{trades.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</Select></Field>
      <Field label="Entreprise" optional><Input value={f.company} onChange={(e) => set({ company: e.target.value })} /></Field>
      <Field label="Ville" optional><Input value={f.city} onChange={(e) => set({ city: e.target.value })} /></Field>
      <div className="md:col-span-2"><Checkbox label="Nous sommes déjà en relation" description="Le message est prêt tout de suite, sans invitation." checked={f.connected} onChange={(e) => set({ connected: e.target.checked })} /></div>
      <div className="md:col-span-2"><Button type="submit" loading={busy}>Ajouter</Button></div>
    </form>
  );
}

// ------------------------------------------------------------------ pièces communes

function Who({ c, large }: { c: Contact; large?: boolean }) {
  return <>
    <p className={cx("flex flex-wrap items-center gap-2 font-semibold", large && "text-lg")}>{c.full_name}{!c.mine && <Badge>Suivi par {c.owner_name ?? "un collègue"}</Badge>}</p>
    <p className="text-sm text-ink-muted">{[c.company, c.trade_label, c.city].filter(Boolean).join(", ")}</p>
    {c.emailed_at && <p className="text-sm text-ink-muted">Déjà contacté par mail {sinceLabel(c.emailed_at)}</p>}
  </>;
}

/** Copie le texte et ouvre LinkedIn dans le même geste : un vrai lien, pour que l'application s'ouvre sur téléphone. */
function CopyAndOpen({ c, text, label, variant = "primary", onOpen }: { c: Contact; text?: string; label: string; variant?: "primary" | "secondary"; onOpen?: () => void }) {
  const toast = useToast();
  const click = () => { if (text !== undefined) navigator.clipboard.writeText(text).then(() => toast("Message copié, il ne reste qu'à le coller")).catch(() => toast("Copie impossible : sélectionnez le texte et copiez-le", "error")); onOpen?.(); };
  return <a className={buttonClass(variant, "md", "w-full")} href={c.url ?? c.search_url} target="_blank" rel="noreferrer" onClick={click}>{text === undefined ? <ExternalLink aria-hidden className="h-4 w-4" /> : <Copy aria-hidden className="h-4 w-4" />}{label}</a>;
}

function Stop({ c, done }: { c: Contact; done: () => Promise<void> }) {
  const toast = useToast();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async () => { setBusy(true); try { await api(`${PATH}/${c.id}/stop`, { method: "POST" }); setAsk(false); toast("Effacé, cette personne ne sera plus proposée"); await done(); } catch (e) { toast(errorMessage(e), "error"); } setBusy(false); };
  return <><button type="button" className="min-h-11 text-sm text-ink-muted underline underline-offset-2" onClick={() => setAsk(true)}>Ne plus contacter</button>
    <ConfirmDialog open={ask} busy={busy} title={`Ne plus contacter ${c.full_name} ?`} confirmLabel="Effacer" onCancel={() => setAsk(false)} onConfirm={run}>Sa fiche et vos messages sont effacés, et son entreprise ne recevra plus de mail de prospection. Ce choix est définitif.</ConfirmDialog></>;
}

/** Le lien du profil trouvé : gardé une fois, il évite de chercher la personne à nouveau. */
function ProfileLink({ c, saved }: { c: Contact; saved: () => Promise<void> }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  if (c.url) return null;
  if (!open) return <button type="button" className={quiet} onClick={() => setOpen(true)}>Garder le lien de son profil</button>;
  const save = async () => { setBusy(true); try { await api(`${PATH}/${c.id}`, { method: "PATCH", body: { url } }); toast("Lien gardé"); await saved(); } catch (e) { toast(errorMessage(e), "error"); } setBusy(false); };
  return <div className="flex items-end gap-2"><Field label="Lien de son profil" className="min-w-0 flex-1"><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.linkedin.com/in/…" /></Field><Button variant="secondary" loading={busy} disabled={!url.trim()} onClick={save}>Garder</Button></div>;
}

const footerClass = "sticky bottom-0 grid gap-3 rounded-b-card border-t border-line bg-surface px-5 py-3";

/** LinkedIn a-t-il été ouvert pour cette personne ? Retenu dans l'onglet : le téléphone recharge souvent la page au retour. */
function useOpened(id: string): [boolean, () => void] {
  const [opened, setOpened] = useState(false);
  useEffect(() => { try { if (sessionStorage.getItem(OPENED_KEY) === id) setOpened(true); } catch { /* stockage refusé */ } }, [id]);
  return [opened, () => { setOpened(true); try { sessionStorage.setItem(OPENED_KEY, id); } catch { /* idem */ } }];
}

// ------------------------------------------------------------------ 1. inviter

function ToInvite({ d, canEdit, move, reload }: Props) {
  const [more, setMore] = useState(false);   // continuer au-delà des invitations du jour
  const c = d.contacts[0];
  if (!c) return <EmptyState title="Personne à inviter" icon={<UserSearch className="h-6 w-6" />}>{canEdit ? "Donnez un code postal et un métier ci-dessus, ou collez le lien d'un profil." : "L'équipe n'a pas encore ajouté de personnes."}</EmptyState>;
  if (!canEdit) return <ul className="space-y-3">{d.contacts.map((x) => <li key={x.id}><Card><Who c={x} /></Card></li>)}</ul>;
  if (d.today >= d.daily && !more) return <EmptyState title="C'est bon pour aujourd'hui" icon={<Check className="h-6 w-6" />} action={<Button variant="secondary" onClick={() => setMore(true)}>Continuer quand même</Button>}>
    {plural(d.today, "invitation envoyée", "invitations envoyées")}. LinkedIn surveille les comptes qui en envoient beaucoup d&apos;un coup : reprenez demain.</EmptyState>;
  return <div className="space-y-3"><p className="text-sm text-ink-muted"><strong className="tabular text-ink">{d.today}</strong> invitation{d.today > 1 && "s"} aujourd&apos;hui, {d.daily} au plus conseillées</p><InviteCard key={c.id} c={c} max={d.note_max} move={move} reload={reload} /></div>;
}

function InviteCard({ c, max, move, reload }: { c: Contact; max: number; move: Props["move"]; reload: Props["reload"] }) {
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [opened, open] = useOpened(c.id);
  const link = <CopyAndOpen c={c} text={note ?? undefined} label={note !== null ? "Copier la note et ouvrir LinkedIn" : c.url ? "Ouvrir son profil" : "Chercher sur LinkedIn"} variant={opened ? "secondary" : "primary"} onOpen={open} />;
  const act = async (to: "invite" | "ecarte") => { setBusy(to); if (!await move(c, { to }, to === "invite" ? `${c.full_name} : invitation notée.` : `${c.full_name} : mis de côté.`)) setBusy(""); };
  return (
    <Card padded={false}>
      <div className="grid gap-4 px-5 py-4">
        <div><Who c={c} large /></div>
        <p className="text-sm text-ink-muted">{c.url ? "" : "Vérifiez que c'est la bonne personne avec son entreprise et sa ville. "}Touchez « Se connecter » sur LinkedIn, puis revenez ici.</p>
        {note === null ? <div className="flex flex-wrap gap-x-5"><button type="button" className={quiet} onClick={() => setNote(c.note)}>Joindre une note</button><ProfileLink c={c} saved={reload} /></div> : <Field label="Note d'invitation" hint={`${note.length} caractères sur ${max}. Un compte LinkedIn gratuit n'a droit qu'à quelques notes par mois : gardez-les pour les meilleurs contacts.`}><Textarea rows={4} maxLength={max} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
        {opened && link}
      </div>
      {opened ? <div className={cx(footerClass, "grid-cols-2")}>
        <Button variant="secondary" loading={busy === "ecarte"} disabled={!!busy} onClick={() => act("ecarte")}>Introuvable</Button>
        <Button loading={busy === "invite"} disabled={!!busy} icon={<Check className="h-4 w-4" />} onClick={() => act("invite")}>C&apos;est invité</Button></div>
        : <div className={footerClass}>{link}</div>}
    </Card>
  );
}

// ------------------------------------------------------------------ 2. attendre

function Invited({ d, canEdit, move }: Props) {
  if (!d.contacts.length) return <EmptyState title="Aucune invitation en attente" icon={<UserPlus className="h-6 w-6" />}>Les personnes invitées arrivent ici, jusqu&apos;à ce qu&apos;elles acceptent.</EmptyState>;
  return <div className="space-y-3">
    <p className="text-sm text-ink-muted">LinkedIn vous prévient quand quelqu&apos;un accepte. Touchez alors « A accepté » : son message est prêt.</p>
    <Card padded={false}><ul className="divide-y divide-line">{d.contacts.map((c) => (
      <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="min-w-0"><Who c={c} /><p className="text-sm text-ink-muted">Invité {sinceLabel(c.invited_at)}</p></div>
        {canEdit && c.mine && <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => move(c, { to: "ecarte" }, `${c.full_name} : mis de côté.`)}>Retirer</Button>
          <Button size="sm" icon={<Check className="h-4 w-4" />} onClick={() => move(c, { to: "a_ecrire" })}>A accepté</Button></div>}
      </li>))}</ul></Card>
  </div>;
}

// ------------------------------------------------------------------ 3. écrire

function ToWrite({ d, canEdit, move, reload }: Props) {
  const c = d.contacts.find((x) => x.mine), others = d.contacts.filter((x) => !x.mine);
  if (!d.contacts.length) return <EmptyState title="Aucun message à écrire" icon={<MessageSquareText className="h-6 w-6" />}>Quand une personne accepte votre invitation, notez-le dans « Invités » : son message se prépare ici.</EmptyState>;
  return <div className="space-y-4">
    {canEdit && c && <WriteCard key={c.id} c={c} templates={d.templates} move={move} reload={reload} />}
    {(canEdit ? others : d.contacts).map((x) => <Card key={x.id}><Who c={x} /></Card>)}
  </div>;
}

function WriteCard({ c, templates, move, reload }: { c: Contact; templates: Data["templates"]; move: Props["move"]; reload: Props["reload"] }) {
  const [t, setT] = useState<Template>("decouverte");
  const [drafts, setDrafts] = useState<Partial<Record<Template, string>>>({});   // ce qui a été retouché, par modèle
  const [busy, setBusy] = useState(false);
  useEffect(() => { try {
    if (localStorage.getItem(TEMPLATE_KEY) === "avis") setT("avis");
    const kept = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null") as { id: string; drafts: typeof drafts } | null;   // la page a pu se recharger pendant qu'on était sur LinkedIn
    if (kept?.id === c.id) setDrafts(kept.drafts);
  } catch { /* stockage refusé : modèle par défaut */ } }, [c.id]);
  const write = (v: string) => { const next = { ...drafts, [t]: v }; setDrafts(next); try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ id: c.id, drafts: next })); } catch { /* idem */ } };
  const choose = (v: Template) => { setT(v); try { localStorage.setItem(TEMPLATE_KEY, v); } catch { /* idem */ } };
  const text = drafts[t] ?? c.texts[t];
  const [opened, open] = useOpened(`${c.id}:message`);
  const link = <CopyAndOpen c={c} text={text} label="Copier et ouvrir LinkedIn" variant={opened ? "secondary" : "primary"} onOpen={open} />;
  const sent = async () => { setBusy(true); if (!await move(c, { to: "ecrit", message: text })) setBusy(false); };
  return (
    <Card padded={false}>
      <div className="grid gap-4 px-5 py-4">
        <div><Who c={c} large /></div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Modèle de message">{templates.map((x) => <button key={x.key} type="button" aria-pressed={x.key === t} onClick={() => choose(x.key)}
          className={cx("min-h-11 rounded-full border px-4 text-sm", x.key === t ? "border-ink bg-ink text-white" : "border-line-strong bg-surface text-ink hover:bg-sunken")}>{x.label}</button>)}</div>
        <Field label="Message" hint="Relisez-le et ajoutez un mot sur la personne : c'est ce qui donne envie de répondre."><Textarea className="min-h-80" maxLength={3000} value={text} onChange={(e) => write(e.target.value)} /></Field>
        {opened && link}
        <div className="flex flex-wrap items-center gap-x-5"><ProfileLink c={c} saved={reload} /><button type="button" className="min-h-11 text-sm text-ink-muted underline underline-offset-2" onClick={() => move(c, { to: "ecarte" })}>Laisser tomber</button><Stop c={c} done={reload} /></div>
      </div>
      <div className={footerClass}>{opened ? <Button loading={busy} disabled={!text.trim()} icon={<Check className="h-4 w-4" />} onClick={sent}>C&apos;est envoyé</Button> : link}</div>
    </Card>
  );
}

// ------------------------------------------------------------------ 4. suivre

function Followed({ d, canEdit, move, reload }: Props) {
  if (!d.contacts.length) return <EmptyState title="Aucun message envoyé" icon={<MessageSquareText className="h-6 w-6" />}>Les personnes à qui vous avez écrit arrivent ici, avec leurs réponses et les relances à faire.</EmptyState>;
  return <ul className="space-y-3">{d.contacts.map((c) => <Follow key={c.id} c={c} canEdit={canEdit && c.mine} move={move} reload={reload} />)}</ul>;
}

function Follow({ c, canEdit, move, reload }: { c: Contact; canEdit: boolean; move: Props["move"]; reload: Props["reload"] }) {
  const toast = useToast();
  const [open, setOpen] = useState(c.due);
  const [memo, setMemo] = useState(c.memo ?? "");
  const saveMemo = async () => { try { await api(`${PATH}/${c.id}`, { method: "PATCH", body: { memo } }); toast("Note enregistrée"); await reload(); } catch (e) { toast(errorMessage(e), "error"); } };
  const state: [string, BadgeTone] = c.outcome ? OUTCOME[c.outcome] : c.due ? ["À relancer", "warning"] : c.followed_up_at ? ["Relancé", "neutral"] : ["En attente", "info"];
  return (
    <li><Card padded={false}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-start justify-between gap-3 px-5 py-4 text-left">
        <span className="min-w-0"><span className="flex flex-wrap items-center gap-2 font-medium text-ink">{c.full_name}<Badge tone={state[1]}>{state[0]}</Badge>{!c.mine && <Badge>Suivi par {c.owner_name ?? "un collègue"}</Badge>}</span>
          <span className="block text-sm text-ink-muted">{[c.company, c.trade_label, c.city].filter(Boolean).join(", ")}</span>
          <span className="block text-sm text-ink-muted">{c.replied_at ? `A répondu ${sinceLabel(c.replied_at)}` : c.followed_up_at ? `Relancé ${sinceLabel(c.followed_up_at)}` : `Écrit ${sinceLabel(c.written_at)}`}</span></span>
        <ChevronDown aria-hidden className={cx("mt-1 h-4 w-4 shrink-0 text-ink-muted transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="grid gap-5 border-t border-line px-5 py-4">
        {canEdit && c.due && <div className="grid gap-3 rounded-card bg-sunken p-4">
          <p className="text-sm font-medium">Une seule relance, puis on n&apos;écrit plus.</p>
          <p className="whitespace-pre-line break-words text-sm">{c.texts.relance}</p>
          <CopyAndOpen c={c} text={c.texts.relance} label="Copier la relance et ouvrir LinkedIn" variant="secondary" />
          <Button size="sm" icon={<Check className="h-4 w-4" />} onClick={() => move(c, { to: "relance" })}>C&apos;est relancé</Button></div>}
        {canEdit && <div><p className="mb-2 text-sm font-medium">{c.outcome ? "Sa réponse" : "Cette personne a répondu ?"}</p>
          <div className="flex flex-wrap gap-2">{(Object.keys(OUTCOME) as Outcome[]).map((k) => <Button key={k} size="sm" variant={c.outcome === k ? "primary" : "secondary"} onClick={() => move(c, { to: "repondu", outcome: k })}>{OUTCOME[k][0]}</Button>)}</div></div>}
        {canEdit ? <div className="grid gap-2"><Field label="Note pour l'équipe" optional><Textarea rows={2} maxLength={2000} value={memo} onChange={(e) => setMemo(e.target.value)} /></Field>
          {memo !== (c.memo ?? "") && <div><Button size="sm" variant="secondary" onClick={saveMemo}>Enregistrer la note</Button></div>}</div> : c.memo && <p className="whitespace-pre-line text-sm">{c.memo}</p>}
        <details className="text-sm"><summary className="min-h-11 cursor-pointer py-2 font-medium">Message envoyé</summary><p className="whitespace-pre-line break-words text-ink-muted">{c.message}</p></details>
        <div className="flex flex-wrap items-center gap-x-5"><a className={quiet} href={c.url ?? c.search_url} target="_blank" rel="noreferrer"><ExternalLink aria-hidden className="h-4 w-4" />Ouvrir LinkedIn</a>{canEdit && <><ProfileLink c={c} saved={reload} /><Stop c={c} done={reload} /></>}</div>
      </div>}
    </Card></li>
  );
}
