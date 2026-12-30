"use client";
// Cadre de l'espace pro. Ordinateur : menu à gauche, recherche et notifications en haut.
// Téléphone : barre d'onglets sous le pouce, le reste dans le panneau Menu.
import { Bell, ChevronsUpDown, Compass, ExternalLink, LayoutGrid, LifeBuoy, LogOut, type LucideIcon, RotateCcw, Search, ShieldCheck, Smartphone, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Sheet } from "@/components/agenda/Sheet";
import { PageTransition, ThreadLoader, useGlide } from "@/components/motion";
import { ActivityList } from "@/components/shell/ActivityList";
import { Command } from "@/components/shell/Command";
import { Tour } from "@/components/shell/Tour";
import { AssistantSheet } from "@/components/ai/AssistantSheet";
import { Companion } from "@/components/ai/Companion";
import { TalkContext, useConversation, type AssistantClient } from "@/components/ai/conversation";
import { ACCOUNT, NAV as ALL_NAV, isOn, navFor, tabsFor } from "@/components/shell/nav";
import { useActivity, type Activity } from "@/components/shell/useActivity";
import { Alert, Avatar, Button, IconButton, Logo, LogoMark, Modal, Skeleton, ToastProvider, buttonClass, cx } from "@/components/ui";
import { useLangueDeLEspace } from "@/langues/espace";
import { LANGUE } from "@/langues/langue";
import { ApiError, api } from "@/lib/api";
import { isFirstVisit } from "@/lib/depart";
import { buzz } from "@/lib/motion";
import { forgetPanel } from "@/lib/retour";
import { DEMO, publicPagePath, withBase } from "@/lib/routes";
import { useFresh } from "@/lib/veanio";

export type Me = {
  user: { id: string; email: string; full_name: string; email_verified?: boolean };
  role: "owner" | "admin" | "member" | "employee";
  staff_role?: string | null;
  tenant: { id: string; slug: string; name: string; vertical: string; timezone: string; is_demo?: boolean; language?: string; country?: string;
    complement?: { enabled: boolean; provider: string; booking_url: string | null } };
  subscription: { status: string; trial_ends_at: string | null; plan_name: string } | null;
  access?: { state: string; public_blocked: boolean; days_left: number | null; grace_ends_at: string | null };
  public_url: string;
  support_unread?: number;   // réponses de Veanio pas encore lues
};

export const MeContext = createContext<Me | null>(null);
export const useMe = () => useContext(MeContext)!;
/** Fil d'activité et visite guidée, partagés avec l'accueil. */
export const ShellContext = createContext<{ activity: Activity[] | null; seen: number; openActivity: () => void; openAssistant: (c?: AssistantClient) => void }>({ activity: null, seen: 0, openActivity: () => {}, openAssistant: () => {} });

const ORDER = [...ALL_NAV.flatMap((g) => g.items), ...ACCOUNT].map((n) => n.href);
const EMPLOYEE_PATHS = ["/app/agenda", "/app/mon-espace", "/app/profil"];
const TOUR_KEY = "veanio-visite";

export function AppShell({ children }: { children: ReactNode }) {
  return <ToastProvider><Shell>{children}</Shell></ToastProvider>;
}

