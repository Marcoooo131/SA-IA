"use client";
// Version simplifiée de l'espace pro, pensée pour le téléphone (et ouverte par l'application Android) :
// introduction animée, cinq onglets en bas d'écran, uniquement l'essentiel.
import { CalendarDays, Gift, Home, Inbox, Menu, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MeContext, type Me } from "@/components/AppShell";
import { PageTransition, ThreadLoader, useGlide } from "@/components/motion";
import { LogoMark, ToastProvider, cx } from "@/components/ui";
import { buzz } from "@/lib/motion";
import { useLangueDeLEspace } from "@/langues/espace";
import { ApiError, api } from "@/lib/api";
import { calm } from "@/lib/motion";

const TABS = [
  { href: "/m", label: "Accueil", Icon: Home },
  { href: "/m/agenda", label: "Agenda", Icon: CalendarDays },
  { href: "/m/demandes", label: "Demandes", Icon: Inbox },
  { href: "/m/clients", label: "Clients", Icon: Users },
  { href: "/m/menu", label: "Menu", Icon: Menu },
];

const SPLASH_KEY = "veanio-intro-vue";

/** Introduction : le nom apparaît, le logo se dessine, puis le nom glisse à côté du logo. Touchez pour passer. */
function Splash({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 3000);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <button type="button" aria-label="Passer l'introduction" onClick={onDone}
      className="splash fixed inset-0 z-[60] flex items-center justify-center bg-white">
      <span className="splash-name absolute text-sm font-medium tracking-wide text-ink">Veanio</span>
      <span className="flex items-center gap-3">
        <span className="splash-mark"><LogoMark animated className="h-16 w-16" /></span>
        <span className="splash-word font-display text-5xl font-semibold tracking-tight text-ink">Veanio</span>
      </span>
    </button>
  );
}

export function MobileShell({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [intro, setIntro] = useState<boolean | null>(null);
  const router = useRouter();
  const path = usePathname().replace(/^\/pt(?=\/)|\/$/g, "") || "/m";
  useLangueDeLEspace(me?.tenant.language);

  useEffect(() => {
    let seen = true;
    try { seen = sessionStorage.getItem(SPLASH_KEY) === "1"; } catch { /* stockage indisponible */ }
    const reduced = calm();
    setIntro(!seen && !reduced);
    api<Me>("/auth/me").then(setMe).catch((e) => {
      if (e instanceof ApiError && e.status === 401) router.replace("/connexion?suite=/m");
    });
  }, [router]);

  const endIntro = () => {
    try { sessionStorage.setItem(SPLASH_KEY, "1"); } catch { /* rien */ }
    setIntro(false);
  };

  // Sans abonnement payé, on renvoie vers l'écran Abonnement de la version complète.
  const locked = !!me?.access?.public_blocked && !me.tenant.is_demo && me.role !== "employee";
  useEffect(() => { if (locked) router.replace("/app/abonnement"); }, [locked, router]);

  // Complément Planity : pas de demandes Veanio, l'onglet devient Fidélité.
  const tabs = me?.role === "employee" ? TABS.filter((t) => ["/m", "/m/agenda", "/m/menu"].includes(t.href))
    : me?.tenant.complement?.enabled
    ? TABS.map((t) => (t.href === "/m/demandes" ? { href: "/app/fidelite", label: "Fidélité", Icon: Gift } : t)) : TABS;
  const { box, rect, at } = useGlide<HTMLDivElement>(`${path}${tabs.length}`);
  const title = tabs.find((t) => t.href === path)?.label ?? "Veanio";

  return (
    <MeContext.Provider value={me}>
      <ToastProvider>
        {intro && <Splash onDone={endIntro} />}
        <div className="min-h-dvh bg-paper pb-[calc(var(--tabbar,0px)+13px)]">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-2.5 glass px-4">
            <LogoMark className="h-6 w-6" />
            <h1 className="text-base font-semibold text-ink">{title}</h1>
          </header>
          <main className="mx-auto max-w-xl px-4 py-5">
            {me && !locked ? <PageTransition order={TABS.map((t) => t.href)}>{children}</PageTransition> : <ThreadLoader className="py-24" />}
          </main>
          <nav data-tabs aria-label="Onglets" className="glass fixed inset-x-0 bottom-0 z-30 border-t border-line/70 pb-[env(safe-area-inset-bottom)]">
            <div ref={box} className="relative mx-auto flex h-[4.25rem] max-w-xl px-1">
              <span aria-hidden className="glide absolute top-0 h-[3px] rounded-b-full bg-signal" style={at(rect ? rect.w / 2 - 12 : 0)} />
              {tabs.map(({ href, label, Icon }) => {
                const active = href === "/m" ? path === "/m" : path.startsWith(href);
                return <Link key={href} href={href} onClick={() => buzz()} aria-current={active ? "page" : undefined} data-on={active || undefined}
                  className={cx("press flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium", active ? "text-ink" : "text-ink-subtle")}><Icon key={String(active)} aria-hidden className={cx("h-[22px] w-[22px]", active && "tab-pop")} strokeWidth={active ? 2.2 : 1.75} />{label}</Link>;
              })}
            </div>
          </nav>
        </div>
      </ToastProvider>
    </MeContext.Provider>
  );
}
