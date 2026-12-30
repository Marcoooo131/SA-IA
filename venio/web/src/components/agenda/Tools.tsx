"use client";
// Outils autour de l'agenda : remplir les trous (message prêt à partager), retrouver un rendez-vous, période bloquée.
import { Copy, Search, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Alert, Button, Field, Input, Select, Spinner, cx, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { type Booking, type Resource, type Service, type TimeOff, clientName, longDay } from "@/lib/agenda";
import { BOOKING_STATUS, fmtDateTime } from "@/lib/format";
import { Sheet } from "./Sheet";

type Slots = { days: { date: string; slots: { start: string; time: string }[] }[] };

/** Créneaux encore libres en ligne → texte à coller en story, statut WhatsApp ou SMS. */
export function FillSheet({ from, services, onClose }: { from: string; services: Service[]; onClose: () => void }) {
  const me = useMe();
  const toast = useToast();
  const active = services.filter((s) => s.is_active);
  const [serviceId, setServiceId] = useState(active[0]?.id ?? "");
  const [days, setDays] = useState<Slots["days"] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  useEffect(() => {
    if (!serviceId) return;
    let live = true;
    setDays(null); setError("");
    api<Slots>(`/agenda/slots?service_id=${serviceId}&from=${from}&days=7&online=true`).then((r) => {
      if (!live) return;
      const light = r.days.map((d) => (d.slots.length > 12 ? { ...d, slots: d.slots.filter((x) => /:(00|30)$/.test(x.time)) } : d));
      setDays(light);
      // Quelques créneaux espacés suffisent : un agenda qui paraît vide donne moins envie.
      const keep = new Set<string>();
      for (const d of light.slice(0, 3)) for (const i of [0, Math.floor(d.slots.length / 2), d.slots.length - 1]) if (d.slots[i]) keep.add(d.slots[i].start);
      setPicked(keep);
    }).catch((e) => { if (live) setError(errorMessage(e)); });
    return () => { live = false; };
  }, [serviceId, from]);

  const name = active.find((s) => s.id === serviceId)?.name ?? "";
  const lines = (days ?? []).map((d) => ({ d: d.date, t: d.slots.filter((x) => picked.has(x.start)).map((x) => x.time.replace(/^0/, "").replace(":", "h").replace(/h00$/, "h")) })).filter((x) => x.t.length);
  const text = `${lines.length === 1 && lines[0].t.length === 1 ? "Dernier créneau disponible" : "Encore quelques créneaux disponibles"}${active.length > 1 ? ` pour « ${name} »` : ""} :\n${lines.map((l) => `• ${longDay(l.d)} : ${l.t.join(", ")}`).join("\n")}\n\nRéservez ici : ${me.public_url}`;
  const copy = async () => { try { await navigator.clipboard.writeText(text); toast("Message copié."); onClose(); } catch { setError("Copie impossible : sélectionnez le texte."); } };
  const share = async () => { try { await navigator.share({ text }); } catch { /* annulé */ } };

  return (
    <Sheet title="Remplir mes créneaux libres" subtitle="Choisissez-les, partagez le message : vos clients réservent en ligne." onClose={onClose} footer={
      <div className="grid grid-cols-2 gap-2">
        <Button disabled={!lines.length} icon={<Copy className="h-4 w-4" />} onClick={copy}>Copier</Button>
        <Button variant="secondary" disabled={!lines.length || typeof navigator === "undefined" || !navigator.share} icon={<Share2 className="h-4 w-4" />} onClick={share}>Partager</Button>
      </div>}>
      <div className="space-y-5">
        {active.length > 1 && <Field label="Pour quelle prestation"><Select value={serviceId} onChange={(e) => setServiceId(e.target.value)}>{active.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>}
        {error && <Alert>{error}</Alert>}
        {!days ? !error && <Spinner label="Recherche de vos créneaux libres…" /> : days.length === 0 ? <Alert kind="info">Plus aucun créneau libre en ligne sur 7 jours. Bravo, c&apos;est complet !</Alert> : (
          <>
            {days.map((d) => (
              <div key={d.date}>
                <p className="mb-1.5 text-sm font-medium first-letter:uppercase">{longDay(d.date)}</p>
                <div className="flex flex-wrap gap-1.5">{d.slots.map((s) => { const on = picked.has(s.start); return (
                  <button key={s.start} type="button" aria-pressed={on} onClick={() => setPicked((p) => { const n = new Set(p); if (on) n.delete(s.start); else n.add(s.start); return n; })}
                    className={cx("tabular min-h-11 min-w-16 rounded-full border px-3 text-sm", on ? "border-ink bg-ink text-white" : "border-line hover:border-ink/40")}>{s.time}</button>); })}</div>
              </div>
            ))}
            {lines.length > 0 && <div><p className="mb-1.5 text-sm font-medium">Votre message</p><p className="whitespace-pre-line rounded-control bg-paper p-3 text-sm">{text}</p></div>}
          </>
        )}
      </div>
    </Sheet>
  );
}

export function SearchSheet({ onPick, onClose }: { onPick: (b: Booking) => void; onClose: () => void }) {
  const me = useMe();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Booking[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (q.trim().length < 2) { setRows(null); return; }
    let live = true;
    const t = setTimeout(() => api<Booking[]>(`/agenda/search?q=${encodeURIComponent(q.trim())}`).then((r) => { if (live) { setRows(r); setError(""); } }).catch((e) => { if (live) setError(errorMessage(e)); }), 220);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  return (
    <Sheet title="Retrouver un rendez-vous" onClose={onClose}>
      <div className="space-y-4">
        <div className="relative"><Search aria-hidden className="absolute left-3 top-3 h-4 w-4 text-ink-subtle" /><Input autoFocus className="pl-[37px]" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom ou téléphone du client" aria-label="Nom ou téléphone du client" /></div>
        {error && <Alert>{error}</Alert>}
        {rows && (rows.length === 0 ? <p className="text-sm text-ink-muted">Aucun rendez-vous à ce nom.</p> : (
          <ul className="divide-y divide-line">{rows.map((b) => (
            <li key={b.id}><button type="button" className="flex w-full items-center justify-between gap-3 py-3 text-left text-sm hover:bg-paper" onClick={() => onPick(b)}>
              <span className="min-w-0"><span className="block font-medium">{clientName(b)}</span><span className="block truncate text-ink-muted first-letter:uppercase">{fmtDateTime(b.starts_at, me.tenant.timezone)}</span><span className="block truncate text-xs text-ink-muted">{b.service_name}</span></span>
              <span className="shrink-0 text-xs text-ink-muted">{Date.parse(b.starts_at) > Date.now() && b.status === "confirmed" ? "À venir" : BOOKING_STATUS[b.status]}</span></button></li>))}</ul>
        ))}
      </div>
    </Sheet>
  );
}

export function TimeOffSheet({ off, resources, editable, onClose, onRemoved }: { off: TimeOff; resources: Resource[]; editable: boolean; onClose: () => void; onRemoved: () => void }) {
  const me = useMe();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Sheet title={off.reason || "Période bloquée"} subtitle={off.resource_id ? resources.find((r) => r.id === off.resource_id)?.name : resources.length > 1 ? "Toute l'équipe" : undefined} onClose={onClose}
      footer={editable ? <Button variant="danger" className="w-full" loading={busy} onClick={async () => {
        setBusy(true);
        try { await api(`/settings/time-off/${off.id}`, { method: "DELETE" }); onRemoved(); } catch (e) { setError(errorMessage(e)); setBusy(false); }
      }}>Débloquer cette période</Button> : undefined}>
      <div className="space-y-3 text-sm">
        {error && <Alert>{error}</Alert>}
        <p>Du {fmtDateTime(off.starts_at, me.tenant.timezone)}<br />au {fmtDateTime(off.ends_at, me.tenant.timezone)}</p>
        <p className="text-ink-muted">Aucun client ne peut réserver sur cette période.</p>
      </div>
    </Sheet>
  );
}
