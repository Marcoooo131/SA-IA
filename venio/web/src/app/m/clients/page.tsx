"use client";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { ContactButtons, Empty, List } from "@/components/mobile/parts";
import { Alert, Input } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { PageSkeleton } from "@/components/motion";

type Client = { key: string; first_name: string; last_name: string | null; phone: string | null; email: string | null; visits: number };

export default function MobileClients() {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Client[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const t = setTimeout(() => {
      api<{ clients: Client[] }>(`/clients${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`)
        .then((r) => { setRows(r.clients); setError(""); }).catch((e) => setError(errorMessage(e)));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="space-y-4">
      <label className="relative block">
        <span className="sr-only">Rechercher un client</span>
        <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, téléphone ou email" className="pl-[37px]" />
      </label>
      {error && <Alert>{error}</Alert>}
      {!rows ? <PageSkeleton rows={3} /> : rows.length === 0 ? <Empty>{q ? "Aucun client trouvé." : "Vos clients apparaîtront ici après leur premier rendez-vous."}</Empty> : (
        <List>
          {rows.slice(0, 100).map((c) => (
            <li key={c.key} className="flex items-center gap-3 px-4 py-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sunken text-sm font-semibold uppercase text-ink">
                {(c.first_name || "?").charAt(0)}{(c.last_name || "").charAt(0)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{c.first_name} {c.last_name}</span>
                <span className="block truncate text-xs text-ink-muted">{c.visits} visite{c.visits > 1 ? "s" : ""}{c.phone ? ` · ${c.phone}` : c.email ? ` · ${c.email}` : ""}</span>
              </span>
              <ContactButtons phone={c.phone} />
            </li>
          ))}
        </List>
      )}
    </div>
  );
}
