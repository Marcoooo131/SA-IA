"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { ContactButtons, Empty, List } from "@/components/mobile/parts";
import { Alert, Badge, cx } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { CASE_STATUS, fmtDate } from "@/lib/format";
import { caseFilePath } from "@/lib/routes";
import { PageSkeleton } from "@/components/motion";

type CaseRow = { id: string; created_at: string; status: string; first_name: string; last_name: string | null; phone: string | null; service_name: string };

const FILTERS = [["new", "Nouvelles"], ["to_process", "À traiter"], ["", "Toutes"]] as const;

export default function MobileCases() {
  const me = useMe();
  const [status, setStatus] = useState<string>("new");
  const [rows, setRows] = useState<CaseRow[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setRows(null); setError("");
    api<CaseRow[]>(`/case-files${status ? `?status=${status}` : ""}`).then(setRows).catch((e) => setError(errorMessage(e)));
  }, [status]);

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {FILTERS.map(([v, l]) => (
          <button key={v} type="button" onClick={() => setStatus(v)} aria-pressed={status === v}
            className={cx("rounded-full border px-3.5 py-1.5 text-sm font-medium", status === v ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink-muted")}>{l}</button>
        ))}
      </div>
      {error && <Alert>{error}</Alert>}
      {!rows ? <PageSkeleton rows={3} /> : rows.length === 0 ? <Empty>Aucune demande ici.</Empty> : (
        <List>
          {rows.map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-4 py-3">
              <Link href={caseFilePath(c.id)} className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{c.first_name} {c.last_name}</span>
                <span className="block truncate text-xs text-ink-muted">{c.service_name} · {fmtDate(c.created_at, me.tenant.timezone)}</span>
                {!status && <span className="mt-1 inline-block"><Badge>{CASE_STATUS[c.status] ?? c.status}</Badge></span>}
              </Link>
              <ContactButtons phone={c.phone} />
            </li>
          ))}
        </List>
      )}
    </div>
  );
}