function Shell({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [panel, setPanel] = useState<"activity" | "menu" | "search" | "tour" | null>(null);
  const [assistant, setAssistant] = useState<{ client: AssistantClient | null } | null>(null);
  const openAssistant = useCallback((c?: AssistantClient) => setAssistant({ client: c ?? null }), []);
  const router = useRouter();
  const path = usePathname().replace(/^\/pt(?=\/)|\/$/g, "") || "/app";
  useLangueDeLEspace(me?.tenant.language);
  useEffect(() => { setPanel((p) => (p === "tour" ? p : null)); }, [path]);

  useEffect(() => {
    api<Me>("/auth/me").then(setMe).catch((e) => {
      if (e instanceof ApiError && e.status === 401) router.replace("/connexion");
    });
    const read = () => setMe((m) => m && { ...m, support_unread: Math.max(0, (m.support_unread ?? 0) - 1) });
    const renamed = (e: Event) => setMe((m) => m && { ...m, user: { ...m.user, full_name: String((e as CustomEvent).detail) } });
    window.addEventListener("veanio:reponse-lue", read);
    window.addEventListener("veanio:nom", renamed);
    return () => { window.removeEventListener("veanio:reponse-lue", read); window.removeEventListener("veanio:nom", renamed); };
  }, [router]);

  useFresh();
  useEffect(() => forgetPanel(), [path]);
  // Session finie en plein travail : la page reste, avec ce qui est écrit, et la connexion s'ouvre à côté.
  const [out, setOut] = useState(false);
  useEffect(() => { const on = () => setOut(true); window.addEventListener("veanio:session", on); return () => window.removeEventListener("veanio:session", on); }, []);

  // Sans abonnement payé, seuls l'abonnement, le profil et le contact avec Veanio sont ouverts (la démo n'est jamais bloquée).
  const locked = !!me?.access?.public_blocked && !me.tenant.is_demo;
  const open = ACCOUNT.some((n) => path.startsWith(n.href));
  // Salarié : accès réduit à son agenda et à son espace.
  const employee = me?.role === "employee";
  const allowed = EMPLOYEE_PATHS.some((h) => path.startsWith(h));
  useEffect(() => { if (locked && !open && !employee) router.replace("/app/abonnement"); }, [locked, open, employee, router]);
  useEffect(() => { if (employee && !allowed) router.replace("/app/agenda"); }, [employee, allowed, router]);

  // Veanio, sur toutes les pages : une seule conversation, qui suit la personne d'un écran à l'autre.
  const helper = LANGUE === "fr" && !!me && !DEMO && !employee && !locked, talk = useConversation(null, !helper);
  const feed = useActivity(me?.tenant.id, !!me && !locked);
  const { markSeen } = feed;
  const openActivity = useCallback(() => setPanel("activity"), []);
  const closeActivity = useCallback(() => { setPanel(null); markSeen(); }, [markSeen]);

  // Ctrl K ou Cmd K, partout dans l'espace.
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPanel((p) => (p === "search" ? null : "search")); } };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  // Première visite de l'accueil : la découverte se propose une fois, quand l'écran est prêt.
  const ready = !!me && !locked && !employee;
  useEffect(() => {
    if (!ready || path !== "/app" || document.documentElement.dataset.app) return;
    try { if (isFirstVisit() || localStorage.getItem(TOUR_KEY)) return; } catch { return; }
    const t = setTimeout(() => setPanel((p) => p ?? "tour"), 1600);
    return () => clearTimeout(t);
  }, [ready, path]);
  const endTour = useCallback(() => { setPanel(null); window.scrollTo({ top: 0 }); try { localStorage.setItem(TOUR_KEY, "1"); } catch { /* rien */ } }, []);

  if (me && employee && locked) return <div className="flex min-h-dvh items-center justify-center p-6 text-center text-ink-muted">L&apos;abonnement de {me.tenant.name} n&apos;est pas actif pour le moment. Contactez votre responsable.</div>;
  if (!me || (locked && !open && !employee) || (employee && !allowed)) return <ThreadLoader className="min-h-dvh" label="Votre espace arrive…" />;

  // La déconnexion aboutit toujours, même si le réseau ou la session posent problème.
  const logout = async () => {
    try { await api("/auth/logout", { method: "POST" }); } catch { /* on redirige quand même */ }
    if (DEMO) router.replace("/connexion"); else window.location.assign("/connexion");
  };
  const wide = path.startsWith("/app/agenda"), whole = path === "/app/assistant" && !employee;   // l'assistant prend tout l'écran, sans menu autour
  // Installation après l'inscription : une action par écran, sans menu autour.
  if (path === "/app/demarrage") return <MeContext.Provider value={me}>{children}</MeContext.Provider>;
  return (
    <MeContext.Provider value={me}>
     <TalkContext.Provider value={helper ? talk : null}>
      <ShellContext.Provider value={{ activity: feed.items, seen: feed.seen, openActivity, openAssistant }}>
        {whole ? children : <div className="min-h-dvh md:grid md:grid-cols-[233px_minmax(0,1fr)]">
          <SideNav me={me} path={path} locked={locked} logout={logout} onTour={() => { router.push("/app"); setPanel("tour"); }} />
          <div className="min-w-0">
            <TopBar me={me} unseen={feed.unseen} onSearch={() => setPanel("search")} onBell={openActivity} />
            <main className="px-4 pb-[calc(var(--tabbar,0px)+89px)] pt-4 md:px-10 md:pb-24 md:pt-2">
              <div className={cx("mx-auto", wide ? "max-w-7xl" : "max-w-6xl")}>
                <EmailBanner me={me} />
                {!employee && <AccessBanner me={me} />}
                <PageTransition order={ORDER}>{children}</PageTransition>
              </div>
            </main>
          </div>
          <TabBar me={me} path={path} locked={locked} veanio={helper} menuOpen={panel === "menu"} onMenu={() => setPanel("menu")} />
        </div>}
        {panel === "activity" && <Sheet title="Activité" subtitle="30 derniers jours" onClose={closeActivity}>{feed.items ? <ActivityList items={feed.items} seen={feed.seen} onPick={closeActivity} /> : <Skeleton className="h-64" />}</Sheet>}
        {panel === "menu" && <MenuSheet me={me} path={path} locked={locked} logout={logout} onClose={() => setPanel(null)} onTour={() => { router.push("/app"); setPanel("tour"); }} />}
        {assistant && <AssistantSheet path={path} client={assistant.client} onClose={() => setAssistant(null)} />}
        {panel === "search" && <Command me={me} locked={locked} onClose={() => setPanel(null)} />}
        {panel === "tour" && path === "/app" && <Tour onDone={endTour} />}
        <Modal open={out} onClose={() => setOut(false)} title="Vous êtes déconnecté" size="sm" footer={<a href={withBase("/connexion")} target="_blank" rel="noreferrer" className={buttonClass("primary", "md")} onClick={() => setOut(false)}>Se reconnecter</a>}>
          Par sécurité, votre connexion a pris fin. Reconnectez-vous dans l&apos;onglet qui s&apos;ouvre, puis revenez ici : ce que vous avez écrit est resté en place.
        </Modal>
        {helper && path !== "/app/assistant" && <Companion talk={talk} name={me.user.full_name.split(" ")[0]} path={path} />}
      </ShellContext.Provider>
     </TalkContext.Provider>
    </MeContext.Provider>
  );
}

