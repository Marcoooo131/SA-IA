"use client";
// Contacts du site : ceux qui ont laissé leurs coordonnées (démonstration, rendez-vous, inscription), à rappeler.
import { Mail, MessageSquare, Phone, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageTitle, useStaff } from "@/components/crm/CrmShell";
import { PageSkeleton } from "@/components/motion";
import { Alert, Badge, Button, Card, Field, Input, Select, Tabs, Textarea, buttonClass, useToast, type BadgeTone } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { accountPath, sinceLabel } from "@/lib/crm";

type Status = "nouveau" | "a_rappeler" | "contacte" | "interesse" | "client" | "sans_suite";
type Contact = {
  id: string; origins: ("demo" | "rendez_vous" | "inscription")[]; tenant_id: string | null; name: string; company: string | null; trade: string | null; city: string | null;
  phone: string | null; email: string | null; message: string | null; source: string | null; demo_done: boolean; status: Status; note: string | null; callback_on: string | null;
  created_at: string; last_seen_at: string;
};
type Filter = "todo" | "going" | "closed" | "all";

const STATUS: Record<Status, { label: string; tone: BadgeTone }> = {
  nouveau: { label: "Nouveau", tone: "warning" }, a_rappeler: { label: "À rappeler", tone: "warning" }, contacte: { label: "Contacté", tone: "info" },
  interesse: { label: "Intéressé", tone: "good" }, client: { label: "Devenu client", tone: "good" }, sans_suite: { label: "Sans suite", tone: "neutral" },
};
const ORIGIN = { demo: "Démo essayée", rendez_vous: "Rendez-vous demandé", inscription: "Compte créé" };
const SOURCE: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", google: "Google", facebook: "Facebook", snapchat: "Snapchat", whatsapp: "WhatsApp", linkedin: "LinkedIn", youtube: "YouTube",
  bing: "Bing", email: "E-mail", vendeur: "un vendeur", affiche: "une affiche", bouche_a_oreille: "le bouche-à-oreille", terrain: "la visite d'un commercial", parrainage: "un parrainage" };

const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const due = (c: Contact) => !!c.callback_on && c.callback_on <= today() && c.status !== "client" && c.status !== "sans_suite";
const FILTERS: Record<Filter, (c: Contact) => boolean> = {
  todo: (c) => c.status === "nouveau" || c.status === "a_rappeler" || due(c),
  going: (c) => c.status === "contacte" || c.status === "interesse",
  closed: (c) => c.status === "client" || c.status === "sans_suite",
  all: () => true,
};
const spaced = (p: string) => (/^0\d{9}$/.test(p) ? p.replace(/(\d\d)(?=\d)/g, "$1 ") : p);
const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });

export default function ContactsPage() {
  const [rows, setRows] = useState<Contact[] | null>(null);
  const [ready, setReady] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("todo");
  const [demos, setDemos] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    api<{ ready: boolean; contacts: Contact[] }>("/crm/contacts").then((r) => { setReady(r.ready); setRows(r.contacts); }).catch((e) => setError(errorMessage(e)));
    api<{ demo?: { key: string; count: number }[] }>("/crm/audience?jours=30").then((r) => setDemos(r.demo ? Object.fromEntries(r.demo.map((x) => [x.key, x.count])) : null)).catch(() => {});
  }, []);
  const replace = useCallback((id: string, next: Contact | null) => {
    setRows((all) => all && (next ? all.map((c) => (c.id === id ? next : c)) : all.filter((c) => c.id !== id)));
    window.dispatchEvent(new Event("veanio:contacts"));
  }, []);

  if (error) return <Alert>{error}</Alert>;
  if (!rows) return <PageSkeleton />;
  const list = rows.filter(FILTERS[filter]), count = (f: Filter) => rows.filter(FILTERS[f]).length;
  const tried = demos ? Math.max(demos.jeu ?? 0, demos.demo ?? 0) : 0;

  return (
    <div className="space-y-5">
      <PageTitle title="Contacts du site" sub="Ceux qui ont laissé leurs coordonnées : pendant la démo, pour un rendez-vous ou en créant leur compte." />
      {!ready ? <Alert kind="info">Cette page s&apos;ouvrira après le passage du SQL 0045 dans Supabase.</Alert> : <>
        {demos && <p className="text-sm text-ink-muted">Ces 30 derniers jours : démo commencée {tried} fois, coordonnées laissées {demos.contact ?? 0} fois. Ceux qui essaient sans rien laisser restent anonymes.</p>}
        <Tabs label="Filtrer les contacts" value={filter} onChange={setFilter} items={[
          { value: "todo", label: "À appeler", count: count("todo") }, { value: "going", label: "En cours", count: count("going") },
          { value: "closed", label: "Terminés", count: count("closed") }, { value: "all", label: "Tous", count: count("all") }]} />
        {list.length === 0 ? <Card><p className="text-sm text-ink-muted">{rows.length === 0 ? "Personne n'a encore laissé ses coordonnées. Vous recevrez aussi un e-mail à chaque nouveau contact." : filter === "todo" ? "Personne à appeler pour l'instant." : "Aucun contact ici."}</p></Card>
          : <ul className="grid gap-5 lg:grid-cols-2">{list.map((c) => <li key={c.id}><One c={c} onChange={replace} /></li>)}</ul>}
      </>}
    </div>
  );
}

