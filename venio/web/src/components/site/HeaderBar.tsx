"use client";
// En-tête du site : posé en haut de page, il se détache et flotte dès qu'on avance. Le fil orange dit où l'on en est.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useGlide } from "@/components/motion";
import { cx } from "@/components/ui";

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
export function HeaderNav({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname().replace(/\/$/, "") || "/";
  const [over, setOver] = useState<string | null>(null);
  const on = over ?? items.find((n) => path.startsWith(n.href))?.href ?? "";
  const { box, style } = useGlide<HTMLElement>(on);
  return (
    <nav ref={box} aria-label="Navigation principale" onPointerLeave={() => setOver(null)} className="relative hidden items-center text-sm xl:flex">
      <span aria-hidden className="glide absolute left-0 top-0 rounded-full bg-ink/[0.06]" style={style} />
      {items.map((n) => <Link key={n.href} href={n.href} data-on={on === n.href || undefined} aria-current={path === n.href ? "page" : undefined} onPointerEnter={() => setOver(n.href)} onFocus={() => setOver(n.href)} onBlur={() => setOver(null)}
        className={cx("press relative whitespace-nowrap rounded-full px-2 py-2 2xl:px-3", on === n.href ? "text-ink" : "text-ink-muted")}>{n.label}</Link>)}
    </nav>
  );
}
