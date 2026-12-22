"use client";
// En-tête de la vitrine : la page courante est marquée ; il s'efface quand on descend et revient dès qu'on remonte.
import { ArrowUpRight, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Logo, buttonClass, cx } from "@/components/ui";
import { NAV, NAV_MORE } from "@/content/nav";

export function SiteHeader() {
  const path = usePathname().replace(/\/$/, "") || "/";
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [top, setTop] = useState(true);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY;
      setTop(y < 8);
      if (Math.abs(y - last) < 6) return;
      setHidden(y > 320 && y > last);
      last = y;
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); toggle.current?.focus(); } };
    const wide = window.matchMedia("(min-width: 1024px)");
    const close = () => setOpen(false);
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", esc);
    wide.addEventListener("change", close);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", esc); wide.removeEventListener("change", close); };
  }, [open]);

  const active = (href: string) => path === href || path.startsWith(`${href}/`);
  return (
    <header className={cx("sticky top-0 z-40 border-b bg-surface transition-[transform,border-color] duration-300 ease-out-soft focus-within:translate-y-0 motion-reduce:transition-none",
      top && !open ? "border-transparent" : "border-line", hidden && !open && "-translate-y-full")}>
      <div className="wrap flex h-16 items-center gap-6">
        <Link href="/" aria-label="Veanio, accueil" className="shrink-0"><Logo className="text-lg" /></Link>
        <nav aria-label="Navigation principale" className="hidden flex-1 lg:block">
          <ul className="flex items-center gap-1 text-[15px]">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link href={n.href} aria-current={active(n.href) ? "page" : undefined}
                  className={cx("relative block whitespace-nowrap px-3 py-5 transition-colors hover:text-ink after:absolute after:inset-x-3 after:bottom-[-1px] after:h-[3px] after:origin-left after:bg-signal after:transition-transform after:duration-200",
                    active(n.href) ? "font-medium text-ink" : "text-ink-muted after:scale-x-0 hover:after:scale-x-100")}>{n.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Link href="/trouver" className="hidden whitespace-nowrap px-3 py-2 text-[15px] text-ink-muted hover:text-ink xl:block">Trouver un pro</Link>
          <Link href="/connexion" className="hidden whitespace-nowrap px-3 py-2 text-[15px] text-ink-muted hover:text-ink lg:block">Se connecter</Link>
          <Link href="/inscription" className={cx(buttonClass("primary"), "ml-2 whitespace-nowrap")}>Essai gratuit</Link>
          <button ref={toggle} type="button" aria-expanded={open} aria-controls="menu-mobile" aria-label={open ? "Fermer le menu" : "Ouvrir le menu"}
            onClick={() => setOpen(!open)} className="-mr-2.5 ml-1 grid h-11 w-11 place-items-center rounded-control text-ink active:bg-sunken lg:hidden">
            {open ? <X aria-hidden className="h-6 w-6" /> : <Menu aria-hidden className="h-6 w-6" />}
          </button>
        </div>
      </div>
      {open && (
        <div id="menu-mobile" className="panel-in absolute inset-x-0 top-full flex h-[calc(100dvh-4rem)] flex-col overflow-y-auto bg-surface lg:hidden">
          <nav aria-label="Navigation mobile" className="wrap flex-1 pt-3">
            <ul className="divide-y divide-line">
              {NAV.map((n) => (
                <li key={n.href}><Link href={n.href} onClick={() => setOpen(false)} aria-current={active(n.href) ? "page" : undefined}
                  className="flex items-center justify-between py-3.5 font-display text-2xl font-semibold tracking-tight text-ink">
                  {n.label}{active(n.href) && <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-signal" />}</Link></li>
              ))}
            </ul>
            <ul className="mt-4 grid grid-cols-2 gap-x-4 pb-6">
              {NAV_MORE.map((n) => <li key={n.href}><Link href={n.href} onClick={() => setOpen(false)} className="block py-2.5 text-ink-muted">{n.label}</Link></li>)}
            </ul>
          </nav>
          {/* Actions en bas d'écran, sous le pouce. */}
          <div className="sticky bottom-0 border-t border-line bg-surface">
            <div className="wrap grid gap-2 py-4">
              <Link href="/trouver" onClick={() => setOpen(false)} className="flex items-center justify-between py-1.5 text-[15px] text-ink">Vous êtes un particulier ? Trouvez un pro<ArrowUpRight aria-hidden className="h-4 w-4" /></Link>
              <div className="grid grid-cols-2 gap-2">
                <Link href="/connexion" className={buttonClass("secondary", "lg")}>Se connecter</Link>
                <Link href="/inscription" className={buttonClass("accent", "lg")}>Essai gratuit</Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