const unreadBadge = (n?: number) => (n ? <span className="pop ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-xs font-semibold text-white" aria-label={`${n} réponse(s) non lue(s)`}>{n}</span> : null);

function planLine(me: Me) {
  if (me.role === "employee") return "Accès salarié";
  const end = me.subscription?.status === "trialing" ? me.subscription.trial_ends_at : null;
  const days = end ? Math.max(0, Math.ceil((Date.parse(end) - Date.now()) / 86_400_000)) : null;
  return days === null ? me.subscription?.plan_name ?? "Espace entreprise" : `Essai, encore ${days} jour${days > 1 ? "s" : ""}`;
}

/** Liens du compte, communs au menu de l'ordinateur et à celui du téléphone. */
function accountLinks(me: Me): { label: string; Icon: LucideIcon; href?: string; out?: string }[] {
  const pro = me.role !== "employee";
  return [
    ...ACCOUNT.filter((n) => pro || n.href === "/app/profil").map((n) => ({ label: n.label, Icon: n.Icon, href: n.href })),
    { label: "Version simplifiée", Icon: Smartphone, href: "/m" },
    ...(me.staff_role ? [{ label: "Back-office Veanio", Icon: ShieldCheck, href: "/crm" }] : []),
    ...(DEMO ? [] : [{ label: "Application Android", Icon: Smartphone, out: "/application" }]),
    { label: "Guide et aide", Icon: LifeBuoy, out: withBase("/guide") },
  ];
}

