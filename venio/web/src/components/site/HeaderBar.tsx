"use client";
// En-tête du site : posé en haut de page, il se détache et flotte dès qu'on avance. Le fil orange dit où l'on en est.
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useGlide } from "@/components/motion";
import { cx } from "@/components/ui";
import { calm } from "@/lib/motion";

export function HeaderBar({ children }: { children: ReactNode }) {
  const [off, setOff] = useState(false);
  useEffect(() => {
    const read = () => setOff(window.scrollY > 24);
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, []);
  return (
    <header className={cx("sticky top-0 z-40 h-[72px] transition-[padding] duration-500 ease-out-soft", off ? "px-2 pt-2 md:px-4 md:pt-3" : "bg-paper")}>
      <div className={cx("relative mx-auto flex items-center justify-between gap-4 transition-[height,max-width,border-radius,box-shadow,padding] duration-500 ease-out-soft", off ? "glass !bg-paper/90 h-14 max-w-[1240px] rounded-[20px] pl-5 pr-2 shadow-float" : "h-[72px] max-w-7xl rounded-none px-5")}>
        {children}
        <span aria-hidden className={cx("absolute inset-x-5 bottom-0 h-0.5 overflow-hidden rounded-full transition-opacity duration-300", off ? "opacity-100" : "opacity-0")}><span className="read-thread block h-full origin-left bg-signal" /></span>
      </div>
    </header>
  );
}

/** Liens du menu : un fond discret suit la souris, et revient sur la page ouverte. */
type Item = { href: string; label: string };
export function HeaderNav({ items, more }: { items: Item[]; more: Item[] }) {
  const path = usePathname().replace(/\/$/, "") || "/";
  const [over, setOver] = useState<string | null>(null);
  const on = over ?? items.find((n) => path.startsWith(n.href))?.href ?? "";
  const { box, style } = useGlide<HTMLElement>(on);
  return (
    <nav ref={box} aria-label="Navigation principale" onPointerLeave={() => setOver(null)} className="relative hidden items-center text-sm xl:flex">
      <span aria-hidden className="glide absolute rounded-full bg-ink/[0.09]" style={style} />
      {items.map((n) => <Link key={n.href} href={n.href} data-on={on === n.href || undefined} aria-current={path === n.href ? "page" : undefined} onPointerEnter={() => setOver(n.href)} onFocus={() => setOver(n.href)} onBlur={() => setOver(null)}
        className={cx("press relative whitespace-nowrap rounded-full px-3 py-2.5", on === n.href ? "text-ink" : "text-ink-muted")}>{n.label}</Link>)}
      <More items={more} path={path} />
    </nav>
  );
}

/** Referme un menu <details> vers le bouton d'où il vient. */
export function shut(el: HTMLDetailsElement | null) {
  if (!el?.open) return;
  if (calm()) { el.open = false; return; }
  el.classList.add("leaving");
  setTimeout(() => { el.open = false; el.classList.remove("leaving"); }, 140);
}

/** Les liens moins demandés, rangés sous « Plus ». <details> natif : il s'ouvre même avant le chargement du JavaScript. */
function More({ items, path }: { items: Item[]; path: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const el = ref.current!, close = () => shut(el);
    el.open = false;
    const outside = (e: PointerEvent) => { if (!el.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && el.open) { close(); el.querySelector("summary")?.focus(); } };
    document.addEventListener("pointerdown", outside); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", key); };
  }, [path]);
  return (
    <details ref={ref} className="group relative">
      <summary onClick={(e) => { if (ref.current?.open) { e.preventDefault(); shut(ref.current); } }} className={cx("press flex cursor-pointer list-none items-center gap-1 rounded-full px-3 py-2.5 [&::-webkit-details-marker]:hidden", items.some((n) => path.startsWith(n.href)) ? "text-ink" : "text-ink-muted hover:text-ink")}>
        Plus<ChevronDown aria-hidden className="h-4 w-4 transition-transform duration-200 group-open:rotate-180" /></summary>
      <div className="menu-in absolute left-0 top-12 [--from:40px_top] w-48 rounded-card bg-surface p-2 shadow-float">
        {items.map((n) => <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined} onClick={() => { if (ref.current) ref.current.open = false; }} className="block rounded-control px-3 py-2.5 text-ink hover:bg-sunken">{n.label}</Link>)}
      </div>
    </details>
  );
}
