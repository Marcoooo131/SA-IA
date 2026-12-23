"use client";
// Recherche universelle (Ctrl K) : rubriques, réglages, actions et clients. Flèches et Entrée au clavier.
import { CornerDownLeft, Search, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Me } from "@/components/AppShell";
import { cx } from "@/components/ui";
import { api } from "@/lib/api";
import { ACCOUNT, DEEP, navFor, type NavItem } from "./nav";

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
type Client = { key: string; first_name: string; last_name: string | null; phone: string | null; email: string | null };

export function Command({ me, locked, onClose }: { me: Me; locked: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), list = useRef<HTMLUListElement>(null);
  const router = useRouter();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const [clients, setClients] = useState<Client[]>([]);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  const pro = me.role !== "employee" && !locked;
  useEffect(() => {
    if (q.trim().length < 2 || !pro) { setClients([]); return; }
    let live = true;
    const t = setTimeout(() => api<{ clients: Client[] }>(`/clients?q=${encodeURIComponent(q.trim())}`).then((r) => { if (live) setClients(r.clients.slice(0, 5)); }).catch(() => {}), 180);
    return () => { live = false; clearTimeout(t); };
  }, [q, pro]);
  const rows = useMemo(() => {
    const words = plain(q).split(/\s+/).filter(Boolean);
    const pages: NavItem[] = locked ? ACCOUNT : pro ? [...DEEP.slice(0, 1), ...navFor(me).flatMap((g) => g.items), ...DEEP.slice(1), ...ACCOUNT] : [...navFor(me).flatMap((g) => g.items), ACCOUNT[0]];
    const hit = pages.filter((p) => words.every((w) => plain(`${p.label} ${p.hint ?? ""}`).includes(w)));
    return [...clients.map((c) => ({ id: c.key, href: `/app/clients?q=${encodeURIComponent(c.email ?? c.phone ?? c.first_name)}`, label: `${c.first_name} ${c.last_name ?? ""}`.trim(), sub: c.phone ?? c.email ?? "Client", Icon: UserRound })),
      ...hit.slice(0, q ? 8 : 9).map((p) => ({ id: p.href, href: p.href, label: p.label, sub: "", Icon: p.Icon }))];
  }, [q, clients, me, pro, locked]);
  useEffect(() => setAt(0), [q]);
  const go = (href: string) => { onClose(); router.push(href); };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const n = (at + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % Math.max(1, rows.length); setAt(n); list.current?.children[n]?.scrollIntoView({ block: "nearest" }); }
    if (e.key === "Enter" && rows[at]) { e.preventDefault(); go(rows[at].href); }
  };
  return (
    <dialog ref={ref} aria-label="Rechercher" onCancel={(e) => { e.preventDefault(); onClose(); }} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className="veil modal-in mx-auto mt-[8vh] w-[calc(100%-1.5rem)] max-w-xl overflow-hidden rounded-frame bg-surface p-0 text-ink shadow-float backdrop:bg-[#0a1226]/45 md:mt-[14vh]">
      <label className="flex items-center gap-3 border-b border-line px-5"><Search aria-hidden className="h-5 w-5 shrink-0 text-ink-subtle" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={key} aria-label="Rechercher" placeholder={pro ? "Un client, une rubrique, un réglage" : "Une rubrique"} className="h-16 w-full bg-transparent text-lg !outline-none placeholder:text-ink-subtle" /></label>
      {rows.length === 0 ? <p className="px-5 py-8 text-center text-ink-muted">Rien ne correspond à « {q} ».</p> : (
        <ul ref={list} className="max-h-[52vh] overflow-y-auto p-2">{rows.map((r, i) => (
          <li key={r.id}><button type="button" onClick={() => go(r.href)} onPointerMove={() => setAt(i)} className={cx("press-soft flex w-full items-center gap-3 rounded-control px-3 py-2.5 text-left", i === at && "bg-sunken")}>
            <r.Icon aria-hidden className={cx("h-5 w-5 shrink-0", i === at ? "text-signal-strong" : "text-ink-muted")} strokeWidth={1.8} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.label}</span>{r.sub && <span className="block truncate text-sm text-ink-muted">{r.sub}</span>}</span>
            {i === at && <CornerDownLeft aria-hidden className="h-4 w-4 text-ink-subtle max-md:hidden" />}</button></li>))}</ul>)}
    </dialog>
  );
}