function SideNav({ me, path, locked, logout, onTour }: { me: Me; path: string; locked: boolean; logout: () => void; onTour: () => void }) {
  const { box, style } = useGlide<HTMLElement>(`${path}${locked}`);
  const [menu, setMenu] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const router = useRouter();
  useEffect(() => setMenu(false), [path]);
  // Écran bas : la rubrique ouverte reste visible dans le menu qui défile.
  useEffect(() => {
    const nav = box.current, on = nav?.querySelector<HTMLElement>("[data-on]");
    if (!nav || !on) return;
    const a = nav.getBoundingClientRect(), b = on.getBoundingClientRect();
    if (b.top < a.top || b.bottom > a.bottom) nav.scrollTop += b.top - a.top - a.height / 2;
  }, [path, box]);
  useEffect(() => {
    if (!menu) return;
    const off = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setMenu(false); }, key = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    document.addEventListener("pointerdown", off); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", key); };
  }, [menu]);
  const row = "press-soft icon-live flex w-full items-center gap-3 rounded-control px-3 py-2 text-left text-sm text-ink-muted hover:bg-sunken hover:text-ink";
  return (
    <aside data-chrome className="sticky top-0 hidden h-dvh flex-col border-r border-line/80 bg-[#f6f4ef] md:flex">
      <div className="px-5 pb-4 pt-5"><Link href="/app" aria-label="Veanio, accueil" className="press inline-block"><Logo /></Link></div>
      <nav ref={box} aria-label="Navigation principale" className="relative min-h-0 flex-1 overflow-y-auto px-3 pb-4 [scrollbar-width:thin]">
        <span aria-hidden className="glide absolute rounded-control bg-surface shadow-card" style={style}><span className="absolute left-0 top-1/2 h-4 w-1 -translate-y-1/2 rounded-full bg-signal" /></span>
        {!locked && navFor(me).map((g) => (
          <div key={g.title ?? "jour"} className="mb-3 last:mb-0">
            {g.title && <p className="px-3 pb-1 text-xs text-ink-muted">{g.title}</p>}
            {g.items.map(({ href, label, Icon }) => {
              const on = isOn(href, path);
              return <Link key={href} href={href} aria-current={on ? "page" : undefined} data-on={on || undefined} className={cx("press-soft icon-live relative flex items-center gap-3 rounded-control px-3 py-1.5 text-sm font-medium transition-colors", on ? "text-ink" : "text-ink-muted hover:text-ink")}><Icon aria-hidden className={cx("h-[18px] w-[18px] shrink-0", on && "text-signal-strong")} strokeWidth={1.75} />{label}</Link>;
            })}
          </div>))}
      </nav>
      <div className="space-y-1 px-3 pb-3">
        {me.role !== "employee" && <a href={withBase(publicPagePath(me.tenant.slug))} target="_blank" rel="noreferrer" className={row}><ExternalLink aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.75} />Voir ma page</a>}
        <div ref={wrap} className="relative">
          {menu && (
            <div className="menu-in absolute inset-x-0 bottom-[calc(100%+0.5rem)] rounded-card bg-surface p-1.5 shadow-float [--from:bottom_center]">
              {accountLinks(me).map((l) => l.href ? <Link key={l.label} href={l.href} className={row}><l.Icon aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.75} />{l.label}{l.href === "/app/contact" && unreadBadge(me.support_unread)}</Link>
                : <a key={l.label} href={l.out} target="_blank" rel="noreferrer" className={row}><l.Icon aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.75} />{l.label}</a>)}
              {me.role !== "employee" && !locked && <button type="button" onClick={onTour} className={row}><Compass aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.75} />Revoir la découverte</button>}
              {DEMO && <button type="button" className={row} onClick={() => resetDemo(() => router.replace("/"))}><RotateCcw aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.75} />Réinitialiser la démo</button>}
              <button type="button" onClick={logout} className={cx(row, "border-t border-line")}><LogOut aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.75} />Se déconnecter</button>
            </div>)}
          <button type="button" aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu(!menu)} className="press-soft flex w-full items-center gap-3 rounded-card bg-surface p-2.5 text-left shadow-card">
            <Avatar name={me.user.full_name} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink">{me.tenant.name}</span><span className="block truncate text-xs text-ink-muted">{planLine(me)}</span></span>
            {me.support_unread ? <span aria-label="Réponse de Veanio" className="h-2 w-2 rounded-full bg-danger" /> : <ChevronsUpDown aria-hidden className="h-4 w-4 text-ink-subtle" />}
          </button>
        </div>
      </div>
    </aside>
  );
}

