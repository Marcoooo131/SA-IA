"use client";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { useEffect, type HTMLAttributes, type ReactNode, type TdHTMLAttributes, type ThHTMLAttributes } from "react";
import { Count, useGlide } from "@/components/motion";
import { cx } from "./cx";

export function Card({ className, children, padded = true, ...p }: HTMLAttributes<HTMLDivElement> & { padded?: boolean }) {
  return <div {...p} className={cx("rounded-card bg-surface shadow-card", padded && "p-5", className)}>{children}</div>;
}

export function CardHeader({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 className="font-semibold text-ink">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/** Indicateur chiffré. La variation n'est affichée que si elle est calculée sur des données réelles. */
export function Kpi({ label, value, delta, hint }: { label: string; value: ReactNode; delta?: number | null; hint?: ReactNode }) {
  return (
    <div>
      <p className="text-sm text-ink-muted">{label}</p>
      <p className="tabular mt-1 text-3xl font-semibold tracking-tight text-ink">{typeof value === "number" ? <Count value={value} /> : value}</p>
      {delta != null && (
        <p className={cx("mt-1 inline-flex items-center gap-0.5 text-xs font-medium", delta >= 0 ? "text-success" : "text-danger")}>
          {delta >= 0 ? <ArrowUpRight aria-hidden className="h-3.5 w-3.5" /> : <ArrowDownRight aria-hidden className="h-3.5 w-3.5" />}
          {delta >= 0 ? "+" : ""}{delta} % <span className="font-normal text-ink-subtle">vs mois précédent</span>
        </p>
      )}
      {hint && <p className="mt-1 text-xs text-ink-subtle">{hint}</p>}
    </div>
  );
}

export function Table({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div tabIndex={0} className={cx("relative overflow-x-auto rounded-card bg-surface shadow-card", className)}>
      <table className="tabular w-full text-left text-sm">{children}</table>
    </div>
  );
}
export function Th({ className, ...p }: ThHTMLAttributes<HTMLTableCellElement>) {
  return <th scope="col" {...p} className={cx("border-b border-line bg-sunken/50 px-4 py-2.5 text-xs font-medium text-ink-muted", className)} />;
}
export function Td({ className, ...p }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td {...p} className={cx("border-b border-line px-4 py-3 align-middle text-ink [tr:last-child>&]:border-b-0", className)} />;
}

export function Tabs<T extends string>({ value, onChange, items, label }:
  { value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[]; label: string }) {
  const { box, rect } = useGlide<HTMLDivElement>(value);
  useEffect(() => { const p = box.current, on = p?.querySelector<HTMLElement>("[data-on]"); if (p && on) p.scrollTo({ left: on.offsetLeft - p.clientWidth / 2 + on.offsetWidth / 2 }); }, [value, box]);
  return (
    <div ref={box} role="tablist" aria-label={label} className="relative flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none]">
      <span aria-hidden className="glide absolute bottom-0 left-0 h-0.5 rounded-full bg-ink" style={rect ? { transform: `translateX(${rect.x + 12}px)`, width: rect.w - 24 } : { opacity: 0 }} />
      {items.map((it) => (
        <button key={it.value} role="tab" type="button" aria-selected={value === it.value} data-on={value === it.value || undefined} onClick={() => onChange(it.value)}
          className={cx("press inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap px-3 text-sm font-medium",
            value === it.value ? "text-ink" : "text-ink-muted hover:text-ink")}>
          {it.label}{it.count != null && <span className="tabular rounded-full bg-sunken px-1.5 text-xs text-ink-muted">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
  return (
    <span aria-hidden className={cx("inline-grid shrink-0 place-items-center rounded-full bg-sunken font-medium text-ink-muted", size === "sm" ? "h-7 w-7 text-xs" : "h-9 w-9 text-sm")}>
      {initials || "?"}
    </span>
  );
}