function One({ c, onChange }: { c: Contact; onChange: (id: string, next: Contact | null) => void }) {
  const staff = useStaff(), toast = useToast();
  const [note, setNote] = useState(c.note ?? "");
  const [busy, setBusy] = useState(false);
  const [erasing, setErasing] = useState(false);
  const save = async (body: Partial<Pick<Contact, "status" | "note" | "callback_on">>, said: string) => {
    setBusy(true);
    try { onChange(c.id, await api<Contact>(`/crm/contacts/${c.id}`, { method: "PATCH", body })); toast(said); } catch (e) { toast(errorMessage(e), "error"); }
    setBusy(false);
  };
  const erase = async () => {
    setBusy(true);
    try { await api(`/crm/contacts/${c.id}`, { method: "DELETE" }); toast("Contact effacé"); onChange(c.id, null); } catch (e) { toast(errorMessage(e), "error"); setBusy(false); }
  };
  const tel = c.phone?.replace(/[^\d+]/g, ""), who = [c.trade, c.company, c.city].filter(Boolean).join(", ");
  return (
    <Card className="flex h-full flex-col gap-4">
      <div>
        <div className="flex items-start justify-between gap-3"><h2 className="min-w-0 break-words text-lg font-semibold text-ink">{c.name}</h2><Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge></div>
        {who && <p className="text-sm text-ink-muted">{who}</p>}
        <p className="mt-1 text-sm text-ink-muted">{sinceLabel(c.last_seen_at).replace(/^./, (x) => x.toUpperCase())}{c.source && SOURCE[c.source] && `, venu par ${SOURCE[c.source]}`}</p>
        <div className="mt-2 flex flex-wrap gap-1">{c.origins.map((o) => <Badge key={o}>{o === "demo" && c.demo_done ? "Démo terminée" : ORIGIN[o]}</Badge>)}{due(c) && <Badge tone="bad">Rappel prévu le {day(c.callback_on!)}</Badge>}</div>
      </div>
      <div className="flex flex-wrap gap-2">
        {tel && <a href={`tel:${tel}`} className={buttonClass("primary")}><Phone aria-hidden className="h-4 w-4" />Appeler {spaced(c.phone!)}</a>}
        {tel && <a href={`sms:${tel}`} className={buttonClass("secondary")}><MessageSquare aria-hidden className="h-4 w-4" />SMS</a>}
        {c.email && <a href={`mailto:${c.email}`} title={c.email} className={buttonClass(tel ? "secondary" : "primary", "md", "min-w-0 max-w-full")}><Mail aria-hidden className="h-4 w-4 shrink-0" /><span className="truncate">{tel ? "E-mail" : c.email}</span></a>}
        {c.tenant_id && <Link href={accountPath(c.tenant_id)} className={buttonClass("secondary")}>Voir son compte</Link>}
      </div>
      {c.message && <p className="whitespace-pre-line break-words rounded-control bg-sunken p-3 text-sm">{c.message}</p>}
      {staff.can.edit ? <div className="mt-auto space-y-4 border-t border-line pt-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Où en êtes-vous ?"><Select value={c.status} disabled={busy} onChange={(e) => save({ status: e.target.value as Status }, "Suivi mis à jour")}>{Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</Select></Field>
          <Field label="Rappeler le"><Input type="date" defaultValue={c.callback_on ?? ""} disabled={busy} onBlur={(e) => { const v = e.target.value || null; if (v !== c.callback_on) void save({ callback_on: v }, v ? "Rappel noté" : "Rappel retiré"); }} /></Field>
        </div>
        <Field label="Note de l'équipe"><Textarea rows={1} className="!min-h-[55px]" maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button size="sm" variant="secondary" disabled={busy || note.trim() === (c.note ?? "")} onClick={() => save({ note }, "Note enregistrée")}>Enregistrer la note</Button>
          {!erasing ? <Button size="sm" variant="ghost" icon={<Trash2 aria-hidden className="h-4 w-4" />} onClick={() => setErasing(true)}>Effacer</Button>
            : <span className="flex flex-wrap items-center gap-2 text-sm">Effacer pour de bon ?<Button size="sm" variant="danger" disabled={busy} onClick={erase}>Effacer</Button><Button size="sm" variant="ghost" onClick={() => setErasing(false)}>Garder</Button></span>}
        </div>
      </div> : c.note && <p className="mt-auto whitespace-pre-line border-t border-line pt-4 text-sm">{c.note}</p>}
    </Card>
  );
}