async function resetDemo(after: () => void) {
  if (confirm("Effacer toutes les données de démonstration de ce navigateur ?")) { const { resetDemo: reset } = await import("@/lib/demo/server"); reset(); after(); }
}

function TopBar({ me, unseen, onSearch, onBell }: { me: Me; unseen: number; onSearch: () => void; onBell: () => void }) {
  const round = "press relative grid h-11 w-11 place-items-center rounded-full text-ink hover:bg-sunken";
  return (
    <header data-chrome className="glass sticky top-0 z-30 flex h-16 items-center gap-2 px-4 md:px-10">
      <Link href="/app" aria-label="Veanio, accueil" className="press md:hidden"><LogoMark className="h-8 w-8" /></Link>
      <p className="min-w-0 flex-1 truncate font-semibold md:hidden">{me.tenant.name}</p>
      <button type="button" data-tour="recherche" onClick={onSearch} className="press-soft hidden h-11 w-full max-w-sm items-center gap-3 rounded-full bg-surface pl-4 pr-3 text-sm text-ink-subtle shadow-card hover:shadow-lift md:flex">
        <Search aria-hidden className="h-4 w-4" />Rechercher<kbd className="ml-auto rounded-md bg-sunken px-1.5 py-0.5 font-sans text-xs text-ink-muted">Ctrl K</kbd></button>
      <span className="hidden flex-1 md:block" />
      <button type="button" data-tour="recherche" aria-label="Rechercher" onClick={onSearch} className={cx(round, "md:hidden")}><Search aria-hidden className="h-5 w-5" strokeWidth={1.9} /></button>
      <button type="button" data-tour="cloche" aria-label={unseen ? `Activité, ${unseen} nouveauté(s)` : "Activité"} onClick={onBell} className={round}>
        <Bell key={unseen} aria-hidden className={cx("h-5 w-5", unseen > 0 && "bell-ring")} strokeWidth={1.9} />
        {unseen > 0 && <span className="pop absolute -right-0.5 top-0 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-signal px-1 text-[11px] font-bold text-ink ring-2 ring-paper">{unseen > 9 ? "9+" : unseen}</span>}
      </button>
    </header>
  );
}

