"use client";
import { BellRing, CalendarClock, Search, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Checkbox, IconButton, Input, Tabs, Textarea, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { PageSkeleton } from "@/components/motion";

type Client = { key: string; first_name: string; last_name: string | null; email: string | null; phone: string | null; visits: number;
  no_shows: number; last_visit: string | null; next_visit: string | null; favorite: boolean; has_note: boolean };
type Detail = Client & { note: string; bookings: { id: string; starts_at: string; status: string; service: string; case_file_id: string }[] };
type Entry = { id: string; first_name: string; email: string; phone: string | null; note: string | null; service: string | null;
  created_at: string; notified_count: number };

const d = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "—");
const STATUS: Record<string, string> = { confirmed: "Confirmé", completed: "Honoré", cancelled: "Annulé", no_show: "Absent" };

export default function ClientsPage() {
  const [tab, setTab] = useState<"clients" | "attente">("clients");
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Clients</h1>
      <Tabs label="Clients" value={tab} onChange={setTab} items={[{ value: "clients" as const, label: "Fiches clients" }, { value: "attente" as const, label: "Liste d'attente" }]} />
      {tab === "clients" ? <Clients /> : <Waitlist />}
    </div>
  );
}

function Clients() {
  const toast = useToast();
  const [q, setQ] = useState("");
  useEffect(() => { const s = new URLSearchParams(window.location.search).get("q"); if (s) setQ(s); }, []);
  const [list, setList] = useState<Client[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<Detail | null>(null);
  const load = useCallback((query: string) => api<{ clients: Client[] }>(`/clients${query ? `?q=${encodeURIComponent(query)}` : ""}`)
    .then((r) => setList(r.clients)).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { const t = setTimeout(() => load(q), 250); return () => clearTimeout(t); }, [q, load]);
  const show = async (key: string) => {
    try { setOpen(await api<Detail>(`/clients/detail?key=${encodeURIComponent(key)}`)); } catch (e) { toast(errorMessage(e), "error"); }
  };
  const save = async () => {
    if (!open) return;
    try { await api("/clients/note", { method: "PUT", body: { key: open.key, note: open.note, favorite: open.favorite } }); toast("Fiche enregistrée"); load(q); }
    catch (e) { toast(errorMessage(e), "error"); }
  };
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_420px]">
      <div className="space-y-3">
        <div className="relative"><Search aria-hidden className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
          <Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, e-mail ou téléphone" aria-label="Rechercher un client" /></div>
        {error && <Alert>{error}</Alert>}
        {!list ? <PageSkeleton rows={3} /> : list.length === 0 ? <Card><p className="text-sm text-ink-muted">Aucun client pour l&apos;instant : ils apparaissent dès leur première demande.</p></Card> : (
          <ul className="divide-y divide-line rounded-frame border border-line bg-surface">
            {list.map((c) => (
              <li key={c.key}>
                <button type="button" onClick={() => show(c.key)} className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-sunken ${open?.key === c.key ? "bg-sunken" : ""}`}>
                  <span>
                    <span className="flex items-center gap-1.5 font-medium">{c.favorite && <Star aria-label="Client fidèle" className="h-4 w-4 fill-amber-400 text-amber-400" />}{c.first_name} {c.last_name ?? ""}</span>
                    <span className="block text-sm text-ink-muted">{c.phone ?? c.email}</span>
                  </span>
                  <span className="text-right text-sm text-ink-muted">
                    <span className="block">{c.visits} visite{c.visits > 1 ? "s" : ""}{c.no_shows ? ` · ${c.no_shows} absence${c.no_shows > 1 ? "s" : ""}` : ""}</span>
                    {c.next_visit ? <span className="text-ink">Prochain : {d(c.next_visit)}</span> : <span>Dernier : {d(c.last_visit)}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {open && (
        <Card className="h-fit space-y-4 lg:sticky lg:top-6">
          <div>
            <h2 className="text-lg font-semibold">{open.first_name} {open.last_name ?? ""}</h2>
            <p className="text-sm text-ink-muted">{[open.phone, open.email].filter(Boolean).join(" · ")}</p>
          </div>
          <Checkbox checked={open.favorite} onChange={(e) => setOpen({ ...open, favorite: e.target.checked })} label="Client fidèle (en tête de liste)" />
          <div>
            <label className="mb-1 block text-sm font-medium" htmlFor="note">Notes privées</label>
            <Textarea id="note" rows={4} maxLength={4000} value={open.note} onChange={(e) => setOpen({ ...open, note: e.target.value })}
              placeholder="Préférences, couleur utilisée, informations utiles… (visible par vous seul)" />
          </div>
          <Button onClick={save}>Enregistrer</Button>
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-sm font-medium"><CalendarClock aria-hidden className="h-4 w-4" />Historique</p>
            <ul className="space-y-1.5 text-sm">
              {open.bookings.length === 0 && <li className="text-ink-muted">Pas encore de rendez-vous.</li>}
              {open.bookings.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-2">
                  <Link className="underline" href={`/app/dossiers/${b.case_file_id}`}>{d(b.starts_at)} · {b.service}</Link>
                  <Badge tone={b.status === "no_show" || b.status === "cancelled" ? "bad" : "neutral"}>{STATUS[b.status] ?? b.status}</Badge>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      )}
    </div>
  );
}

function Waitlist() {
  const toast = useToast();
  const [rows, setRows] = useState<Entry[] | null>(null);
  const load = useCallback(() => api<{ entries: Entry[] }>("/waitlist").then((r) => setRows(r.entries)).catch((e) => toast(errorMessage(e), "error")), [toast]);
  useEffect(() => { load(); }, [load]);
  const remove = async (id: string) => { await api(`/waitlist/${id}`, { method: "DELETE" }).catch(() => {}); load(); };
  return (
    <div className="space-y-3">
      <p className="flex items-start gap-2 text-sm text-ink-muted"><BellRing aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
        Les visiteurs qui ne trouvent pas de créneau s&apos;inscrivent depuis votre page. Dès qu&apos;un rendez-vous est annulé, les 10 premiers reçoivent un e-mail : le premier qui réserve prend la place.</p>
      {!rows ? <PageSkeleton rows={3} /> : rows.length === 0 ? <Card><p className="text-sm text-ink-muted">Personne en attente.</p></Card> : (
        <ul className="divide-y divide-line rounded-frame border border-line bg-surface">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span>
                <span className="font-medium">{r.first_name}</span> · {r.phone ?? r.email}
                <span className="block text-ink-muted">{r.service ?? "Toute prestation"}{r.note ? ` · ${r.note}` : ""} · inscrit le {d(r.created_at)}{r.notified_count ? ` · prévenu ${r.notified_count} fois` : ""}</span>
              </span>
              <IconButton label="Retirer de la liste" onClick={() => remove(r.id)}><Trash2 className="h-4 w-4" /></IconButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
