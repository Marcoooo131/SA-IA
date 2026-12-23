"use client";
import type { ReactNode } from "react";
import { cx } from "@/components/ui";

export function Group({ title, text, action, children }: { title: string; text?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3 border-b border-line py-5 first:pt-1 last:border-0">
      <div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold">{title}</h2>{text && <p className="mt-0.5 text-sm text-ink-muted">{text}</p>}</div>{action}</div>
      {children}
    </section>
  );
}
/** Choix parmi des vignettes. */
export function Pick<T extends string>({ label, value, items, onChange, cols = "grid-cols-3" }: { label: string; value: T; items: { value: T; label: string; text?: string; visual?: ReactNode }[]; onChange: (v: T) => void; cols?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cx("grid gap-2", cols)}>
      {items.map((it) => (
        <button key={it.value} type="button" role="radio" aria-checked={value === it.value} onClick={() => onChange(it.value)}
          className={cx("flex min-h-11 flex-col rounded-control border bg-surface p-2.5 text-left text-sm", value === it.value ? "border-ink ring-1 ring-ink" : "border-line-strong hover:border-ink/50")}>
          {it.visual}<span className="font-medium leading-snug">{it.label}</span>{it.text && <span className="mt-0.5 text-xs text-ink-muted">{it.text}</span>}
        </button>
      ))}
    </div>
  );
}