function TabBar({ me, path, locked, veanio, menuOpen, onMenu }: { me: Me; path: string; locked: boolean; veanio: boolean; menuOpen: boolean; onMenu: () => void }) {
  const tabs = locked ? [] : tabsFor(me), inTabs = tabs.some((t) => isOn(t.href, path)), menuOn = menuOpen || !inTabs;
  const { box, rect, at } = useGlide<HTMLDivElement>(`${path}${menuOn}${tabs.length}`);
  const item = "press relative flex flex-1 flex-col items-center justify-center gap-1 text-[clamp(11px,0.6875rem,12.5px)] font-medium";
  return (
    <nav data-chrome data-tabs aria-label="Onglets" className="glass fixed inset-x-0 bottom-0 z-30 border-t border-line/70 pb-[env(safe-area-inset-bottom)] md:hidden">
      <div ref={box} className={cx("relative mx-auto flex h-[4.25rem] max-w-lg pl-1", veanio ? "pr-[66px]" : "pr-1")}>
        {/* Le point orange du logo suit l'onglet choisi. */}
        <span aria-hidden className="glide absolute top-0 h-[3px] rounded-b-full bg-signal" style={at(rect ? rect.w / 2 - 12 : 0)} />
        {tabs.map(({ href, label, Icon }) => {
          const on = !menuOpen && isOn(href, path);
          return <Link key={href} href={href} aria-current={on ? "page" : undefined} data-on={on || undefined} onClick={() => buzz()} className={cx(item, on ? "text-ink" : "text-ink-subtle")}><Icon key={String(on)} aria-hidden className={cx("h-[22px] w-[22px]", on && "tab-pop")} strokeWidth={on ? 2.2 : 1.75} />{label}</Link>;
        })}
        <button type="button" data-tour="menu" aria-expanded={menuOpen} data-on={menuOn || undefined} onClick={() => { buzz(); onMenu(); }} className={cx(item, menuOn ? "text-ink" : "text-ink-subtle")}>
          <LayoutGrid key={String(menuOn)} aria-hidden className={cx("h-[22px] w-[22px]", menuOn && "tab-pop")} strokeWidth={menuOn ? 2.2 : 1.75} />Menu{me.support_unread ? <span aria-label="Réponse de Veanio" className="absolute right-[calc(50%-16px)] top-3 h-2 w-2 rounded-full bg-danger" /> : null}</button>
      </div>
    </nav>
  );
}

function MenuSheet({ me, path, locked, logout, onClose, onTour }: { me: Me; path: string; locked: boolean; logout: () => void; onClose: () => void; onTour: () => void }) {
  const router = useRouter();
  const row = "press-soft flex min-h-12 w-full items-center gap-3 rounded-control px-2 text-left text-ink";
  const tabs = tabsFor(me).map((t) => t.href);
  return (
    <Sheet bare title={me.tenant.name} subtitle={planLine(me)} onClose={onClose}>
      {!locked && navFor(me).map((g) => ({ ...g, items: g.items.filter((n) => !tabs.includes(n.href)) })).filter((g) => g.items.length).map((g) => (
        <section key={g.title ?? "jour"} className="mb-5">
          {g.title && <h3 className="mb-2 text-sm text-ink-muted">{g.title}</h3>}
          <div className="stagger grid grid-cols-3 gap-2">{g.items.map(({ href, label, Icon }) => (
            <Link key={href} href={href} onClick={onClose} aria-current={isOn(href, path) ? "page" : undefined} className={cx("press flex min-h-[86px] flex-col items-center justify-center gap-2 rounded-card px-1 text-center text-[13px] font-medium leading-tight", isOn(href, path) ? "bg-ink text-white" : "bg-sunken/70 text-ink")}><Icon aria-hidden className="h-[22px] w-[22px]" strokeWidth={1.75} />{label}</Link>))}</div>
        </section>))}
      <div className="border-t border-line pt-3">
        {me.role !== "employee" && <a href={withBase(publicPagePath(me.tenant.slug))} target="_blank" rel="noreferrer" className={row}><ExternalLink aria-hidden className="h-5 w-5 text-ink-muted" strokeWidth={1.75} />Voir ma page</a>}
        {accountLinks(me).map((l) => l.href ? <Link key={l.label} href={l.href} onClick={onClose} className={row}><l.Icon aria-hidden className="h-5 w-5 text-ink-muted" strokeWidth={1.75} />{l.label}{l.href === "/app/contact" && unreadBadge(me.support_unread)}</Link>
          : <a key={l.label} href={l.out} target="_blank" rel="noreferrer" className={row}><l.Icon aria-hidden className="h-5 w-5 text-ink-muted" strokeWidth={1.75} />{l.label}</a>)}
        {me.role !== "employee" && !locked && <button type="button" onClick={onTour} className={row}><Compass aria-hidden className="h-5 w-5 text-ink-muted" strokeWidth={1.75} />Revoir la découverte</button>}
        {DEMO && <button type="button" className={row} onClick={() => resetDemo(() => router.replace("/"))}><RotateCcw aria-hidden className="h-5 w-5 text-ink-muted" strokeWidth={1.75} />Réinitialiser la démo</button>}
        <Button variant="secondary" size="lg" className="mt-3 w-full" icon={<LogOut className="h-4 w-4" />} onClick={logout}>Se déconnecter</Button>
      </div>
    </Sheet>
  );
}

const LATER = "veanio-adresse-plus-tard";
/** Adresse email non confirmée : rappel discret, avec renvoi du lien (jamais pour un espace de démonstration). */
function EmailBanner({ me }: { me: Me }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const path = usePathname().replace(/\/$/, "");
  const [later, setLater] = useState(false);
  useEffect(() => { try { setLater(!!sessionStorage.getItem(LATER)); } catch { /* sans mémoire, on l'affiche */ } }, []);
  if (later || me.user.email_verified !== false || me.tenant.is_demo || (path === "/app" && isFirstVisit())) return null;
  const resend = async () => {
    setState("sending");
    try { await api("/auth/email/resend", { method: "POST" }); setState("sent"); } catch { setState("error"); }
  };
  return (
    <div className="mb-4 flex min-h-11 flex-wrap items-center gap-x-2 rounded-control bg-sunken pl-3.5 text-sm">
      <p role="status" className="min-w-[8.5rem] flex-1 py-2 leading-snug">{state === "sent" ? <>Lien renvoyé à {me.user.email}</> : state === "error" ? <>Envoi impossible, réessayez plus tard.</> : <>Confirmez votre e-mail</>}</p>
      {state !== "sent" && <button type="button" onClick={resend} disabled={state === "sending"} className="inline-flex min-h-11 shrink-0 items-center px-3 font-semibold underline underline-offset-2">{state === "sending" ? "Envoi…" : "Renvoyer le lien"}</button>}
      <IconButton label="Masquer pour aujourd'hui" onClick={() => { try { sessionStorage.setItem(LATER, "1"); } catch { /* le bandeau revient, rien de grave */ } setLater(true); }}><X className="h-4 w-4" /></IconButton>
    </div>
  );
}

/** Bandeau d'état de l'abonnement : discret pendant l'essai, explicite quand les réservations sont menacées. */
function AccessBanner({ me }: { me: Me }) {
  const a = me.access;
  const path = usePathname();
  if (!a || path.startsWith("/app/abonnement")) return null;
  const link = <Link href="/app/abonnement" className="font-semibold underline underline-offset-2">Voir l&apos;abonnement</Link>;
  let kind: "info" | "warning" | "error" | null = null;
  let text: React.ReactNode = null;
  if (a.state === "trial" && a.days_left !== null && a.days_left <= 5) {
    kind = "info"; text = <>Votre essai gratuit se termine dans {a.days_left} jour(s). Choisissez une offre pour que votre page continue d&apos;accepter des réservations. {link}</>;
  } else if (a.state === "trial_expired") {
    kind = "error"; text = <>Votre essai gratuit est terminé : choisissez une offre pour retrouver tout votre espace. Vos données sont conservées, et vous pouvez les exporter depuis votre profil. {link}</>;
  } else if (a.state === "past_due") {
    kind = "warning"; text = <>Le dernier paiement a échoué. Mettez à jour votre carte pour éviter la suspension des réservations. {link}</>;
  } else if (a.state === "restricted" || a.state === "canceled") {
    kind = "error"; text = <>Les nouvelles réservations sont suspendues ({a.state === "canceled" ? "abonnement résilié" : "impayé"}). Les rendez-vous confirmés sont maintenus. {link}</>;
  }
  if (!kind) return null;
  return <div className="mb-6"><Alert kind={kind}>{text}</Alert></div>;
}
